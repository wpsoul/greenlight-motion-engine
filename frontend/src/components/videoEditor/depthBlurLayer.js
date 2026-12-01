/*
 * Background blur: an AR layer's footage blurred by its own depth (the phone's LiDAR or TrueDepth, or Deep Analysis's), sharp at
 * the focus and more the farther a thing lies from it, the person kept clean by their mask (captureBlurMaps.js holds the maths,
 * depthBlurGL.js draws it, engine/depthBlurPass.js runs it). A layer effect on an AR layer only, set from its VFX tab (BACKGROUND
 * BLUR); the Camera layer's depth of field is set to the same focus and amount, so the text, pictures and 3D laid into the AR
 * layer blur by their own distance with it.
 *
 * The entry: { id: 'depthBlur', eid, enabled, params, point? }:
 *   dbFStop     the amount, read like an f-number (smaller: more blur; f/2.8 a portrait's); 0: sharp
 *   dbFocus     0 the person (their distance from the depth under their mask, frame by frame), 1 a point of the room (`point`:
 *               world metres, the AR layer's import; its distance from each frame's camera), 2 a distance (dbDistance)
 *   dbDistance  metres: the focus in mode 2, and the fallback of the others (a frame with nobody, a take with no cameras)
 *   dbSteady    1: each frame's depth agrees with the frames ±2 (relightSteady.js); 0: as recorded
 *   dbView      0 the result; 1 the focus map (sharp as filmed, the background tinted orange, the foreground blue, by how much)
 *   dbTie       1: the AR layer's Camera layer decides the focus and the amount (its depth of field, at the frame shown: the VFX tab
 *               writes both, and an edit in the Camera panel moves the footage too); 0: the entry's own (no Camera layer)
 *   dbPxPerM    the Camera layer's px to a metre (the AR layer's world, takeWorld's): its focus distance in metres
 * `camBefore` { fields, keys }: the Camera item's depth of field before the blur took it (its OWNED fields and their key tracks),
 * put back when the blur is removed.
 * Nothing here is keyframed.
 */
export const DEPTH_BLUR_LAYER_EFFECT_ID = 'depthBlur';
export const DB_IS_PRO = false;
export const DB_FOCUS = Object.freeze({ person: 0, point: 1, distance: 2 });

export const DB_DEFAULTS = Object.freeze({
  dbFStop: 2.8,
  dbFocus: 0,
  dbDistance: 2,
  dbSteady: 0,
  dbView: 0,
  dbTie: 0,
  dbPxPerM: 1000,
});
/** The Camera item's fields (and key tracks) the blur owns while it is on: captureBlurEdit.js writes them, camBefore keeps them. */
export const DB_CAMERA_FIELDS = Object.freeze(['camDofEnabled', 'camFStop', 'camAperture', 'camBlurLevel', 'camFocusDistance', 'camMaxCoc']);

export const DB_NUMBER_FIELDS = Object.freeze([
  { key: 'dbFStop', label: 'f-number', min: 0, max: 22, step: 0.1, note: 'Smaller: more blur (f/1.4 strong, f/2.8 a portrait\'s, f/8 a little). 0: sharp.' },
  { key: 'dbDistance', label: 'Distance', min: 0.1, max: 50, step: 0.01, suffix: ' m', note: 'The focus with dbFocus 2, and the fallback of the person and the point.' },
  { key: 'dbPxPerM', label: 'Camera px a metre', min: 1, max: 100000, step: 1, note: 'With dbTie 1: the Camera layer\'s units (the AR layer\'s import world.pxPerMetre).' },
]);

export const DB_ENUM_FIELDS = Object.freeze([
  { key: 'dbFocus', label: 'Focus on', options: [[0, 'Person'], [1, 'Point'], [2, 'Distance']] },
  { key: 'dbSteady', label: 'Steady depth', options: [[0, 'Off'], [1, 'On']] },
  { key: 'dbView', label: 'View', options: [[0, 'Result'], [1, 'Focus']] },
  { key: 'dbTie', label: 'Lens', options: [[0, 'Own'], [1, 'Camera layer']] },
]);

const num = (v, def, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

const KEY_MAX = 20000;
/** camBefore, sanitized: { fields: { name: number }, keys: { name: [{ position, value, easing }] } } or null. */
export function sanitizeCameraBefore(b) {
  if (!b || typeof b !== 'object') return null;
  const fields = {}; const keys = {};
  for (const k of DB_CAMERA_FIELDS) {
    let v = b.fields?.[k];
    if (typeof v === 'boolean') v = v ? 1 : 0;
    if (v !== undefined && v !== null && Number.isFinite(Number(v))) fields[k] = Number(v);
    const track = b.keys?.[k];
    if (Array.isArray(track)) {
      keys[k] = track.slice(0, KEY_MAX).filter((e) => e && Number.isFinite(Number(e.position)) && Number.isFinite(Number(e.value)))
        .map((e) => ({ position: Math.max(0, Math.min(100, Number(e.position))), value: String(Number(e.value)), ...(typeof e.easing === 'string' ? { easing: e.easing.slice(0, 40) } : {}) }));
    }
  }
  return { fields, keys };
}

/** The entry's params, point and camBefore, sanitized: { params, point (world metres or null), camBefore (or null) }. */
export function sanitizeDepthBlur(raw) {
  const params = {};
  for (const f of DB_NUMBER_FIELDS) params[f.key] = num(raw?.params?.[f.key], DB_DEFAULTS[f.key], f.min, f.max);
  for (const f of DB_ENUM_FIELDS) {
    const v = Number(raw?.params?.[f.key]);
    params[f.key] = f.options.some(([o]) => o === v) ? v : DB_DEFAULTS[f.key];
  }
  const p = raw?.point;
  const point = Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(Number(x)) && Math.abs(Number(x)) < 1e4)
    ? p.map((x) => Math.round(Number(x) * 1e5) / 1e5) : null;
  return { params, point, camBefore: sanitizeCameraBefore(raw?.camBefore) };
}

/** The layer's Background blur entry when it is on, else null. */
export function depthBlurOf(item) {
  const e = (item?.layerEffects || []).find((x) => x?.id === DEPTH_BLUR_LAYER_EFFECT_ID);
  return e && e.enabled !== false ? e : null;
}
