/*
 * Where a layer under an AR video's Camera Lock crop (Phone framing, Steady, Face lock, Whole person) or its Mirror is SEEN: those
 * are adjustment layers that move, zoom, turn and flip the whole picture under them (engine/adjustmentComposite.js, the mesh's own
 * scale, turn and move: engine/meshTransform.js), so the preview's selection box, handles and drags (PreviewTransformOverlay.jsx)
 * go through the same 2D map, after the project camera. Small and free of the capture code (which loads only with an AR video):
 * with no such adjustment in the project, every answer is "none" and nothing else runs.
 *
 *   captureAdjustments   the project's capture adjustments, once per channel list: [{ channelIndex, item, startTime, endTime }]
 *   adjustmentsOver      those over a channel at a time, lowest first, with their progress
 *   screenAffine         their 2D map of frame px (y down): { matrix, forward, inverse, svg, zoom, identity }, or null for none
 *   layerScreen          that map for one layer of activeLayers' (its channelIndex) at a time: what the selection box, the masks,
 *                        the rig pins and the Auto Fill points (PreviewTransformOverlay, MaskOverlay, RigPinOverlay,
 *                        AutoFillPointsOverlay) are seen through
 *   withScreen           the project camera's affine (PreviewTransformOverlay.js cameraAffine) followed by that map: the same shape
 */
import { getTimelineLayout } from './speedUtils.js';

const D2R = Math.PI / 180;
const fin = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const isCaptureAdjustment = (it) => !!(it?.captureFaceLock || it?.captureMirror);

/** The project's capture adjustments (a lock crop, a Mirror) on visible channels: [{ channelIndex, item, startTime, endTime }]. */
export function captureAdjustments(channels) {
  const out = [];
  (channels || []).forEach((ch, channelIndex) => {
    if (ch?.visible === false || !(ch.items || []).some(isCaptureAdjustment)) return;
    const layout = getTimelineLayout(ch.items, { unsnapped: ch.unsnapped });
    ch.items.forEach((item, i) => {
      if (isCaptureAdjustment(item) && layout[i]) out.push({ channelIndex, item, startTime: layout[i].startTime, endTime: layout[i].endTime });
    });
  });
  return out;
}

/** The capture adjustments over channel `channelIndex` at time t (s), lowest first: [{ item, progress (0–1 of its span) }]. */
export function adjustmentsOver(list, channelIndex, t) {
  return (list || []).filter((a) => a.channelIndex > channelIndex && t >= a.startTime && t < a.endTime)
    .sort((a, b) => a.channelIndex - b.channelIndex)
    .map((a) => ({ item: a.item, progress: a.endTime > a.startTime ? Math.max(0, Math.min(1, (t - a.startTime) / (a.endTime - a.startTime))) : 0 }));
}

const mul = (A, B) => [                                          // A after B, both [a, b, c, d, e, f] (SVG's matrix)
  A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
];

/** One adjustment's map of frame px: the plane scaled (and flipped by mirrorH) and turned about the frame's middle, then moved. */
export function adjustmentMatrix(item, kf, W, H) {
  const Z = fin(item?.zoom, 1) * fin(kf?.scale, 1);
  const rot = (fin(item?.rotateZ, fin(item?.rotation)) + fin(kf?.rotate)) * D2R;
  const m = item?.mirrorH ? -1 : 1;
  const c = Math.cos(rot); const s = Math.sin(rot);
  const a = Z * c * m; const b = Z * s * m; const cc = -Z * s; const d = Z * c;
  const ex = W / 2 + ((fin(item?.panX) + fin(kf?.xPercent)) / 100) * W;
  const ey = H / 2 + ((fin(item?.panY) + fin(kf?.yPercent)) / 100) * H;
  return [a, b, cc, d, ex - (a * W) / 2 - (cc * H) / 2, ey - (b * W) / 2 - (d * H) / 2];
}

/** The 2D map the capture adjustments `list` ([{ item, kf }], lowest first) make of frame px, or null without one. */
export function screenAffine(list, W, H) {
  if (!list?.length) return null;
  let M = [1, 0, 0, 1, 0, 0];
  for (const { item, kf } of list) M = mul(adjustmentMatrix(item, kf, W, H), M);
  const det = M[0] * M[3] - M[1] * M[2];
  const identity = Math.abs(M[0] - 1) < 1e-9 && Math.abs(M[3] - 1) < 1e-9 && Math.abs(M[1]) < 1e-9 && Math.abs(M[2]) < 1e-9 && Math.abs(M[4]) < 1e-6 && Math.abs(M[5]) < 1e-6;
  if (identity || Math.abs(det) < 1e-12) return null;
  const I = [M[3] / det, -M[1] / det, -M[2] / det, M[0] / det];
  return {
    matrix: M, identity: false, zoom: Math.sqrt(Math.abs(det)), flipped: det < 0,
    svg: `matrix(${M.map((v) => Number(v.toFixed(9))).join(' ')})`,
    forward: (x, y) => ({ x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] }),
    inverse: (x, y) => { const u = x - M[4]; const v = y - M[5]; return { x: I[0] * u + I[2] * v, y: I[1] * u + I[3] * v }; },
  };
}

/** The map over `layer` (activeLayers' entry) at time t: screenAffine of adjustmentsOver, `keysAt(item, progress)` the editor's
 *  keyframe values (gsapTransitions.js getItemKeyframeValues); null without one. `list`: captureAdjustments'. */
export function layerScreen(list, layer, t, W, H, keysAt) {
  if (!list?.length || !layer) return null;
  return screenAffine(adjustmentsOver(list, layer.channelIndex, t).map(({ item, progress }) => ({ item, kf: keysAt(item, progress) })), W, H);
}

/** The camera's affine (cameraAffine's: inverse, svg, zoom, and forward / identity / perspective where it has them), then `screen`
 *  (screenAffine's or null). */
export function withScreen(cam, screen) {
  if (!screen) return cam;
  return {
    ...cam,
    identity: false,
    zoom: cam.zoom * screen.zoom,
    svg: `${screen.svg}${cam.svg ? ` ${cam.svg}` : ''}`,
    forward: (x, y) => { const p = cam.forward ? cam.forward(x, y) : { x, y }; return screen.forward(p.x, p.y); },
    inverse: (x, y) => { const p = screen.inverse(x, y); return cam.inverse(p.x, p.y); },
    screen,
  };
}
