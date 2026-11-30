// (particles3d) The Particle Solver in a 3D Scene. Add Layer > Particle Solver puts a particle system INTO the project's Scene
// (`rig.scene.sims`, the engine's own GPU sims: frontend/src/sim, recipe `particles`), where it is lit by the Scene's lights, casts and
// takes shadows, is traced in Final and hits the floor and the Scene's objects. This file is what the editor knows of it: the choices
// the panel offers, the starting points, and the edits of a Scene's `sims`. No React, no three, and nothing of the sim bundle (a project
// without a Scene sim loads none of it): worldParticles.test.mjs holds these lists against the recipe's own.

export const PARTICLES_RECIPE = 'particles';
export const isSceneParticles = (sim) => !!sim && typeof sim === 'object' && sim.recipe === PARTICLES_RECIPE;

export const PARTICLE_SHAPE_OPTIONS = [
  { value: 'point', label: 'Point' }, { value: 'sphere', label: 'Ball' }, { value: 'box', label: 'Box' }, { value: 'ring', label: 'Ring' }, { value: 'object', label: 'Object' },
];
export const PARTICLE_LOOK_OPTIONS = [
  { value: 'glow', label: 'Glow' }, { value: 'sparks', label: 'Sparks' }, { value: 'soft', label: 'Soft' }, { value: 'solid', label: 'Solid' },
];
// (owner, 2026-11-30: the Particle Solver is for particles; smoke and fluid are the Scene's real simulations) the recipe still takes the
// `smoke` texture, so a Scene that has it opens as it was (PARTICLE_TEXTURE_KEPT is shown only for such a system); it is not offered
export const PARTICLE_TEXTURE_OPTIONS = [
  { value: 'none', label: 'Soft spot' }, { value: 'dust', label: 'Dust' }, { value: 'snow', label: 'Snow' },
  { value: 'leaf', label: 'Leaf' }, { value: 'drop', label: 'Drop' }, { value: 'spark', label: 'Spark' },
];
export const PARTICLE_TEXTURE_KEPT = [{ value: 'smoke', label: 'Smoke' }];
export const PARTICLE_RESPONSE_OPTIONS = [
  { value: 'bounce', label: 'Bounce' }, { value: 'slide', label: 'Slide' }, { value: 'stick', label: 'Stick' }, { value: 'kill', label: 'Vanish' },
];

/** The recipe's own defaults (frontend/src/sim/recipes.js RECIPES.particles.params): what a field shows for a param the Scene does not hold. */
export const PARTICLE_DEFAULTS = Object.freeze({
  shape: 'sphere', at: [0, 0.5, 0], radius: 0.05, area: [0.4, 0.05, 0.4], object: null, outward: false, direction: [0, 1, 0], spread: 30,
  rate: 600, burst: 0, life: [1.2, 2.2], speed: [0.8, 1.6],
  gravity: 1, drag: 0.5, wind: [0, 0, 0], turbulence: 0.8, turbulenceSize: 0.7,
  floor: true, ground: 0, collide: [], response: 'bounce', bounce: 0.35, friction: 0.4,
  look: 'glow', texture: 'none', size: [0.006, 0.012], color: ['#ffd27a', '#ff9a3c', '#ff6a1f'], strength: 3, density: 1, grow: 1, shadows: false, stretch: 1.5,
  selfCollide: false, with: null, carry: 3, push: 1,
  trail: 0, trailWidth: 0.6, trailPoints: 8,
  duration: 6, preroll: 0, seed: 1,
});

/** A param of a Scene's particle system as the panel shows it: the Scene's own, or the recipe's default. */
// (a param an agent keyed, or one this module baked from the layer's tracks, reads as its first key: the panel shows numbers)
const isKeyedValue = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.keys);
const restOf = (v, fallback) => (isKeyedValue(v) ? (v.keys[0]?.v ?? fallback) : v);
export const particleValue = (sim, key) => (sim?.[key] !== undefined && sim[key] !== null ? restOf(sim[key], PARTICLE_DEFAULTS[key]) : PARTICLE_DEFAULTS[key]);

const round = (v, digits = 4) => { const k = 10 ** digits; return Math.round(v * k) / k; };
const vec = (v, digits) => v.map((x) => round(x, digits));

/** Where the Scene's floor is, in its own metres: the backdrop's floor when it has one (worldNodeOps.addSceneObject stands objects there),
 *  else null: a plain Scene has no floor to land on. */
export function sceneFloorY(rig, frameHeight = 1080) {
  return rig?.cyclorama?.shape && rig.cyclorama.shape !== 'none' ? round((-frameHeight * 0.42 + (rig.cyclorama.y || 0)) * 0.001) : null;
}

// The starting points. Each is a whole set of the recipe's params in the Scene's scale: `u` is the frame's height in the Scene's metres
// (a 1080 px frame is 1.08 m tall, worldNodeOps.addSceneObject), `floor` the floor's height or null. A start is where a system begins,
// never a link: its numbers are written into the Scene and are the user's from then on.
const STARTS = [
  { id: 'sparks', label: 'Sparks', params: (u, floor) => ({
    shape: 'sphere', at: [0, (floor ?? -0.3 * u) + 0.02 * u, 0], radius: 0.01 * u, outward: false, direction: [0, 1, 0], spread: 22,
    rate: 900, burst: 0, life: [0.6, 1.4], speed: [1.4 * u, 2.8 * u],
    gravity: 1, drag: 0.4, wind: [0, 0, 0], turbulence: 0.8, turbulenceSize: 0.4 * u,
    response: 'bounce', bounce: 0.35, friction: 0.5,
    look: 'sparks', texture: 'none', size: [0.0025 * u, 0.005 * u], color: ['#ffd27a', '#ff9a3c', '#ff6a1f'], strength: 8, density: 1, grow: 1, shadows: false, stretch: 2,
    preroll: 0 }) },
  { id: 'embers', label: 'Embers', params: (u, floor) => ({
    shape: 'sphere', at: [0, (floor ?? -0.35 * u) + 0.03 * u, 0], radius: 0.12 * u, outward: false, direction: [0, 1, 0], spread: 35,
    rate: 140, burst: 0, life: [1.5, 3.5], speed: [0.1 * u, 0.4 * u],
    gravity: -0.08, drag: 1.2, wind: [0, 0, 0], turbulence: 1.2, turbulenceSize: 0.35 * u,
    // (an ember that touches the floor is gone: it does not bounce)
    response: 'kill', bounce: 0.2, friction: 0.5,
    look: 'glow', texture: 'none', size: [0.003 * u, 0.006 * u], color: ['#ffe2a8', '#ff9a3c', '#ff5a1f'], strength: 5, density: 1, grow: 1, shadows: false, stretch: 1.5,
    preroll: 1.5 }) },
  { id: 'dust', label: 'Dust', params: (u) => ({
    shape: 'box', at: [0, 0, 0], area: [1.8 * u, 0.9 * u, 1.2 * u], outward: false, direction: [0, 1, 0], spread: 180,
    rate: 300, burst: 0, life: [5, 9], speed: [0, 0.02 * u],
    gravity: 0, drag: 2, wind: [0, 0, 0], turbulence: 0.12, turbulenceSize: 0.5 * u,
    response: 'slide', bounce: 0, friction: 0.5,
    look: 'soft', texture: 'dust', size: [0.003 * u, 0.007 * u], color: ['#efe6d6'], strength: 3, density: 0.4, grow: 1, shadows: false, stretch: 1.5,
    preroll: 5 }) },
  { id: 'snow', label: 'Snow', params: (u) => ({
    shape: 'box', at: [0, 0.62 * u, 0], area: [2.2 * u, 0.04 * u, 1.4 * u], outward: false, direction: [0, -1, 0], spread: 30,
    rate: 500, burst: 0, life: [4, 6], speed: [0, 0.05 * u],
    gravity: 0.25, drag: 6, wind: [0.1 * u, 0, 0], turbulence: 0.35, turbulenceSize: 0.6 * u,
    response: 'kill', bounce: 0, friction: 0.5,
    look: 'soft', texture: 'snow', size: [0.004 * u, 0.012 * u], color: ['#ffffff'], strength: 3, density: 1, grow: 1, shadows: false, stretch: 1.5,
    preroll: 4 }) },
  { id: 'balls', label: 'Balls', params: (u, floor) => ({
    shape: 'sphere', at: [0, (floor ?? -0.3 * u) + 0.75 * u, 0], radius: 0.06 * u, outward: false, direction: [0, -1, 0], spread: 60,
    rate: 40, burst: 0, life: [4, 6], speed: [0.2 * u, 0.7 * u],
    gravity: 1, drag: 0.1, wind: [0, 0, 0], turbulence: 0, turbulenceSize: 0.5 * u,
    response: 'bounce', bounce: 0.55, friction: 0.3,
    look: 'solid', texture: 'none', size: [0.012 * u, 0.03 * u], color: ['#f25c54', '#f7b267', '#43aa8b', '#577590'], strength: 3, density: 1, grow: 1, shadows: true, stretch: 1.5,
    preroll: 0 }) },
];

export const PARTICLE_STARTS = Object.freeze(STARTS.map(({ id, label }) => ({ value: id, label })));
export const DEFAULT_PARTICLE_START = 'sparks';

/** A starting point's params for a Scene whose frame is `frameHeight` px tall and whose floor is at `floor` (null: none). */
export function particleStartParams(startId, frameHeight = 1080, floor = null) {
  const start = STARTS.find((s) => s.id === startId) || STARTS[0];
  const u = frameHeight * 0.001;
  const p = start.params(u, floor);
  const out = {};
  for (const [k, v] of Object.entries(p)) out[k] = Array.isArray(v) ? (typeof v[0] === 'number' ? vec(v) : [...v]) : typeof v === 'number' ? round(v) : v;
  // a Scene with a floor has its particles land on it; one without lets them fall out of the frame
  out.floor = floor !== null;
  out.ground = floor ?? 0;
  return out;
}

const simsOf = (rig) => (Array.isArray(rig?.scene?.sims) ? rig.scene.sims : []);
const idOf = (sim, i) => sim?.id || `sim${i}`;

/** The Scene's particle systems, in order: [{ id, name, sim }]. */
export function listSceneParticles(rig) {
  return simsOf(rig).map((sim, i) => ({ id: idOf(sim, i), name: sim?.name || idOf(sim, i), sim })).filter((e) => isSceneParticles(e.sim));
}

export function findSceneParticles(rig, id) {
  return listSceneParticles(rig).find((e) => e.id === id) || null;
}

/**
 * Adds a particle system to the Scene. `sceneTime` is where the Scene's own clock stands (seconds from its clip's start): the system
 * starts there and runs to the Scene's end (`sceneDuration`), at least a second. Returns { id, rig }.
 */
export function addSceneParticles(rig, { frameHeight = 1080, start = DEFAULT_PARTICLE_START, sceneTime = 0, sceneDuration = 6 } = {}) {
  const scene = rig?.scene && typeof rig.scene === 'object' ? rig.scene : {};
  const sims = simsOf(rig);
  const taken = new Set(sims.map(idOf));
  let n = 1;
  while (taken.has(`particles${n}`)) n += 1;
  const id = `particles${n}`;
  const label = STARTS.find((s) => s.id === start)?.label || STARTS[0].label;
  const names = new Set(sims.map((s) => s?.name).filter(Boolean));
  let name = label, k = 2;
  while (names.has(name)) { name = `${label} ${k}`; k += 1; }
  const at = Math.max(0, round(Number(sceneTime) || 0, 3));
  const duration = Math.max(1, round((Number(sceneDuration) || 6) - at, 3));
  const sim = { recipe: PARTICLES_RECIPE, id, name, start: at, ...particleStartParams(start, frameHeight, sceneFloorY(rig, frameHeight)), duration, seed: n };
  return { id, rig: { ...rig, scene: { ...scene, sims: [...sims, sim] } } };
}

/** One particle system's params changed (a key set to undefined goes back to the recipe's default). */
export function patchSceneParticles(rig, id, patch) {
  const scene = rig?.scene;
  if (!scene) return rig;
  const sims = simsOf(rig);
  const index = sims.findIndex((s, i) => idOf(s, i) === id && isSceneParticles(s));
  if (index < 0) return rig;
  const next = { ...sims[index], ...patch };
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  return { ...rig, scene: { ...scene, sims: sims.map((s, i) => (i === index ? next : s)) } };
}

/** Another starting point for a system that is there: its emitter, motion and look are the start's; when it runs, what it hits, the floor
 *  it lands on and its name stay. */
export function restartSceneParticles(rig, id, start, frameHeight = 1080) {
  const found = findSceneParticles(rig, id);
  if (!found) return rig;
  const fresh = particleStartParams(start, frameHeight, sceneFloorY(rig, frameHeight));
  const { floor, ground, ...look } = fresh;
  // (the floor it lands on is the Scene's, as it was set: only a system that never had one takes the start's)
  const keep = found.sim.floor === undefined ? { floor, ground } : {};
  return patchSceneParticles(rig, id, { ...look, ...keep });
}

/** The Scene objects a particle system can be born on or hit: the built and loaded objects, by id and name. */
export function particleObjectChoices(rig) {
  return (Array.isArray(rig?.scene?.objects) ? rig.scene.objects : []).filter((o) => o && typeof o.id === 'string' && !o.effect)
    .map((o) => ({ value: o.id, label: o.name || o.id }));
}

/** Its colours as the panel lists them: one to four. */
export function particleColors(sim) {
  const c = particleValue(sim, 'color');
  const list = (Array.isArray(c) ? c : [c]).filter((x) => typeof x === 'string' && x).slice(0, 4);
  return list.length ? list : ['#ffffff'];
}


// ── Simulating with the rest of the Scene ────────────────────────────────────

/** The id the engine gives the Scene's own physics bodies (objects with Physics): a particle system can run in their solve. */
export const PHYSICS_SIM = 'physics';

/** What a particle system can simulate with: the Scene's other simulations (never another one that itself joins a sim), and the
 *  Scene's physics when an object has it. `[{ value, label }]`, "On its own" first. */
export function particleSimChoices(rig, id) {
  const sims = simsOf(rig);
  const out = [{ value: '', label: 'On its own' }];
  sims.forEach((s, i) => {
    const sid = idOf(s, i);
    if (!s || typeof s !== 'object' || sid === id || (isSceneParticles(s) && s.with) || s.join) return;
    out.push({ value: sid, label: s.name || sid });
  });
  if ((Array.isArray(rig?.scene?.objects) ? rig.scene.objects : []).some((o) => o && o.rigid)) out.push({ value: PHYSICS_SIM, label: 'Scene physics' });
  // a sim that is gone, still named: shown so it can be seen and cleared
  const mine = sims.find((s, i) => idOf(s, i) === id)?.with;
  if (mine && !out.some((o) => o.value === mine)) out.push({ value: mine, label: `${mine} (missing)` });
  return out;
}

// ── Keyframes ────────────────────────────────────────────────────────────────
// The numbers of a particle system the engine reads every substep can be keyed. In the editor they are tracks of the Scene layer, as a
// light's are (rig3d.js: `sc:p~<system id>:<channel>`), shown and edited by the same Keyframes group. A simulation cannot take a value
// frame by frame (it must know the whole curve to be the same sim however a frame is reached), so the tracks are baked into the
// system's own params as the engine's keys (`{ keys: [{ t, v }] }`, seconds of its clip) wherever the layer becomes the engine's scene.

export const PARTICLE_KF_SCOPE = 'p~';
export const PARTICLE_KF_CHANS = Object.freeze({
  rate: { label: 'Rate', param: 'rate', unit: '/s', min: 0, max: 200000, step: 10 },
  spread: { label: 'Spread', param: 'spread', unit: 'deg', min: 0, max: 180, step: 1 },
  radius: { label: 'Radius', param: 'radius', unit: 'm', min: 0, max: 100, step: 0.005 },
  atX: { label: 'Position X', param: 'at', index: 0, unit: 'm', min: -1000, max: 1000, step: 0.01 },
  atY: { label: 'Position Y', param: 'at', index: 1, unit: 'm', min: -1000, max: 1000, step: 0.01 },
  atZ: { label: 'Position Z', param: 'at', index: 2, unit: 'm', min: -1000, max: 1000, step: 0.01 },
  gravity: { label: 'Gravity', param: 'gravity', unit: '', min: -5, max: 5, step: 0.05 },
  drag: { label: 'Air drag', param: 'drag', unit: '', min: 0, max: 50, step: 0.05 },
  windX: { label: 'Wind X', param: 'wind', index: 0, unit: 'm/s', min: -100, max: 100, step: 0.05 },
  windY: { label: 'Wind Y', param: 'wind', index: 1, unit: 'm/s', min: -100, max: 100, step: 0.05 },
  windZ: { label: 'Wind Z', param: 'wind', index: 2, unit: 'm/s', min: -100, max: 100, step: 0.05 },
  turbulence: { label: 'Turbulence', param: 'turbulence', unit: '', min: 0, max: 50, step: 0.05 },
});
const PARTICLE_ID_RE = /^[A-Za-z0-9_.-]{1,48}$/;
export const particleKfScope = (id) => `${PARTICLE_KF_SCOPE}${id}`;
export const isParticleKfScope = (scope) => typeof scope === 'string' && scope.startsWith(PARTICLE_KF_SCOPE) && PARTICLE_ID_RE.test(scope.slice(PARTICLE_KF_SCOPE.length));
/** The track key of one channel of one system (the Scene layer's `propertyKeyframes` key). */
export const particleKfKey = (id, chan) => `sc:${particleKfScope(id)}:${chan}`;
const PARTICLE_KF_KEY_RE = /^sc:p~([A-Za-z0-9_.-]{1,48}):([A-Za-z]+)$/;
export const isParticleKfKey = (key) => typeof key === 'string' && PARTICLE_KF_KEY_RE.test(key);

/** The ids of the particle systems of a rig that can carry tracks. */
export function keyableParticleIds(rig) {
  return simsOf(rig).map((s, i) => (isSceneParticles(s) ? idOf(s, i) : null)).filter((id) => id && PARTICLE_ID_RE.test(id));
}

/** One channel's value as the system rests (a number), or undefined when there is no such system or channel. */
export function particleChanValue(rig, id, chan) {
  const meta = PARTICLE_KF_CHANS[chan];
  const found = meta && findSceneParticles(rig, id);
  if (!found) return undefined;
  const v = particleValue(found.sim, meta.param);
  const n = meta.index === undefined ? Number(v) : Number(Array.isArray(v) ? v[meta.index] : 0);
  return Number.isFinite(n) ? n : 0;
}

/** The rig with one channel of one system set to a number (its track made static, or its resting value typed). */
export function setParticleChan(rig, id, chan, value) {
  const meta = PARTICLE_KF_CHANS[chan];
  const found = meta && findSceneParticles(rig, id);
  const n = Number(value);
  if (!found || !Number.isFinite(n)) return rig;
  const x = Math.min(meta.max, Math.max(meta.min, n));
  if (meta.index === undefined) return patchSceneParticles(rig, id, { [meta.param]: x });
  const rest = particleValue(found.sim, meta.param);
  const vec = [0, 1, 2].map((k) => (k === meta.index ? x : Number(Array.isArray(rest) ? rest[k] : 0) || 0));
  return patchSceneParticles(rig, id, { [meta.param]: vec });
}

/** Samples kept: a run of samples on one straight line (within `tol` of it) is its two ends. `pts`: [{ t, v: number[] }], by time. */
function thinSamples(pts, tol) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  let from = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    // would dropping i (going straight from the last kept to i + 1) leave every sample between them on the line?
    const a = pts[from], b = pts[i + 1];
    let off = false;
    for (let j = from + 1; j <= i && !off; j += 1) {
      const k = (pts[j].t - a.t) / Math.max(1e-9, b.t - a.t);
      for (let c = 0; c < a.v.length; c += 1) if (Math.abs(a.v[c] + (b.v[c] - a.v[c]) * k - pts[j].v[c]) > tol[c]) { off = true; break; }
    }
    if (off) { out.push(pts[i]); from = i; }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const bakeCache = new WeakMap();

/**
 * The rig with the layer's particle tracks baked into its systems as the engine's keys. `tracks`: the layer's `propertyKeyframes`;
 * `span`: the layer's length in seconds (a track's position is a percent of it); `evaluate(track, pct)`: the editor's own track reader
 * (gsapTransitions.js evaluatePropertyTrack), so the sim follows exactly the curve the Keyframes graph shows, whatever its easing. Each
 * keyed param is sampled at `fps` between its first and last key, and straight runs are thinned. The same rig object comes back when
 * no track applies, and the same baked one for the same rig, tracks and span.
 */
export function bakeParticleTracks(rig, tracks, span, evaluate, { fps = 30 } = {}) {
  if (!rig || !tracks || typeof tracks !== 'object' || typeof evaluate !== 'function' || !(span > 0)) return rig;
  const names = Object.keys(tracks).filter((k) => isParticleKfKey(k) && Array.isArray(tracks[k]) && tracks[k].length);
  if (!names.length) return rig;
  const hit = bakeCache.get(rig);
  if (hit && hit.tracks === tracks && hit.span === span && hit.fps === fps) return hit.out;
  // per system, per param: the channels that have a track
  const want = new Map();
  for (const key of names) {
    const [, id, chan] = PARTICLE_KF_KEY_RE.exec(key);
    const meta = PARTICLE_KF_CHANS[chan];
    if (!meta) continue;
    if (!want.has(id)) want.set(id, new Map());
    const params = want.get(id);
    if (!params.has(meta.param)) params.set(meta.param, []);
    params.get(meta.param).push({ meta, track: tracks[key] });
  }
  let out = rig;
  for (const [id, params] of want) {
    const found = findSceneParticles(out, id);
    if (!found) continue;
    const start = Number(found.sim.start) || 0;
    const patch = {};
    for (const [param, chans] of params) {
      const rest = particleValue(found.sim, param);
      const lanes = Array.isArray(rest) ? rest.map((x) => Number(x) || 0) : [Number(rest) || 0];
      const positions = chans.flatMap((c) => c.track.map((k) => Number(k.position))).filter(Number.isFinite);
      if (!positions.length) continue;
      const p0 = Math.max(0, Math.min(...positions)), p1 = Math.min(100, Math.max(...positions));
      const t0 = (p0 / 100) * span, t1 = (p1 / 100) * span;
      const steps = Math.max(1, Math.ceil((t1 - t0) * fps));
      const pts = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = t1 > t0 ? t0 + ((t1 - t0) * i) / steps : t0;
        const v = lanes.slice();
        for (const c of chans) {
          const x = Number(evaluate(c.track, span > 0 ? (t / span) * 100 : 0));
          if (Number.isFinite(x)) v[c.meta.index ?? 0] = Math.min(c.meta.max, Math.max(c.meta.min, x));
        }
        pts.push({ t, v });
        if (t1 <= t0) break;
      }
      const tol = lanes.map((_, c) => { let lo = Infinity, hi = -Infinity; for (const q of pts) { lo = Math.min(lo, q.v[c]); hi = Math.max(hi, q.v[c]); } return Math.max(1e-6, (hi - lo) * 0.002); });
      // (times on the system's own clip: the Scene's seconds less where the system starts)
      patch[param] = { keys: thinSamples(pts, tol).map((q) => ({ t: round(q.t - start, 5), v: Array.isArray(rest) ? q.v.map((x) => round(x, 6)) : round(q.v[0], 6), ease: 'linear' })) };
    }
    if (Object.keys(patch).length) out = patchSceneParticles(out, id, patch);
  }
  bakeCache.set(rig, { tracks, span, fps, out });
  return out;
}
