/*
 * BEHIND picture by picture (PLANS/capture-followup/A-sequence-depth.md).
 *
 * BEHIND ▸ <object> on an AR layer (captureEditor.js setBehind) cuts the layer with the object's matte where the layer is
 * farther than the object: a Track Matte, Alpha Inverted, from a hidden copy of the footage (the "holder") with one matte mask
 * per object. A layer has one depth, so the matte's masks are keyed on or off per frame for the whole layer. An Unbound
 * sequence (sequenceUnbound.js: a preset dropped on the person, its pictures filmed in 3D by the take's camera round them)
 * reached the composite as ONE plate the same way, so the whole ring went behind the person or none of it.
 *
 * Now a layer that carries its own depth decides per pixel. The sequence renders its nested layers' depth once more (depth
 * only, through the camera that filmed them: sequenceComposite.js), and the matte pass cuts each pixel by each object's matte
 * only where that pixel is farther than the object (adjustmentComposite.js, the BEHIND gate). A picture in front of the person
 * stays over them, one behind passes under them, in the same frame.
 *
 * The data, written by setBehind on such a layer: each object mask of the holder carries the object's distance per take frame
 * (`mask.matte.dist`, metres along the view axis as the import measured it, 0 where the phone did not see the object) and the
 * take's editor px to a metre (`mask.matte.pxPerM`: the view distance the editor's camera measures for 1 m), its opacity left at
 * 100 with no keys. A layer with no depth of its own keeps the keyed whole-layer matte, and a holder with no `dist` is that
 * matte: nothing here runs for it.
 *
 * Pure (no three, no DOM): node --test src/components/videoEditor/behindDepth.test.mjs.
 */

/** Half-width of the soft band round the object's distance (m): the whole-layer matte's 3 cm margin (BEHIND_MARGIN_M). */
export const BEHIND_BAND_M = 0.03;
/** The longest distance track a matte keeps (frames: 20 min at 30 fps). */
export const MATTE_DIST_MAX = 36000;

const LAYER_MASK_ID = 'layerMask';
const FAR_PLANE = 0.999999;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * The depth fields a matte keeps (layerMask.js sanitizeMaskMatte): { dist, pxPerM } or {} — `dist` metres per take frame
 * (0 = not seen, rounded to the mm, at most MATTE_DIST_MAX), `pxPerM` > 0. Nothing is kept unless both are usable and the
 * object is seen at least once.
 */
export function sanitizeMatteDepth(raw) {
  const pxPerM = Number(raw?.pxPerM);
  if (!Array.isArray(raw?.dist) || !(pxPerM > 0) || !Number.isFinite(pxPerM) || pxPerM > 1e6) return {};
  const dist = raw.dist.slice(0, MATTE_DIST_MAX).map((v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 && n <= 1e4 ? Math.round(n * 1000) / 1000 : 0;
  });
  return dist.some((v) => v > 0) ? { dist, pxPerM } : {};
}

/**
 * An object's distance track for its matte (`obj`: captureEditor.js takeObjects' entry, `dist` from frame `from`): metres per
 * take frame 0 … frames − 1, 0 where it is not seen, with the take's editor px to a metre. {} when the object has no distance.
 */
export function matteDepthOf(obj, { frames, pxPerM }) {
  const n = Math.max(0, Math.min(MATTE_DIST_MAX, Math.round(Number(frames) || 0)));
  if (!n || !Array.isArray(obj?.dist)) return {};
  const from = Math.round(Number(obj.from) || 0);
  const dist = Array.from({ length: n }, (_, f) => {
    const v = obj.dist[f - from];
    return finite(v) && v > 0 ? v : 0;
  });
  return sanitizeMatteDepth({ dist, pxPerM });
}

/** The enabled matte masks of an item's Layer Mask, in fold order (each with its `mid` and `matte`). */
function matteMasksOf(item) {
  const fx = (item?.layerEffects || []).find((e) => e?.id === LAYER_MASK_ID);
  if (!fx || fx.enabled === false || !Array.isArray(fx.masks)) return [];
  return fx.masks.filter((m) => m && m.enabled !== false && m.kind === 'matte' && m.matte?.url && typeof m.mid === 'string');
}

/** Does the item (a Behind holder) carry an object distance on at least one of its matte masks? */
export function hasMatteDepth(item) {
  return matteMasksOf(item).some((m) => Array.isArray(m.matte.dist) && m.matte.pxPerM > 0);
}

/** The object's distance (m) at a source second of the holder (the matte's own clock: its fps and t0), or null where unseen. */
export function matteDistAt(matte, sourceSecond) {
  const dist = matte?.dist;
  if (!Array.isArray(dist) || !dist.length) return null;
  const fps = Number(matte.fps) > 0 ? Number(matte.fps) : 30;
  const f = Math.round((Number(sourceSecond) - (Number(matte.t0) || 0)) * fps);
  const v = dist[Math.max(0, Math.min(dist.length - 1, f))];
  return finite(v) && v > 0 ? v : null;
}

/**
 * The BEHIND gate of a holder at a source second: one entry per enabled matte mask, in fold order — { mid, z, band }: the
 * view distance (editor px) beyond which a pixel goes behind that object, and the soft band round it. A mask without a
 * distance there (not seen, or none recorded) has z 0: every pixel is behind it, which is what its matte alone does (an empty
 * matte cuts nothing). Null when the holder carries no distance at all: the plain matte, untouched.
 */
export function behindGate(holder, sourceSecond) {
  const masks = matteMasksOf(holder);
  if (!masks.some((m) => Array.isArray(m.matte.dist) && m.matte.pxPerM > 0)) return null;
  return masks.map((m) => {
    const px = Number(m.matte.pxPerM) > 0 ? Number(m.matte.pxPerM) : 0;
    const d = px ? matteDistAt(m.matte, sourceSecond) : null;
    return { mid: m.mid, z: d ? d * px : 0, band: BEHIND_BAND_M * (px || 1) };
  });
}

/**
 * A consumer's track matte asks for the BEHIND gate: inverted (BEHIND is Alpha Inverted), from a holder with distances.
 * `matte`: trackMatte.js getTrackMatte's; `holder`: the source item.
 */
export function wantsBehindGate(matte, holder) {
  if (!matte || (matte.mode !== 'alphaInverted' && matte.mode !== 'lumaInverted')) return false;
  return hasMatteDepth(holder);
}

const NO_PICTURE = new Set(['adjustment', 'audio', 'camera']);

/**
 * The nested channels whose layers stand at their own depth this frame: a picture's quad is where the picture is. Left out:
 * hidden channels, the camera's, adjustment layers and clip masks (a full-frame quad that draws no picture of its own), and a
 * track matte's source (hidden while a layer uses it). `activeItemOf(channel)`: the channel's item under the playhead, or null.
 * Returns the channel ids.
 */
export function pictureChannels(channels, clipsMap, activeItemOf) {
  const live = new Map();
  for (const ch of channels || []) {
    if (!ch || ch.visible === false || ch.kind === 'camera') continue;
    const item = activeItemOf(ch);
    const clip = item ? clipsMap.get(item.clipId) : null;
    if (!clip || NO_PICTURE.has(clip.mediaType)) continue;
    if ((clip.mediaType === 'shape' && item.shapeClipMask) || (clip.mediaType === 'text' && item.textClipMask)) continue;
    live.set(ch.id, item);
  }
  const sources = new Set();
  for (const item of live.values()) if (typeof item.trackMatte?.sourceId === 'string') sources.add(item.trackMatte.sourceId);
  return new Set([...live].filter(([, item]) => !sources.has(item.id)).map(([id]) => id));
}

/**
 * The view distance of a window depth `d` (0–1, the depth buffer's value) for a perspective camera with planes `near`, `far`
 * — what the gate's shader computes (clipShader.js / compositeNodes.js behind gate). The cleared far plane is Infinity.
 */
export function viewDistanceOf(d, near, far) {
  if (!(d < FAR_PLANE)) return Infinity;
  return (near * far) / (far - d * (far - near));
}

/** The window depth a perspective camera writes for view distance `z` (three's projection, both backends). */
export function windowDepthOf(z, near, far) {
  return (far * (z - near)) / (z * (far - near));
}

/**
 * What the gate leaves of a pixel (premultiplied colour × this): `matte` the object's coverage there, `z` the pixel's view
 * distance (Infinity: no depth — spill or an empty pixel, behind like an unknown layer), `gate` the object's { z, band }.
 */
export function gateKeep(matte, z, gate) {
  const lo = gate.z - gate.band; const hi = gate.z + gate.band;
  const t = Math.max(0, Math.min(1, (z - lo) / Math.max(1e-9, hi - lo)));
  const behind = t * t * (3 - 2 * t);
  return 1 - matte * behind;
}
