/*
 * Depth Relight · the room (look-dev: html/INTERFACE/capture-relight-lab/lab.js). Plain math, no DOM: the engine, the panel, the
 * light handles over the player and node all use it.
 *
 * A room is an AR layer's cameras (one a frame, the AR layer's world: metres, +Y up), its measured surfaces (scene.json), the
 * picture's lens (a point of the picture, 0–1, to a ray) and the sensor's (a ray to a pixel of the LiDAR). Lights live in the
 * world (depthRelightLayer.js has their fields), so each frame sees them through its own camera. Depth is a frame's LiDAR:
 * { mm (Uint16Array, millimetres, 0 none), cf (Uint8Array, confidence 0–2) }, w × h in the sensor's way up.
 */
import { RL_DEFAULTS, RL_MAX_LIGHTS } from './depthRelightLayer.js';
import { RELIGHT_MAX_PLANES } from './relightGL.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const mtv = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const UP = [0, 1, 0];
export const PLANE_TOL = 0.035;
const EXTENT_PAD = 0.03;
export const PHONE_KELVIN_DEFAULT = 5500;

// ── colour ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A colour temperature as sRGB 0–1 (Tanner Helland's fit of the Planckian locus). */
export function kelvinRgb(K) {
  const t = K / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [r, g, b].map((x) => clamp(x, 0, 255) / 255);
}
export const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) / 255);
export const rgbHex = (c) => `#${c.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** A light's colour as sRGB 0–1. */
export const lightRgb = (l) => (l.kelvin ? kelvinRgb(l.kelvin) : hexRgb(l.color || '#ffffff'));
/** A light's colour, linear, its brightest channel at 1. */
export const lightLin = (l) => { const c = lin(lightRgb(l)); const m = Math.max(...c) || 1; return c.map((x) => x / m); };
/** The room's own light: the footage dimmed and tinted, the tint relative to the phone's white balance, at equal brightness. */
export function roomLin(params, phoneKelvin = PHONE_KELVIN_DEFAULT) {
  const a = lin(kelvinRgb(params.rlRoomKelvin)); const b = lin(kelvinRgb(phoneKelvin));
  const t = a.map((x, i) => x / b[i]); const y = luma(t) || 1;
  return t.map((x) => (x / y) * params.rlRoomLevel);
}

/** One row of colours: four temperatures, two colours (then the custom colour, in the panel). */
export const RL_SWATCHES = Object.freeze([
  { id: 'candle', label: 'Candle', kelvin: 1900 }, { id: 'lamp', label: 'Lamp', kelvin: 2700 }, { id: 'sun', label: 'Sun', kelvin: 4300 },
  { id: 'day', label: 'Daylight', kelvin: 6500 }, { id: 'magenta', label: 'Magenta', color: '#ff2fa0' }, { id: 'cyan', label: 'Cyan', color: '#22d8ff' },
]);
export const isCustomColour = (l) => !l.kelvin && !RL_SWATCHES.some((w) => w.color && w.color === l.color);

// ── the looks ──────────────────────────────────────────────────────────────────────────────────────────────────────
// A look's lamp is put on the picture where `at` says (u, v 0–1) on the frame the look is chosen on; it hangs over the spot
// there by its `lift`. Beam: a lamp shines down onto the spot in a cone that wide; 180° is a bare bulb, all round.

export const RL_LOOKS = Object.freeze({
  night: {
    name: 'Night · desk lamp', icon: 'moon', room: { level: 0.16, kelvin: 9000 }, ao: 0.7, lights: [
      { name: 'Lamp', at: [0.15, 0.52], lift: 0.34, beam: 110, kelvin: 2700, intensity: 5.5, reach: 0.35, shadows: 0.95, soft: 0.02, wrap: 0.15, gloss: 0.35, flicker: 0 },
      { name: 'Screen', at: [0.72, 0.4], lift: 0.16, beam: 180, kelvin: 0, color: '#9fc4ff', intensity: 0.7, reach: 0.3, shadows: 0.6, soft: 0.05, wrap: 0.3, gloss: 0.1, flicker: 0.12 },
    ],
  },
  sun: {
    name: 'Window sun', icon: 'sun', room: { level: 0.5, kelvin: 7000 }, ao: 0.5, lights: [
      { name: 'Sun', type: 'sun', az: -68, el: 30, beam: 180, kelvin: 4300, intensity: 2.6, shadows: 0.9, soft: 0.008, wrap: 0.1, gloss: 0.4, flicker: 0 },
    ],
  },
  neon: {
    name: 'Neon', icon: 'neon', room: { level: 0.1, kelvin: 9500 }, ao: 0.8, lights: [
      { name: 'Magenta', at: [0.08, 0.56], lift: 0.28, beam: 180, kelvin: 0, color: '#ff2fa0', intensity: 2.2, reach: 0.32, shadows: 0.85, soft: 0.03, wrap: 0.25, gloss: 0.5, flicker: 0 },
      { name: 'Cyan', at: [0.9, 0.62], lift: 0.3, beam: 180, kelvin: 0, color: '#22d8ff', intensity: 2.2, reach: 0.32, shadows: 0.85, soft: 0.03, wrap: 0.25, gloss: 0.5, flicker: 0 },
    ],
  },
  screen: {
    name: 'Screen glow', icon: 'screen', room: { level: 0.07, kelvin: 9000 }, ao: 0.6, lights: [
      { name: 'Screen', at: [0.72, 0.4], lift: 0.14, beam: 180, kelvin: 0, color: '#a8c8ff', intensity: 4.5, reach: 0.4, shadows: 0.8, soft: 0.04, wrap: 0.35, gloss: 0.3, flicker: 0.15 },
    ],
  },
});
export const RL_NEW_LIGHT = Object.freeze({ name: 'Light', type: 'lamp', lift: 0.25, beam: 120, kelvin: 3200, color: '#ffffff', intensity: 3, reach: 0.4, shadows: 0.9, soft: 0.02, wrap: 0.2, gloss: 0.3, flicker: 0 });
/** The room a first light starts when the layer had no relight yet. */
export const RL_CUSTOM_ROOM = Object.freeze({ rlLook: 'custom', rlRoomLevel: 0.35, rlRoomKelvin: 7500, rlAO: 0.6 });

/** The default of a field for a look (the panel's reset dot): a param key, or `l.<field>` of `light` (by its name in the look). */
export function lookDefault(look, key, light = null, phoneKelvin = PHONE_KELVIN_DEFAULT) {
  const L = RL_LOOKS[look];
  if (key === 'rlRoomLevel') return L ? L.room.level : 1;
  if (key === 'rlRoomKelvin') return L ? L.room.kelvin : phoneKelvin;
  if (key === 'rlAO') return L ? L.ao : RL_CUSTOM_ROOM.rlAO;
  if (key === 'rlSnap') return RL_DEFAULTS.rlSnap;
  if (!key.startsWith('l.') || !light) return undefined;
  const spec = (L && L.lights.find((x) => x.name === light.name)) || RL_NEW_LIGHT;
  return spec[key.slice(2)];
}

// ── the room ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * `{ cams: [{ R, t }] (world → camera metres), surfaces: scene.json's ([{ id, name, n, d, c, u, v, box }]), grid: scene.json's (which
 * surfaces each frame shows) or null, pin: { f, cx, cy, width, height } (the picture's lens), lens: { f, cx, cy, k1 } (the
 * sensor's, in upright px of the sensor's size), sensor: [W, H], rotation, depthSize: [w, h], phoneKelvin, fps }` → the room's
 * math (below).
 */
export function relightRoom(o) {
  const cams = o.cams;
  const NF = cams.length;
  const pin = o.pin;
  const [SW, SH] = o.sensor;
  const [DW, DH] = o.depthSize;
  const rot = o.rotation || 0;
  const L = o.lens;
  const fk = (k) => clamp(Math.round(k), 0, NF - 1);
  const toCam = (k, X) => { const c = cams[fk(k)]; return add(mv(c.R, X), c.t); };
  const toWorld = (k, Pc) => { const c = cams[fk(k)]; return mtv(c.R, add(Pc, c.t, -1)); };
  const centre = (k) => toWorld(k, [0, 0, 0]);
  /** A world point on frame k's picture: [u, v (0–1), z (m along the view)], or null behind the camera. */
  const project = (k, X) => { const p = toCam(k, X); return p[2] > 0.03 ? [(pin.f * p[0] / p[2] + pin.cx) / pin.width, (pin.f * p[1] / p[2] + pin.cy) / pin.height, p[2]] : null; };
  const rayOf = (u, v) => [(u * pin.width - pin.cx) / pin.f, (v * pin.height - pin.cy) / pin.f, 1];

  // the surfaces each frame shows most (the renderer keeps at most RELIGHT_MAX_PLANES flat), from the hover grid
  const surfaces = (o.surfaces || []).filter((s) => Array.isArray(s?.n) && Number.isFinite(s?.d));
  const g = o.grid;
  const shownCache = new Map();
  const shownAt = (k) => {
    if (surfaces.length <= RELIGHT_MAX_PLANES || !g?.frames?.length) return surfaces.slice(0, RELIGHT_MAX_PLANES);
    const q = clamp(Math.round(k / (g.every || 6)), 0, g.frames.length - 1);
    if (shownCache.has(q)) return shownCache.get(q);
    const count = new Map();
    for (const ch of g.cells[q] || '') {
      if (ch === '0' || ch === 'z') continue;
      count.set(ch, (count.get(ch) || 0) + 1);
    }
    const all = o.surfaces || [];
    const list = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([ch]) => all[parseInt(ch, 36) - 1]).filter((s) => s && surfaces.includes(s)).slice(0, RELIGHT_MAX_PLANES);
    shownCache.set(q, list);
    return list;
  };
  /** Frame k's flat surfaces in its camera's metres: [{ n, d, name, s (scene.json's) }] (n · P = d). */
  const planesAt = (k) => {
    const c = cams[fk(k)];
    return shownAt(k).map((s) => { const n = mv(c.R, s.n); return { n, d: s.d + dot(n, c.t), name: s.name, s }; });
  };
  /** Whether a world point lies within a surface's measured box (scene.json's c, u, v, box), EXTENT_PAD m round it. */
  const withinSurface = (s, X) => {
    if (![s.c, s.u, s.v, s.box].every(Array.isArray)) return true;
    const w = add(X, s.c, -1); const a = dot(w, s.u); const b = dot(w, s.v);
    return a >= s.box[0] - EXTENT_PAD && a <= s.box[2] + EXTENT_PAD && b >= s.box[1] - EXTENT_PAD && b <= s.box[3] + EXTENT_PAD;
  };

  /** A ray of the picture to a pixel of the LiDAR (continuous: pixel (i, j) covers [i, i + 1)). */
  const toDepth = (nx, ny) => {
    const gg = 1 + (L.k1 || 0) * (nx * nx + ny * ny);
    const xu = L.f * nx * gg + L.cx; const yu = L.f * ny * gg + L.cy;
    const [xs, ys] = rot === 90 ? [yu, SH - xu] : rot === 180 ? [SW - xu, SH - yu] : rot === 270 ? [SW - yu, xu] : [xu, yu];
    return [(xs * DW) / SW, (ys * DH) / SH];
  };
  /** The LiDAR's depth (z, metres) under a picture point, as the renderer reads it (between four pixels, by confidence). */
  const lidarAt = (depth, u, v) => {
    if (!depth) return 0;
    const r = rayOf(u, v);
    const [ud, vd] = toDepth(r[0], r[1]);
    const qx = ud - 0.5; const qy = vd - 0.5; const bx = Math.floor(qx); const by = Math.floor(qy);
    let sw = 0; let si = 0;
    for (let j = 0; j < 4; j += 1) {
      const ox = j & 1; const oy = j >> 1;
      const x = clamp(bx + ox, 0, DW - 1); const y = clamp(by + oy, 0, DH - 1);
      const mm = depth.mm[y * DW + x];
      if (!mm) continue;
      const w = (ox ? qx - bx : 1 - (qx - bx)) * (oy ? qy - by : 1 - (qy - by)) * (0.05 + depth.cf[y * DW + x] / 2);
      sw += w; si += (w * 1000) / mm;
    }
    return sw > 0 ? sw / si : 0;
  };

  // eight picture px of a 540 px wide picture, as the lab measured normals with
  const du = 8 / 540; const dv = (8 / 540) * (pin.width / pin.height);
  /** What lies under a picture point on frame k: { P (camera metres), n (toward the camera), name, z, surface } or null (no
   *  depth there). A measured surface the point lies on and faces the way of wins (as the renderer keeps it flat). */
  function spotAt(depth, k, u, v, { planes = true } = {}) {
    const z = lidarAt(depth, u, v);
    if (!(z > 0.1)) return null;
    const r = rayOf(u, v);
    const at = (a, b) => { const zz = lidarAt(depth, u + a, v + b) || z; return scl(rayOf(u + a, v + b), zz); };
    let n = unit(cross(add(at(0, dv), at(0, -dv), -1), add(at(du, 0), at(-du, 0), -1)));
    if (dot(n, r) > 0) n = scl(n, -1);
    let best = null;
    if (planes) {
      for (const q of planesAt(k)) {
        const den = dot(q.n, r);
        if (Math.abs(den) < 1e-4) continue;
        const zp = q.d / den;
        if (!(zp > 0.05)) continue;
        const err = Math.abs(zp - z) / z;
        const pn = den > 0 ? scl(q.n, -1) : q.n;
        if (!(err < PLANE_TOL && dot(n, pn) > 0.65)) continue;
        // where two planes meet both fit: the surface measured there wins over another's plane carried past its edge
        const inside = withinSurface(q.s, toWorld(k, scl(r, zp)));
        if (!best || (inside && !best.inside) || (inside === best.inside && err < best.err)) best = { err, zp, n: pn, name: q.name, inside };
      }
    }
    if (best) return { P: scl(r, best.zp), n: best.n, name: best.name, z: best.zp, surface: true };
    return { P: scl(r, z), n, name: 'Depth point', z, surface: false };
  }
  /** A lamp hung `lift` m over the spot under a picture point: { A, n (world), X, on, z } or null. */
  function hangAt(depth, k, u, v, lift, opts) {
    const s = spotAt(depth, k, u, v, opts);
    if (!s) return null;
    const A = toWorld(k, s.P);
    const n = unit(mtv(cams[fk(k)].R, s.n));
    return { A, n, X: add(A, n, lift), on: s.name, z: s.z };
  }

  // a sun's direction (toward it) in the world: azimuth 0 behind the camera of the first frame, −90 from the left, 90 the right
  const R0 = cams[0].R;
  const BASE = { fwd: unit([R0[6], 0, R0[8]]), right: unit([R0[0], 0, R0[2]]) };
  const sunDir = (l) => {
    const a = (l.az * Math.PI) / 180; const e = (l.el * Math.PI) / 180;
    return unit(add(add(scl(BASE.fwd, -Math.cos(a) * Math.cos(e)), BASE.right, Math.sin(a) * Math.cos(e)), UP, Math.sin(e)));
  };
  const isPoint = (l) => l.type !== 'sun' && l.place === 'point';
  const lineLen = (l) => Math.hypot(...add(l.P, l.C, -1));
  /** Where a lamp is (world), or null for a sun. */
  const lightX = (l) => {
    if (l.type === 'sun') return null;
    if (isPoint(l)) return add(l.C, unit(add(l.P, l.C, -1)), l.dist);
    return add(l.A, l.n, l.lift);
  };
  /** How far in front of its depth point a Point lamp is (m). */
  const gapOf = (l) => Math.max(0, lineLen(l) - l.dist);
  /** A Point lamp pinned to the depth point under (u, v) on frame k, `gap` m in front of it: the fields to write, or null. */
  function pinAt(depth, k, u, v, gap, opts) {
    const s = spotAt(depth, k, u, v, opts);
    if (!s) return null;
    const C = centre(k); const P = toWorld(k, s.P);
    const len = Math.hypot(...add(P, C, -1));
    return { place: 'point', P: P.map(r5), C: C.map(r5), pOn: s.name, dist: r5(clamp(len - gap, 0.1, Math.max(0.1, len))) };
  }
  /** A Surface lamp hung over the spot under (u, v): the fields to write, or null. */
  function hangFields(depth, k, u, v, lift, opts) {
    const h = hangAt(depth, k, u, v, lift, opts);
    return h ? { place: 'surface', A: h.A.map(r5), n: h.n.map(r5), on: h.on } : null;
  }
  /** The fields that turn a lamp to `place` where it is now on frame k (Point: pinned to the depth point behind its handle,
   *  aimed where it shone; Surface: hung over the spot it was aimed at, else the one behind its handle), or null. */
  function placeFields(l, place, depth, k, opts) {
    if (l.type === 'sun') return null;
    if (place === 'point' && !isPoint(l)) {
      const X = lightX(l);
      const p = project(k, X);
      const x = toCam(k, X); const d = Math.hypot(x[0], x[1], x[2]);
      const s = p && spotAt(depth, k, p[0], p[1], opts);
      const C = centre(k);
      const P = s ? toWorld(k, s.P) : X;
      const len = Math.hypot(...add(P, C, -1));
      return { place: 'point', T: l.A.map(r5), aimOn: l.on, C: C.map(r5), P: P.map(r5), pOn: s ? s.name : 'Depth point', dist: r5(clamp(d, 0.1, Math.max(0.1, len))) };
    }
    if (place === 'surface' && isPoint(l)) {
      for (const X of [l.T, lightX(l)]) {
        const p = X && project(k, X);
        const f = p && hangFields(depth, k, p[0], p[1], l.lift, opts);
        if (f) return f;
      }
    }
    return null;
  }

  // a light's flicker: a steady sum of sines, the same on every play and in the export
  const seedOf = (lid) => { let h = 0; for (const ch of String(lid)) h = (h * 31 + ch.charCodeAt(0)) % 997; return (h % 13) * 1.7; };
  const flick = (l, t) => {
    if (!l.flicker) return 1;
    const s = seedOf(l.lid);
    const n = 0.5 + 0.22 * Math.sin(t * 17.1 + s) + 0.16 * Math.sin(t * 31.7 + 2 * s) + 0.12 * Math.sin(t * 5.3 + 3 * s);
    return 1 - l.flicker * clamp(n, 0, 1);
  };
  /** A light as the renderer takes it on frame k at source second t. */
  const lightGL = (l, k, t = 0) => {
    const c = cams[fk(k)];
    const sun = l.type === 'sun';
    const X = lightX(l);
    return {
      v: sun ? unit(mv(c.R, sunDir(l))) : toCam(k, X),
      sun,
      aim: sun ? null : isPoint(l) ? unit(add(toCam(k, l.T), toCam(k, X), -1)) : unit(mv(c.R, scl(l.n, -1))),
      beam: sun ? 180 : l.beam,
      color: scl(lightLin(l), l.intensity * flick(l, t)),
      reach: l.reach, shadows: l.shadows, soft: l.soft, wrap: l.wrap, gloss: l.gloss,
    };
  };
  /** The renderer's state for an entry's { params, lights } on frame k at source second t; `split` (0–1 or null) is the
   *  preview's before / after. */
  const renderState = ({ params, lights }, k, t = 0, split = null) => ({
    snap: params.rlSnap,
    planeTol: params.rlPlanes ? PLANE_TOL : 0,
    planes: planesAt(k).map((q) => {
      const s = q.s; const R = cams[fk(k)].R;
      return [s.c, s.u, s.v, s.box].every(Array.isArray)
        ? { n: q.n, d: q.d, c: toCam(k, s.c), u: mv(R, s.u), v: mv(R, s.v), box: s.box }
        : { n: q.n, d: q.d };
    }),
    lights: (lights || []).slice(0, RL_MAX_LIGHTS).map((l) => lightGL(l, k, t)),
    room: roomLin(params, o.phoneKelvin || PHONE_KELVIN_DEFAULT),
    ao: params.rlAO,
    split,
    view: params.rlView || 0,
  });

  /** A look's params and lights, put on frame k (`makeLid()` → a new light id). Lamps with no depth under their spot stand
   *  0.8 m in front of the camera instead. */
  function lookLights(id, depth, k, makeLid, opts) {
    const Lk = RL_LOOKS[id];
    if (!Lk) return null;
    const lights = Lk.lights.map((spec) => {
      const { at, ...rest } = spec;
      const l = { ...RL_NEW_LIGHT, ...rest, lid: makeLid(), type: spec.type === 'sun' ? 'sun' : 'lamp' };
      if (l.type === 'sun') return l;
      const f = hangFields(depth, k, at[0], at[1], l.lift, opts);
      if (f) return { ...l, ...f };
      const A = toWorld(k, [0, 0, 0.8]);
      return { ...l, place: 'surface', A: A.map(r5), n: UP, on: 'Depth point' };
    });
    return { params: { rlLook: id, rlRoomLevel: Lk.room.level, rlRoomKelvin: Lk.room.kelvin, rlAO: Lk.ao }, lights };
  }

  return {
    frames: NF, pin, toCam, toWorld, centre, project, rayOf, planesAt, toDepth, lidarAt, spotAt, hangAt, hangFields, pinAt,
    placeFields, sunDir, isPoint, lightX, lineLen, gapOf, lightGL, renderState, lookLights, phoneKelvin: o.phoneKelvin || PHONE_KELVIN_DEFAULT,
  };
}

/** Where a sun's handle sits on the preview (0–1 of the picture): toward the sun from the middle. */
export function sunHandle(room, l, k) {
  const d = add(room.toCam(k, room.sunDir(l)), room.toCam(k, [0, 0, 0]), -1);
  const m = Math.hypot(d[0], d[1]) || 1;
  return [0.5 + (d[0] / m) * 0.36, 0.5 + (d[1] / m) * 0.3];
}
