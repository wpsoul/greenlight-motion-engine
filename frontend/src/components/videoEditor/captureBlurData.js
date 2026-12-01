/*
 * Background blur · an AR layer's recording, read once per AR layer and shared by the engine (engine/depthBlurRender.js) and the
 * VFX tab (useCaptureBlur.js): its depth (depth.bin: LiDAR, TrueDepth on the frames that have it, or Deep Analysis's), the person
 * mask (people.bin), the cameras and lens (import.json, else the phone's: captureRelightData.js roomInputs), the person's track
 * (scene.json) and the people's mattes (take.json's objects).
 *
 * A frame's maps are made synchronously (captureBlurMaps.js blurFields: ~2.7 ms a frame while playing, the depth's record read
 * included; Steady depth ~3.5 ms more), so a frame being
 * drawn never waits for a promise; only the files' first fetch is async, and it is registered with the export's settle gate
 * (asyncBakes.js), so an export waits for it and paints the blurred frame. A frame without depth (the selfie camera's TrueDepth
 * comes on about half the frames) takes the nearest frame that has it.
 */
import { inflateSync } from 'fflate';
import { depthReader, roomInputs } from './captureRelightData.js';
import { createSteady } from './relightSteady.js';
import { trackBake } from './asyncBakes.js';
import {
  depthLut, fieldsSize, blurFields, fieldsAt, personFocusTrack, personDistance, steadyTrack, focusAt as focusOf, worldPointAt,
} from './captureBlurMaps.js';

const loads = new Map();    // dataUrl → { promise, value, error, at }
const RETRY_MS = 15000;

/** people.bin's records, read synchronously: { w, h, at(i) → { w, h, a } | null } (a few frames kept). */
export function maskReader(bytes, frames) {
  if (!bytes || bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 8)) !== 'GLMASK01') return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = dv.getUint16(8, true); const h = dv.getUint16(10, true);
  const kept = new Map();
  const at = (i) => {
    if (kept.has(i)) return kept.get(i);
    const f = frames[i];
    let out = null;
    if (Array.isArray(f?.people) && f.people.length === 2) {
      const [offset, length] = f.people;
      if (offset >= 0 && offset + 12 <= bytes.length && offset + length <= bytes.length) {
        const codec = bytes[offset + 4]; const len = dv.getUint32(offset + 8, true);
        const body = bytes.subarray(offset + 12, offset + 12 + len);
        let a = null;
        try { a = codec === 1 ? inflateSync(body) : codec === 0 ? body : null; } catch { a = null; }
        if (a && a.length === w * h) out = { w, h, a };
      }
    }
    kept.set(i, out);
    if (kept.size > 8) kept.delete(kept.keys().next().value);
    return out;
  };
  return { w, h, at };
}

/** The frames that have a record of a stream (`key`: 'depth' | 'people'), and the one of them nearest k. */
function nearestOf(frames, key) {
  const have = [];
  frames.forEach((f, i) => { if (Array.isArray(f?.[key]) && f[key].length === 2) have.push(i); });
  return (k) => {
    if (!have.length) return -1;
    let lo = 0; let hi = have.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (have[m] <= k) lo = m; else hi = m; }
    return Math.abs(have[lo] - k) <= Math.abs(have[hi] - k) ? have[lo] : have[hi];
  };
}

/**
 * A recording's blur data from its files ({ meta, frames (frames.jsonl as objects), depth, people (the files' bytes), imp, scene,
 * take }): { fps, frames, depthSize, pin, cams, kind, track, mattes, frameAt(sec), fields(k, steady) → blurFields' | null,
 * focus(k, entry) → m, pick(k, u, v, steady) → { d, person, X } | null } or null without depth.
 */
export function makeBlurTake({ meta, frames, depth, people = null, imp = null, scene = null, take = null }) {
  const reader = depthReader(depth, frames);
  if (!reader || meta?.depth?.available === false) return null;
  const masks = people && meta?.people?.available !== false ? maskReader(people, frames) : null;
  const inp = roomInputs({ meta, frames, imp, scene });
  const fps = Number(meta?.video?.fps) || Number(take?.fps) || 30;
  const NF = frames.length;
  const clampF = (i) => Math.max(0, Math.min(NF - 1, Math.round(i)));
  const nearestDepth = nearestOf(frames, 'depth');
  const steady = createSteady({
    raw: reader.raw, frames: NF, w: reader.w, h: reader.h, sensor: inp.sensor, rotation: inp.rotation, lens: inp.lens,
    cams: inp.cams, scale: 1, radius: 2,
  });
  const size = fieldsSize(inp.pin.width, inp.pin.height);
  const lut = depthLut({ pin: inp.pin, lens: inp.lens, sensor: inp.sensor, rotation: inp.rotation, depthSize: [reader.w, reader.h], outW: size.w, outH: size.h });
  // the selfie camera's TrueDepth has no value past its reach (the room behind the person): no value reads far there
  const farPrior = meta?.depth?.kind === 'trueDepth' ? 0.1 : 0;
  const cache = new Map();
  const fields = (k, useSteady = false) => {
    const kd = nearestDepth(clampF(k));
    if (kd < 0) return null;
    const key = `${kd}|${useSteady ? 1 : 0}`;
    if (cache.has(key)) return cache.get(key);
    const d = (useSteady ? steady.frame(kd) : null) || reader.raw(kd);
    const out = d ? blurFields(d, masks ? masks.at(kd) : null, { depthSize: [reader.w, reader.h], lut, outW: size.w, outH: size.h, farPrior }) : null;
    if (out) out.k = kd;
    cache.set(key, out);
    if (cache.size > 4) cache.delete(cache.keys().next().value);
    return out;
  };
  // the person's focus: scene.json's track (the LiDAR under the person's mask, the import's); without one, the same measured here
  // on every 2nd or 3rd frame, once, when first asked for
  const track = personFocusTrack(scene, NF);
  // a person the phone (or Deep Analysis) named: a hand that passed the lens is no one to focus on (captureScene.js does the same)
  const named = (take?.objects || []).some((o) => o?.kind === 'person');
  const hasPerson = !!track || named;
  let ownTrack = null;
  const personTrack = () => {
    if (track) return track;
    if (ownTrack !== null || !masks || !named) return ownTrack;
    const raw = new Float32Array(NF).fill(NaN);
    const every = NF > 600 ? 3 : 2;
    for (let k = 0; k < NF; k += every) {
      const kd = nearestDepth(k); if (kd < 0) continue;
      const d = reader.raw(kd); const m = masks.at(kd);
      const v = d && m ? personDistance(d, m, reader.w, reader.h) : null;
      if (v) raw[k] = v;
    }
    const t = steadyTrack(raw, { half: 3, sigma: 3, fill: 30 });
    ownTrack = t.some(Number.isFinite) ? t : null;
    return ownTrack;
  };
  const mattes = (take?.objects || [])
    .filter((o) => o?.kind === 'person' && typeof o.matte === 'string' && o.matte && !o.hidden)
    .map((o) => ({ id: String(o.id), url: o.matte, from: Array.isArray(o.frames) ? Number(o.frames[0]) || 0 : 0, to: Array.isArray(o.frames) ? Number(o.frames[1]) : Infinity }));
  return {
    fps, frames: NF, depthSize: [reader.w, reader.h], fieldsSize: [size.w, size.h], pin: inp.pin, cams: inp.cams, sensor: inp.sensor,
    rotation: inp.rotation, lens: inp.lens, kind: meta?.depth?.kind || 'sceneDepth', imported: Array.isArray(imp?.poses) && imp.poses.length > 0,
    hasPerson, mattes, personTrack, fields,
    frameAt: (sec) => clampF(Math.floor((Number(sec) || 0) * fps + 1e-3)),
    /** The focus (m) on frame k for a sanitized entry ({ params, point }). */
    focus: (k, entry) => focusOf(k, entry, { track: entry.params.dbFocus === 0 ? personTrack() : null, cams: inp.cams }),
    /** What lies under a point of the upright picture (u, v: 0–1) on frame k: { d (m), person, X (the world point) } or null. */
    pick: (k, u, v, useSteady = false) => {
      const f = fields(k, useSteady);
      if (!f) return null;
      const at = fieldsAt(f, u, v);
      if (!Number.isFinite(at.d)) return null;
      const cam = inp.cams[clampF(k)];
      return { d: at.d, person: at.person, X: cam ? worldPointAt(cam, inp.pin, u, v, at.d) : null };
    },
  };
}

const getJson = (url, required) => fetch(url, { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status === 404 ? 'Not found' : 'Not readable'}: ${url.split('/').pop()}`))))
  .catch((e) => { if (required) throw e; return null; });
const getText = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`Not readable: ${url.split('/').pop()}`))));
const getBytes = (url, required) => fetch(url, { cache: 'no-cache' })
  .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status === 404 ? 'This AR layer has no depth' : `Not readable: ${url.split('/').pop()}`))))
  .then((b) => new Uint8Array(b))
  .catch((e) => { if (required) throw e; return null; });

/** Loads an AR layer's blur data from its folder (…/GLCapture/.takes/<id>): a promise of makeBlurTake's. */
export function loadBlurTake(dataUrl) {
  const have = loads.get(dataUrl);
  if (have && !(have.error && Date.now() - have.at > RETRY_MS)) return have.promise;
  const entry = { promise: null, value: null, error: null, at: Date.now() };
  entry.promise = Promise.all([
    getJson(`${dataUrl}/meta.json`, true), getText(`${dataUrl}/frames.jsonl`), getBytes(`${dataUrl}/depth.bin`, true),
    getBytes(`${dataUrl}/people.bin`, false), getJson(`${dataUrl}/import.json`), getJson(`${dataUrl}/scene.json`), getJson(`${dataUrl}/take.json`),
  ]).then(([meta, text, depth, people, imp, scene, take]) => {
    const frames = text.split('\n').filter((s) => s.trim()).map((s) => JSON.parse(s));
    const value = makeBlurTake({ meta, frames, depth, people, imp: imp?.ok === false ? null : imp, scene: scene?.ok === false ? null : scene, take });
    if (!value) throw new Error('This AR layer has no depth');
    entry.value = value;
    return value;
  });
  entry.promise.catch((e) => { entry.error = e?.message || String(e); entry.at = Date.now(); });
  loads.set(dataUrl, entry);
  return entry.promise;
}

/** The blur data if it is loaded; otherwise starts the load (an export waits for it) and answers null. `onReady` repaints. */
export function blurTakeNow(dataUrl, onReady = null) {
  const have = loads.get(dataUrl);
  if (have?.value) return have.value;
  if (have && !(have.error && Date.now() - have.at > RETRY_MS)) return null;
  const p = loadBlurTake(dataUrl);
  trackBake(p.then(() => true), 'background blur');
  if (onReady) p.then(() => onReady(), () => {});
  return null;
}

/** Why an AR layer's blur data did not load, or null. */
export function blurTakeError(dataUrl) {
  return loads.get(dataUrl)?.error || null;
}
