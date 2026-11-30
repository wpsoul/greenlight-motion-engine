/*
 * Depth Relight · an AR layer's recording, read once per AR layer and shared by the engine (engine/relightPass.js), the Relight
 * panel and the light handles: its LiDAR (depth.bin), cameras (import.json's, else the phone's at scene.json's true size), lens
 * and surfaces (scene.json), as a room (captureRelight.js).
 *
 * Reading a frame's depth is synchronous (fflate's inflate: ~1 ms for a 256 × 144 frame), so a frame being drawn never waits for
 * a promise; only the files' first fetch is async, and it is registered with the export's settle gate (asyncBakes.js), so an
 * export waits for it and paints the relit frame.
 */
import { inflateSync } from 'fflate';
import { phoneCamera, captureLens } from './captureImport.js';
import { relightRoom, PHONE_KELVIN_DEFAULT } from './captureRelight.js';
import { createSteady } from './relightSteady.js';
import { trackBake } from './asyncBakes.js';

const loads = new Map();    // dataUrl → { promise, value, error, at }
const RETRY_MS = 15000;

/** depth.bin's records, read synchronously: { w, h, raw(i) → { mm, cf } | null } (a few frames kept). */
export function depthReader(bytes, frames) {
  if (!bytes || bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 8)) !== 'GLDEPTH1') return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = dv.getUint16(8, true); const h = dv.getUint16(10, true);
  const n = w * h;
  const kept = new Map();
  const raw = (i) => {
    if (kept.has(i)) return kept.get(i);
    const f = frames[i];
    let out = null;
    if (Array.isArray(f?.depth) && f.depth.length === 2) {
      const [offset, length] = f.depth;
      if (offset >= 0 && offset + 12 <= bytes.length && offset + length <= bytes.length) {
        const codec = bytes[offset + 4]; const len = dv.getUint32(offset + 8, true);
        const body = bytes.subarray(offset + 12, offset + 12 + len);
        let data = null;
        try { data = codec === 1 ? inflateSync(body) : codec === 0 ? body : null; } catch { data = null; }
        if (data && data.length === n * 3) {
          const mm = new Uint16Array(n);
          for (let j = 0; j < n; j += 1) mm[j] = data[j * 2] | (data[j * 2 + 1] << 8);
          out = { mm, cf: data.slice(n * 2, n * 3) };
        }
      }
    }
    kept.set(i, out);
    if (kept.size > 16) kept.delete(kept.keys().next().value);
    return out;
  };
  return { w, h, raw };
}

/** The room's lens, picture and cameras from the recording's files (as captureScene.js built the scene from them). */
export function roomInputs({ meta, frames, imp, scene }) {
  const rot = meta?.video?.rotation || 0;
  const Ws = meta.video.width; const Hs = meta.video.height;
  const upright = rot % 180 === 0 ? { W: Ws, H: Hs } : { W: Hs, H: Ws };
  const phone = captureLens(frames, meta).K;
  const L = imp?.lens && imp.lens.k1 ? imp.lens : null;
  const s = L ? L.width / upright.W : 1;
  const lens = L ? { f: L.f / s, cx: L.cx / s, cy: L.cy / s, k1: L.k1 } : { f: phone.f, cx: phone.cx, cy: phone.cy, k1: 0 };
  const pin = imp?.pinhole && imp?.analysis
    ? { f: imp.pinhole.f, cx: imp.pinhole.cx, cy: imp.pinhole.cy, width: imp.analysis.w, height: imp.analysis.h }
    : { f: phone.f, cx: phone.cx, cy: phone.cy, width: upright.W, height: upright.H };
  let cams;
  if (Array.isArray(imp?.poses) && imp.poses.length) cams = imp.poses.map((p) => phoneCamera({ pose: p }, rot));
  else {
    const k = Number(scene?.world?.scale) || 1;
    cams = frames.map((f) => { const c = phoneCamera({ pose: f.pose }, rot); return { R: c.R, t: c.t.map((v) => v * k) }; });
  }
  while (cams.length < frames.length) cams.push(cams[cams.length - 1]);
  return { lens, pin, cams, sensor: [Ws, Hs], rotation: rot, upright };
}

/**
 * A recording's relight data from its files ({ meta, frames (frames.jsonl as objects), depth (depth.bin's bytes), imp, scene,
 * take }): { room, fps, frames, depthSize, raw(i), depth(i, steady), lidar(i, steady) → Float32Array (w × h × 2: metres,
 * confidence 0–1, the renderer's), frameAt(sourceSec) } or null without LiDAR.
 */
export function makeRelightTake({ meta, frames, depth, imp = null, scene = null, take = null }) {
  const reader = depthReader(depth, frames);
  if (!reader || meta?.depth?.available === false) return null;
  const inp = roomInputs({ meta, frames, imp, scene });
  const fps = Number(meta?.video?.fps) || Number(take?.fps) || 30;
  const room = relightRoom({
    cams: inp.cams, surfaces: scene?.surfaces || [], grid: scene?.grid || null, pin: inp.pin, lens: inp.lens, sensor: inp.sensor,
    rotation: inp.rotation, depthSize: [reader.w, reader.h], phoneKelvin: Number(take?.phone?.kelvin) || PHONE_KELVIN_DEFAULT, fps,
  });
  const steady = createSteady({
    raw: reader.raw, frames: frames.length, w: reader.w, h: reader.h, sensor: inp.sensor, rotation: inp.rotation, lens: inp.lens,
    cams: inp.cams, scale: 1, radius: 2,
  });
  const NF = frames.length;
  const clampF = (i) => Math.max(0, Math.min(NF - 1, Math.round(i)));
  // a frame without depth (the phone skipped one) borrows the nearest that has it
  const nearest = (i, get) => {
    for (let d = 0; d < 8; d += 1) {
      const a = get(clampF(i - d)); if (a) return a;
      const b = get(clampF(i + d)); if (b) return b;
    }
    return null;
  };
  const depthAt = (i, useSteady = true) => nearest(i, (q) => (useSteady ? steady.frame(q) : reader.raw(q)));
  const buf = new Float32Array(reader.w * reader.h * 2);
  let bufKey = '';
  const lidar = (i, useSteady = true) => {
    const key = `${clampF(i)}|${useSteady ? 1 : 0}`;
    if (key === bufKey) return buf;
    const d = depthAt(i, useSteady);
    if (!d) { buf.fill(0); bufKey = key; return buf; }
    for (let j = 0, n = reader.w * reader.h; j < n; j += 1) { buf[j * 2] = d.mm[j] / 1000; buf[j * 2 + 1] = d.cf[j] / 2; }
    bufKey = key;
    return buf;
  };
  return {
    room, fps, frames: NF, depthSize: [reader.w, reader.h], phoneKelvin: room.phoneKelvin, surfaces: (scene?.surfaces || []).length,
    lens: inp.lens, sensor: inp.sensor, rotation: inp.rotation, imported: Array.isArray(imp?.poses) && imp.poses.length > 0,
    raw: reader.raw, depth: depthAt, lidar,
    frameAt: (sec) => clampF(Math.floor((Number(sec) || 0) * fps + 1e-3)),
  };
}

const getJson = (url, required) => fetch(url, { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status === 404 ? 'Not found' : 'Not readable'}: ${url.split('/').pop()}`))))
  .catch((e) => { if (required) throw e; return null; });
const getText = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`Not readable: ${url.split('/').pop()}`))));
const getBytes = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status === 404 ? 'This AR layer has no LiDAR depth' : `Not readable: ${url.split('/').pop()}`)))).then((b) => new Uint8Array(b));

/** Loads an AR layer's relight data from its folder (…/GLCapture/.takes/<id>): a promise of makeRelightTake's. */
export function loadRelightTake(dataUrl) {
  const have = loads.get(dataUrl);
  if (have && !(have.error && Date.now() - have.at > RETRY_MS)) return have.promise;
  const entry = { promise: null, value: null, error: null, at: Date.now() };
  entry.promise = Promise.all([
    getJson(`${dataUrl}/meta.json`, true), getText(`${dataUrl}/frames.jsonl`), getBytes(`${dataUrl}/depth.bin`),
    getJson(`${dataUrl}/import.json`), getJson(`${dataUrl}/scene.json`), getJson(`${dataUrl}/take.json`),
  ]).then(([meta, text, depth, imp, scene, take]) => {
    const frames = text.split('\n').filter((s) => s.trim()).map((s) => JSON.parse(s));
    const value = makeRelightTake({ meta, frames, depth, imp: imp?.ok === false ? null : imp, scene: scene?.ok === false ? null : scene, take });
    if (!value) throw new Error('This AR layer has no LiDAR depth');
    entry.value = value;
    return value;
  });
  entry.promise.catch((e) => { entry.error = e?.message || String(e); entry.at = Date.now(); });
  loads.set(dataUrl, entry);
  return entry.promise;
}

/** The relight data if it is loaded; otherwise starts the load (an export waits for it) and answers null. `onReady` repaints. */
export function relightTakeNow(dataUrl, onReady = null) {
  const have = loads.get(dataUrl);
  if (have?.value) return have.value;
  if (have && !(have.error && Date.now() - have.at > RETRY_MS)) return null;
  const p = loadRelightTake(dataUrl);
  trackBake(p.then(() => true), 'depth relight');
  if (onReady) p.then(() => onReady(), () => {});
  return null;
}

/** Why an AR layer's relight data did not load, or null. */
export function relightTakeError(dataUrl) {
  return loads.get(dataUrl)?.error || null;
}
