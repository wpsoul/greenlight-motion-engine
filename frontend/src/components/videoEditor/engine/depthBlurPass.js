/*
 * Background blur in the compositor: an AR layer's footage blurred by its own depth (depthBlurGL.js) INTO the layer's picture, as
 * Depth Relight relights it (relightPass.js): setupMesh hands over the video's texture (or the relit one); this returns a canvas
 * texture holding the blurred frame at the picture's own size, so masks, effects, mattes, the camera, a sequence and the export all
 * see an AR layer filmed with that lens.
 *
 * Cost: nothing for any other layer, nor for an AR layer whose blur is off, at 0 or tied to a Camera layer whose depth of field is
 * off at this frame (no module, no context, no file). Its code
 * (depthBlurRender.js: the renderer, the recording's reader) loads on the first blurred layer, like the recording itself; until both
 * are in, the layer draws as filmed and the frame is drawn again when they are. For a blurred one: a WebGL 2 context of its own
 * (freed 5 s after the layer stops drawing), the picture uploaded once a new frame, three passes (two on a grid of half the picture
 * or less), and the frame's maps on the main thread (~2.7 ms for a frame not seen yet), only when the picture or the blur changed;
 * the copies of its footage put in the Scene take the same picture (one blur a frame for all of them).
 */
/* global WeakRef */
import { depthBlurOf } from '../depthBlurLayer';
import { takeOfClip } from '../captureSource';

let render = null;
let loading = null;
const waiting = new Set();
function loadRender(engine) {
  waiting.add(new WeakRef(engine));
  if (!loading) {
    loading = import('./depthBlurRender.js').then((m) => {
      render = m;
      for (const ref of waiting) ref.deref()?.renderFrame?.();
      waiting.clear();
    }, (err) => {
      loading = null;
      waiting.clear();
      console.warn('[background blur] the renderer did not load: ' + (err?.message || err));
    });
  }
}

/** Whether an entry draws anything: the focus map; tied to the Camera layer (dbTie), its depth of field on at this frame; else an
 *  amount over 0. */
const draws = (engine, fx) => {
  const p = fx?.params || {};
  if (Number(p.dbView) === 1) return true;
  const pose = Number(p.dbTie) === 1 ? engine.cameraPose : null;
  if (pose) return Number(pose.camDofEnabled) >= 0.5 && Number(pose.camAperture) > 0 && Number(pose.camBlurLevel ?? 100) > 0;
  return Number(p.dbFStop) > 0;
};

/**
 * → the texture to draw this AR layer with (its blurred picture), or null (draw `texture` as it is: no Background blur, at 0, not
 * an AR layer, its renderer or its recording still loading, no depth, or no WebGL 2). `sourceSec` is the picture's time in the
 * recording.
 */
export function bakeDepthBlur(engine, item, clip, texture, sourceSec) {
  const fx = depthBlurOf(item);
  if (!fx || !texture || !draws(engine, fx)) return null;
  const take = takeOfClip(clip);
  if (!take) return null;
  if (!render) { loadRender(engine); return null; }
  return render.bakeBlurred(engine, item, clip, texture, sourceSec, fx, take);
}

/** Whether the renderer's code is loaded (the checks: nothing loads for a layer without the blur). */
export const depthBlurLoaded = () => !!render || !!loading;
