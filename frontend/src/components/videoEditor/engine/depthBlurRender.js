/*
 * Background blur's renderer in the compositor (engine/depthBlurPass.js loads this on the first blurred layer, so a project without
 * one never loads it): a WebGL 2 context (depthBlurGL.js), the AR layer's recording (captureBlurData.js), the person's matte from its
 * own decoder lane (the export waits for it as for a Behind matte), the blurred frame handed to three as a canvas texture. See
 * depthBlurPass.js for what it costs and when it draws.
 *
 * One blur a frame per AR video: the AR layer and the copies of its footage put in the Scene (the same clip, the same entry) share
 * one renderer and one texture (a group); the first of them drawn at a frame blurs it, the others take that picture.
 * The lens: with dbTie the Camera layer's depth of field at the frame shown (engine.cameraPose: its focus, aperture and cap), so the
 * footage and every layer laid into it blur alike and an edit in the Camera panel moves both; else the entry's own.
 */
import * as THREE from 'three';
import { sanitizeDepthBlur, DB_FOCUS } from '../depthBlurLayer';
import { blurTakeNow } from '../captureBlurData';
import { blurReach, DB_MAX_COC } from '../captureBlurMaps';
import { createDepthBlurRenderer } from '../depthBlurGL';
import { getCameraDofSettings, perspectiveDistance } from '../projectCamera';
import { requestVideoFrame, videoLaneStamp } from '../motionTemplates';
import { textureVideoOf } from './videoCanvasTexture';

const statesByEngine = new WeakMap();   // engine → { groups: Map(group key → group), items: Map(itemId → the picture it gave) }
const sanitized = new WeakMap();        // effect entry → { params, point, key }
const IDLE_DISPOSE_MS = 5000;
let groupSeq = 0;

function statesFor(engine) {
  let m = statesByEngine.get(engine);
  if (!m) { m = { groups: new Map(), items: new Map(), sweptAt: 0 }; statesByEngine.set(engine, m); }
  return m;
}

function disposeGroup(g) {
  try { g.renderer?.dispose(); } catch { /* gone */ }
  try { g.texture?.dispose(); } catch { /* gone */ }
  g.renderer = null; g.texture = null; g.fields = null; g.matteKey = ''; g.uploaded = null;
}

function sweep(states, now) {
  if (now - states.sweptAt < 1000) return;
  states.sweptAt = now;
  for (const [key, g] of states.groups) if (now - g.seen > IDLE_DISPOSE_MS) { disposeGroup(g); states.groups.delete(key); }
  for (const [id, it] of states.items) if (now - it.seen > IDLE_DISPOSE_MS) states.items.delete(id);
}

const entryOf = (fx) => {
  let s = sanitized.get(fx);
  if (!s) { const v = sanitizeDepthBlur(fx); s = { params: v.params, point: v.point, key: JSON.stringify([v.params, v.point]) }; sanitized.set(fx, s); }
  return s;
};

/** The lens on take frame k: { focus (m), reach and cap (shares of the picture's width) }. Tied: the Camera layer's depth of field
 *  (camAperture × camBlurLevel / 100 over the composition's width is the blur at infinity, camMaxCoc its cap); without a Camera at
 *  this frame, the entry's own. */
export function lensOf(engine, entry, data, k) {
  const pose = entry.params.dbTie === 1 ? engine.cameraPose : null;
  const W = engine.videoSize?.w; const H = engine.videoSize?.h;
  if (pose && W > 0 && H > 0) {
    const dof = getCameraDofSettings(pose, perspectiveDistance(H));
    const on = dof.enabled && dof.aperture > 0 && dof.blurLevel > 0;
    return {
      focus: Math.max(0.05, dof.focusDistance / (entry.params.dbPxPerM || 1000)),
      reach: on ? (dof.aperture * dof.blurLevel) / 100 / W : 0,
      cap: dof.maxCoc > 0 ? dof.maxCoc / W : DB_MAX_COC,
    };
  }
  return { focus: data.focus(k, entry), reach: blurReach(entry.params.dbFStop), cap: DB_MAX_COC };
}

/** The people's mattes on frame k (their own decoder lanes, one set a group, at the footage's second): { source, key } or null (no
 *  matte on this frame, or none decoded yet). Two people: the two in one picture. */
function matteFor(g, data, k, sourceSec) {
  const now = data.mattes.filter((m) => k >= m.from && k <= m.to);
  if (!now.length) return null;
  const got = [];
  for (const m of now.slice(0, 2)) {
    const lane = `blur:${g.id}:${m.id}`;
    const src = requestVideoFrame(m.url, Math.max(0, sourceSec), lane);
    if (src) got.push({ src, stamp: videoLaneStamp(lane) });
  }
  if (!got.length) return null;
  const key = got.map((x) => x.stamp).join(',');
  if (got.length === 1) return { source: got[0].src, key };
  // both people in one matte: the lighter of the two
  const a = got[0].src; const w = a.width; const h = a.height;
  if (!g.mix && typeof document !== 'undefined') g.mix = document.createElement('canvas');
  if (!g.mix) return { source: a, key };
  if (g.mix.width !== w || g.mix.height !== h) { g.mix.width = w; g.mix.height = h; }
  const ctx = g.mix.getContext('2d');
  ctx.globalCompositeOperation = 'copy'; ctx.drawImage(a, 0, 0, w, h);
  ctx.globalCompositeOperation = 'lighten'; ctx.drawImage(got[1].src, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  return { source: g.mix, key };
}

/** depthBlurPass.js bakeDepthBlur's work once this module is loaded: the same answer, for a layer it has checked (`fx` its
 *  Background blur entry, `take` its AR layer). */
export function bakeBlurred(engine, item, clip, srcTexture, sourceSec, fx, take) {
  const data = blurTakeNow(take.dataUrl, () => engine.renderFrame?.());
  if (!data) return null;
  const src = textureVideoOf(srcTexture);
  if (!src) return null;
  const w = src.videoWidth || src.width; const h = src.videoHeight || src.height;
  if (!(w > 0 && h > 0)) return null;

  const now = performance.now();
  const states = statesFor(engine);
  sweep(states, now);
  const entry = entryOf(fx);
  // one group an AR video (a new setting re-blurs in the same context: a dragged field never makes contexts)
  const gkey = take.dataUrl;
  let g = states.groups.get(gkey);
  if (!g) {
    g = { id: (groupSeq += 1), canvas: null, renderer: null, texture: null, failed: false, key: '', data: null, fields: null, matteKey: '', uploaded: null, seen: now, mix: null };
    states.groups.set(gkey, g);
  }
  g.seen = now;
  if (g.failed) return null;
  // this layer's picture: a new frame only when its texture has one (a pending seek never pairs the next frame's depth with this one)
  let it = states.items.get(item.id);
  if (!it) { it = { tex: null, ver: -1, k: -1, seen: now }; states.items.set(item.id, it); }
  it.seen = now;
  const fresh = it.tex !== srcTexture || it.ver !== srcTexture.version;
  if (fresh && src.readyState !== undefined && src.readyState < 2) return it.k >= 0 && g.texture ? g.texture : null;
  const k = fresh || it.k < 0 ? data.frameAt(sourceSec) : it.k;
  it.tex = srcTexture; it.ver = srcTexture.version; it.k = k;

  const lens = lensOf(engine, entry, data, k);
  if (!(lens.reach > 0) && entry.params.dbView !== 1) return null;           // the Camera layer's depth of field is off: as filmed
  const fields = data.fields(k, entry.params.dbSteady !== 0);
  if (!fields) return null;
  if (!g.renderer || g.renderer.lost || g.data !== data) {
    disposeGroup(g);
    g.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    try {
      g.renderer = g.canvas ? createDepthBlurRenderer(g.canvas) : null;
    } catch (err) {
      console.warn('[background blur] the renderer did not start: ' + (err?.message || err));
      g.renderer = null;
    }
    if (!g.renderer) { g.failed = true; return null; }
    g.texture = new THREE.CanvasTexture(g.canvas);
    g.texture.minFilter = THREE.LinearFilter;
    g.texture.magFilter = THREE.LinearFilter;
    g.texture.generateMipmaps = false;
    g.data = data; g.key = '';
  }
  const matte = matteFor(g, data, k, sourceSec);
  const key = `${k}|${entry.key}|${lens.focus.toFixed(4)}|${lens.reach.toFixed(6)}|${lens.cap.toFixed(5)}|${matte ? matte.key : '-'}|${w}x${h}`;
  // the group's picture is this frame already (this layer's, or another copy of the same footage drawn first): no draw
  if (key === g.key) return g.texture;
  // the picture is uploaded once a new frame (a changed blur on a paused frame keeps it)
  const up = `${w}x${h}`;
  if (!g.uploaded || g.uploaded.tex !== srcTexture || g.uploaded.ver !== srcTexture.version || g.uploaded.size !== up || g.uploaded.k !== k) {
    g.renderer.setFrame(src, w, h);
    g.uploaded = { tex: srcTexture, ver: srcTexture.version, size: up, k };
  }
  if (g.fields !== fields) { g.renderer.setFields(fields); g.fields = fields; }
  const mk = matte ? matte.key : '';
  if (mk !== g.matteKey) { g.renderer.setMatte(matte ? matte.source : null); g.matteKey = mk; }
  g.renderer.render({
    focus: lens.focus, reach: lens.reach, cap: lens.cap, nearInv: fields.nearInv, view: entry.params.dbView, snap: 0.85,
    // focused on the person: all of them at the focus (sharp, their arms and hair too); else each pixel at its own depth
    personInv: entry.params.dbFocus === DB_FOCUS.person ? 1 / lens.focus : null,
  });
  g.texture.needsUpdate = true;
  g.key = key;
  return g.texture;
}
