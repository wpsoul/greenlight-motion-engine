/*
 * Depth Relight: an AR layer's footage relit by the phone's own LiDAR (relightGL.js draws it, engine/relightPass.js runs it,
 * captureRelight.js holds the room's math and the looks). A layer effect in the Depth pack, on an AR layer only: its depth,
 * cameras and lens come from the recording, not from a depth model.
 *
 * The entry: { id: 'depthRelight', eid, enabled, params, lights: [≤ 4] }. Params are the room and the depth's handling; a light
 * is placed in the AR layer's world (metres, +Y up, the import's cameras), so it stays in the room as the camera moves:
 *   lid, name, type 'lamp' | 'sun', colour: kelvin (1500–12000) or color '#rrggbb' with kelvin 0, intensity, shadows, soft,
 *   wrap, gloss, flicker;
 *   a lamp placed 'surface': hangs `lift` m over the spot A on a surface of normal n (`on`: the surface's name), shining down
 *     onto it in a cone `beam`° wide (180: all round), falling to half at `reach` m;
 *   a lamp placed 'point': on the line from the camera C (of the frame it was put on) to the depth point P (`pOn`), `dist` m
 *     from C; aimed at the point T (`aimOn`);
 *   a sun: no place, its direction az (° round, 0 behind the camera of the AR layer's first frame) and el (° up).
 * Nothing here is keyframed.
 */
export const DEPTH_RELIGHT_LAYER_EFFECT_ID = 'depthRelight';
export const RL_IS_PRO = false;
export const RL_MAX_LIGHTS = 4;
export const RL_LOOK_IDS = ['night', 'sun', 'neon', 'screen', 'custom'];

export const RL_DEFAULTS = Object.freeze({
  rlLook: 'night',
  rlRoomLevel: 0.16,
  rlRoomKelvin: 9000,
  rlAO: 0.7,
  rlSnap: 0.85,
  rlSteady: 1,
  rlPlanes: 1,
  rlView: 0,
});

export const RL_NUMBER_FIELDS = Object.freeze([
  { key: 'rlRoomLevel', label: 'Room light', min: 0, max: 1.5, step: 0.005, note: 'The room\'s own light, 0–1.5 (1: as filmed).' },
  { key: 'rlRoomKelvin', label: 'Room colour', min: 1500, max: 12000, step: 25, suffix: ' K', note: 'Tints the room\'s light; the phone\'s white balance keeps it as filmed.' },
  { key: 'rlAO', label: 'Contact shadows', min: 0, max: 1, step: 0.005 },
  { key: 'rlSnap', label: 'Edge snap', min: 0, max: 1, step: 0.005, note: 'How much the LiDAR\'s soft edges follow the picture\'s.' },
]);

export const RL_ENUM_FIELDS = Object.freeze([
  { key: 'rlSteady', label: 'Steady depth', options: [[0, 'Off'], [1, 'On']] },
  { key: 'rlPlanes', label: 'Flat surfaces', options: [[0, 'Off'], [1, 'On']] },
  { key: 'rlView', label: 'View', options: [[0, 'Result'], [1, 'Light'], [4, 'Shadows'], [2, 'Normals'], [3, 'Depth']] },
]);

export const RL_LIGHT_FIELDS = Object.freeze([
  { key: 'intensity', label: 'Intensity', min: 0, max: 12, step: 0.02, default: 3 },
  { key: 'kelvin', label: 'Temperature', min: 0, max: 12000, step: 25, suffix: ' K', default: 3200, note: '0: the light has a colour (color) instead.' },
  { key: 'reach', label: 'Reach', min: 0.05, max: 4, step: 0.005, suffix: ' m', default: 0.4 },
  { key: 'beam', label: 'Beam', min: 20, max: 180, step: 0.5, suffix: '°', default: 120 },
  { key: 'lift', label: 'Height', min: 0.02, max: 1.5, step: 0.005, suffix: ' m', default: 0.25 },
  { key: 'dist', label: 'Distance', min: 0.1, max: 8, step: 0.005, suffix: ' m', default: 1 },
  { key: 'az', label: 'Direction', min: -180, max: 180, step: 0.5, suffix: '°', default: -68 },
  { key: 'el', label: 'Height', min: 2, max: 89, step: 0.25, suffix: '°', default: 30 },
  { key: 'shadows', label: 'Shadows', min: 0, max: 1, step: 0.005, default: 0.9 },
  { key: 'soft', label: 'Softness', min: 0, max: 0.1, step: 0.0005, default: 0.02 },
  { key: 'wrap', label: 'Wrap', min: 0, max: 1, step: 0.005, default: 0.2 },
  { key: 'gloss', label: 'Gloss', min: 0, max: 1, step: 0.005, default: 0.3 },
  { key: 'flicker', label: 'Flicker', min: 0, max: 1, step: 0.005, default: 0 },
]);

const num = (v, def, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const vec = (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x))) ? v.map((x) => Math.round(Number(x) * 1e5) / 1e5) : null);
const name = (v, def) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : def);
const HEX = /^#[0-9a-f]{6}$/i;
const LID = /^[A-Za-z0-9_-]{1,24}$/;

/** A light as stored (see the top), or null when it cannot be drawn (a lamp with no place). */
export function sanitizeRelightLight(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const out = { lid: typeof raw.lid === 'string' && LID.test(raw.lid) ? raw.lid : `l${index + 1}`, name: name(raw.name, `Light ${index + 1}`) };
  out.type = raw.type === 'sun' ? 'sun' : 'lamp';
  for (const f of RL_LIGHT_FIELDS) out[f.key] = num(raw[f.key], f.default, f.min, f.max);
  if (out.kelvin > 0 && out.kelvin < 1500) out.kelvin = 1500;
  out.color = typeof raw.color === 'string' && HEX.test(raw.color) ? raw.color.toLowerCase() : '#ffffff';
  if (out.type === 'sun') return out;
  if (raw.place === 'point') {
    const P = vec(raw.P); const C = vec(raw.C); const T = vec(raw.T);
    if (!P || !C) return null;
    return { ...out, place: 'point', P, C, T: T || P, pOn: name(raw.pOn, 'Depth point'), aimOn: name(raw.aimOn, 'Depth point') };
  }
  const A = vec(raw.A); const n = vec(raw.n);
  if (!A || !n) return null;
  return { ...out, place: 'surface', A, n, on: name(raw.on, 'Depth point') };
}

/** The entry's params and lights, sanitized: { params, lights }. */
export function sanitizeDepthRelight(raw) {
  const params = {};
  for (const f of RL_NUMBER_FIELDS) params[f.key] = num(raw?.params?.[f.key], RL_DEFAULTS[f.key], f.min, f.max);
  for (const f of RL_ENUM_FIELDS) {
    const v = Number(raw?.params?.[f.key]);
    params[f.key] = f.options.some(([o]) => o === v) ? v : RL_DEFAULTS[f.key];
  }
  params.rlLook = RL_LOOK_IDS.includes(raw?.params?.rlLook) ? raw.params.rlLook : RL_DEFAULTS.rlLook;
  const lights = [];
  const ids = new Set();
  for (const [i, l] of (Array.isArray(raw?.lights) ? raw.lights : []).entries()) {
    if (lights.length >= RL_MAX_LIGHTS) break;
    const s = sanitizeRelightLight(l, i);
    if (!s) continue;
    while (ids.has(s.lid)) s.lid = `${s.lid.slice(0, 20)}${lights.length + 1}`;
    ids.add(s.lid);
    lights.push(s);
  }
  return { params, lights };
}

/** The layer's Depth Relight entry when it is on, else null. */
export function depthRelightOf(item) {
  const e = (item?.layerEffects || []).find((x) => x?.id === DEPTH_RELIGHT_LAYER_EFFECT_ID);
  return e && e.enabled !== false ? e : null;
}
