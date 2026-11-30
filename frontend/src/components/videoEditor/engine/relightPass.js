/*
 * Depth Relight in the compositor: an AR layer's footage relit by its LiDAR (relightGL.js) INTO the layer's picture, like the
 * drawn cursor of a screen recording (recordingCursorPass.js). setupMesh hands over the video's texture; this returns a canvas
 * texture holding the relit frame at the picture's own size, so masks, effects, mattes, the camera and the export all see an AR
 * layer that was simply filmed in that light.
 *
 * The relight has a WebGL 2 context of its own per relit layer (three's, WebGL or WebGPU, only uploads the result), freed 5 s
 * after the layer stops drawing. The depth follows the picture: the take frame moves on only when the video texture has a new
 * frame, so a pending seek never pairs the next frame's depth with the last frame's picture.
 * Cost: nothing for any other layer, and its code (relightRender.js: the renderer, the recording's reader) loads on the first
 * relit layer, like the recording itself: until both are in, the layer draws as filmed and the frame is drawn again when they
 * are. For a relit one, ~2–4 ms of GPU a frame at 1080 × 1920 (the passes at ≤ 480 px) plus the Steady depth (~5 ms of main
 * thread for a frame not seen yet), and only when the picture or the effect changed.
 */
/* global WeakRef */
import { depthRelightOf } from '../depthRelightLayer';
import { takeOfClip } from '../captureSource';

const drawing = new Set();              // WeakRefs of the engines drawing a relit layer (a split change repaints them)
const drawingRef = new WeakMap();       // engine → its WeakRef in `drawing`
/** relightRender.js: an engine starts or stops drawing a relit layer. */
export const markDrawing = (engine, on) => {
  const r = drawingRef.get(engine);
  if (on && !r) { const ref = new WeakRef(engine); drawingRef.set(engine, ref); drawing.add(ref); }
  if (!on && r) { drawing.delete(r); drawingRef.delete(engine); }
};
const preview = new Map();              // itemId → { split } (the preview's before / after; never in an export)

/** The preview's before / after for a layer: `split` 0–1 (the left part shows the footage as filmed) or null. */
export function setRelightSplit(itemId, split) {
  const was = preview.get(itemId)?.split ?? null;
  const next = split == null ? null : Math.max(0, Math.min(1, split));
  if (was === next) return;
  if (next == null) preview.delete(itemId);
  else preview.set(itemId, { split: next });
  for (const ref of drawing) {
    const engine = ref.deref();
    if (!engine) drawing.delete(ref);
    else if (!engine.exportActive && !engine.isPlaying) engine.renderFrame?.();
  }
}
export const relightSplitOf = (itemId) => preview.get(itemId)?.split ?? null;

// the renderer's code, loaded on the first relit layer; the engines that asked meanwhile draw their frame again once it is in
let render = null;
let loading = null;
const waiting = new Set();
function loadRender(engine) {
  waiting.add(new WeakRef(engine));
  if (!loading) {
    loading = import('./relightRender.js').then((m) => {
      render = m;
      for (const ref of waiting) ref.deref()?.renderFrame?.();
      waiting.clear();
    }, (err) => {
      loading = null;
      waiting.clear();
      console.warn('[depth relight] the renderer did not load: ' + (err?.message || err));
    });
  }
}

/**
 * → the texture to draw this AR layer with (its relit picture), or null (draw the video texture as it is: no Depth Relight,
 * not an AR layer, its renderer or its recording still loading, or no WebGL 2). `sourceSec` is the picture's time in the
 * recording.
 */
export function bakeDepthRelight(engine, item, clip, videoTexture, sourceSec) {
  const fx = depthRelightOf(item);
  if (!fx || !videoTexture) return null;
  const take = takeOfClip(clip);
  if (!take) return null;
  if (!render) { loadRender(engine); return null; }
  return render.bakeRelit(engine, item, clip, videoTexture, sourceSec, fx, take);
}
