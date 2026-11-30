/*
 * Depth Relight's renderer in the compositor (engine/relightPass.js loads this on the first relit layer, so a project without one
 * never loads it): a WebGL 2 context of its own per relit layer (relightGL.js), the AR layer's recording (captureRelightData.js),
 * the relit frame handed to three as a canvas texture. See relightPass.js for what it costs and when it draws.
 */
import * as THREE from 'three';
import { sanitizeDepthRelight } from '../depthRelightLayer';
import { relightTakeNow } from '../captureRelightData';
import { createRelightRenderer } from '../relightGL';
import { textureVideoOf } from './videoCanvasTexture';
import { markDrawing, relightSplitOf } from './relightPass';

const statesByEngine = new WeakMap();   // engine → Map(itemId → state)
const sanitized = new WeakMap();        // effect entry → { params, lights, key }
const IDLE_DISPOSE_MS = 5000;

function statesFor(engine) {
  let m = statesByEngine.get(engine);
  if (!m) { m = new Map(); statesByEngine.set(engine, m); m.sweptAt = 0; }
  return m;
}

function disposeState(st) {
  try { st.renderer?.dispose(); } catch { /* gone */ }
  try { st.texture?.dispose(); } catch { /* gone */ }
  st.renderer = null; st.texture = null;
}

function sweep(engine, states, now) {
  if (now - states.sweptAt < 1000) return;
  states.sweptAt = now;
  for (const [id, st] of states) {
    if (now - st.seen > IDLE_DISPOSE_MS) { disposeState(st); states.delete(id); }
  }
  if (!states.size) markDrawing(engine, false);
}

const entryOf = (fx) => {
  let s = sanitized.get(fx);
  if (!s) { const v = sanitizeDepthRelight(fx); s = { ...v, key: JSON.stringify(v) }; sanitized.set(fx, s); }
  return s;
};

/** relightPass.js bakeDepthRelight's work once this module is loaded: the same answer, for a layer it has checked (`fx` its
 *  Depth Relight entry, `take` its AR layer). */
export function bakeRelit(engine, item, clip, videoTexture, sourceSec, fx, take) {
  const data = relightTakeNow(take.dataUrl, () => engine.renderFrame?.());
  if (!data) return null;
  const src = textureVideoOf(videoTexture);
  if (!src) return null;
  const w = src.videoWidth || src.width; const h = src.videoHeight || src.height;
  if (!(w > 0 && h > 0)) return null;

  const now = performance.now();
  const states = statesFor(engine);
  sweep(engine, states, now);
  let st = states.get(item.id);
  if (!st) {
    st = { canvas: null, renderer: null, texture: null, failed: false, key: '', ver: -1, tex: null, k: -1, data: null, seen: now };
    states.set(item.id, st);
  }
  markDrawing(engine, true);
  st.seen = now;
  if (st.failed) return null;
  if (!st.renderer || st.renderer.lost || st.data !== data) {
    disposeState(st);
    st.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    try {
      st.renderer = st.canvas ? createRelightRenderer(st.canvas, {
        lens: data.lens, sensor: data.sensor, rotation: data.rotation, depthSize: data.depthSize,
        pinhole: data.room.pin, foot: [data.room.pin.width, data.room.pin.height],
      }) : null;
    } catch (err) {
      console.warn('[depth relight] the renderer did not start: ' + (err?.message || err));
      st.renderer = null;
    }
    if (!st.renderer) { st.failed = true; return null; }
    st.texture = new THREE.CanvasTexture(st.canvas);
    st.texture.minFilter = THREE.LinearFilter;
    st.texture.magFilter = THREE.LinearFilter;
    st.texture.generateMipmaps = false;
    st.data = data; st.key = ''; st.ver = -1; st.tex = null; st.k = -1;
  }

  // the picture's frame: a new one only when the video texture has one
  const fresh = st.tex !== videoTexture || st.ver !== videoTexture.version;
  if (fresh && src.readyState !== undefined && src.readyState < 2) return st.k >= 0 ? st.texture : null;
  const k = fresh || st.k < 0 ? data.frameAt(sourceSec) : st.k;
  const entry = entryOf(fx);
  const split = engine.exportActive ? null : relightSplitOf(item.id);
  const key = `${k}|${entry.key}|${split}|${w}x${h}`;
  if (!fresh && key === st.key) return st.texture;
  const steadyOn = entry.params.rlSteady !== 0;
  st.renderer.setFrame(src, w, h, data.lidar(k, steadyOn));
  st.renderer.render(data.room.renderState(entry, k, k / data.fps, split));
  st.texture.needsUpdate = true;
  st.key = key; st.k = k; st.tex = videoTexture; st.ver = videoTexture.version;
  return st.texture;
}
