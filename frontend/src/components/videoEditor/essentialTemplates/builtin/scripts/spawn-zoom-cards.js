// Spawn Zoom Cards (MotionFast `spawn-zoom-cards`): a gradient seed walks a motion path and blooms into a card at every
// waypoint while the whole field zooms (self-similar: card i at age u sits on the ray from the zoom origin O through its
// waypoint, k^u out), so the cards flow out of the frame and new ones keep emerging.
//
// Built from flat shape and picture layers, every value MotionFast's own (motionTemplates/spawnZoomCards.js), keyed by
// straight pieces where straight and fitted Custom-bezier pieces elsewhere, within a fiftieth of a pixel on screen.
// A card is the layers MotionFast paints for it, in its order:
//   glow      the halo while the gradient is on: a rounded rect of the mid colour with a canvas shadow of the same colour.
//             Its blur grows with the zoom and shrinks as the glow fades, so the layer is SCALED by that factor and its
//             shape size keyed back (the shadow, in layer px, scales with it: MotionFast's blur on screen, exactly)
//   shadow    the white plate with its drop shadow (the zoom scales both, as MotionFast's 46 / 18 px × g)
//   cover     a plain white plate over it while the card resolves, so the shadow fades in with the morph (MotionFast's
//             shadow alpha × em) while the plate stays opaque
//   picture   the photo (cover-cropped into the rounded rect; while the seed morphs, a mask whose size, corners and the
//             picture's cover scale follow the rect) or the example plate colour
//   gradient  the gradient plate (the seed's colours, corner to corner) wiped away along its diagonal as the card
//             resolves: a keyed CSS gradient whose stops' alpha move (straight between MotionFast's own kinks)
// The travelling seed and its trail ghosts are shape layers of their own. With a travel time of one step or less only one
// seed travels at a time, so one set of seed layers carries every hop (at the bottom of the stack when new cards go
// behind, at the top when they come in front: MotionFast's own order); longer travel times give each card its own.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source.
const MAX_LAYERS = 400;                   // a template's layers (scriptGuest.js SCRIPT_LIMITS.layers)
const PALETTE = ['#1d9bf1', '#f9492d', '#33efab', '#ffffff', '#7c5cff', '#ffb020'];
const TRAIL_N = 6;                        // MotionFast's ghost echoes a hop
const DEG = Math.PI / 180;

const EASE_OPTIONS = [
  ['linear', 'Linear'], ['inSine', 'Ease In sine'], ['inQuad', 'Ease In quad'], ['inCubic', 'Ease In cubic'], ['inQuart', 'Ease In quart'],
  ['inOutSine', 'Ease In-Out sine'], ['inOutQuad', 'Ease In-Out quad'], ['inOutCubic', 'Ease In-Out cubic'], ['outQuad', 'Ease Out quad'],
  ['outCubic', 'Ease Out cubic'], ['outExpo', 'Ease Out expo'], ['outBack', 'Ease Out back'], ['outBounce', 'Ease Out bounce'],
  ['outElastic', 'Ease Out elastic'],
].map(([value, label]) => ({ value, label }));
const range = (key, label, def, min, max, step, suffix) => ({ key, type: 'range', label, default: def, min, max, step, ...(suffix ? { suffix } : {}) });

const fields = [
  { type: 'group', key: 'gMedia', label: 'Media' },
  { key: 'media', type: 'media', label: 'Images / videos', slots: { from: 'media', max: 64 }, accept: 'media', ifFewer: 'reuse' },
  { type: 'group', key: 'gPath', label: 'Path' },
  { key: 'path', type: 'select', label: 'Motion path', default: 'line', options: [
    { value: 'line', label: 'Line' }, { value: 'wave', label: 'Wave' }, { value: 'zigzag', label: 'Zigzag' }, { value: 'arc', label: 'Arc' },
    { value: 'orbit', label: 'Orbit' }, { value: 'spiral', label: 'Spiral' }, { value: 'scatter', label: 'Scatter' },
  ] },
  range('pathSpacing', 'Point spacing', 275, 40, 900, 5),
  range('pathLength', 'Path length', 820, 60, 2400, 10),
  range('pathAmp', 'Path amount', 260, 0, 900, 5),
  range('pathAngle', 'Path angle', -40, -180, 180, 1, '°'),
  range('pathCycles', 'Cycles', 1.5, 0.25, 6, 0.25),
  range('pathBow', 'Hop bow', 0.22, -0.7, 0.7, 0.01),
  range('scatter', 'Random offset', 0, 0, 1.2, 0.01),
  { key: 'travelEase', type: 'select', label: 'Travel ease', default: 'inOutSine', options: EASE_OPTIONS },
  { type: 'group', key: 'gSpawn', label: 'Spawn' },
  range('seedStartX', 'Seed start X', 0.5, -0.5, 1.5, 0.005),
  range('seedStartY', 'Seed start Y', 0.5, -0.5, 1.5, 0.005),
  range('lead', 'Travel time', 0.88, 0, 3, 0.01),
  range('seedHold', 'Arrive hold', 0.16, 0, 0.6, 0.01),
  range('seedSize', 'Seed size', 0.62, 0.15, 1.1, 0.01),
  range('seedRot', 'Seed rotation', 45, -180, 180, 1, '°'),
  range('seedRotChaos', 'Rotation chaos', 0, 0, 180, 1, '°'),
  range('trail', 'Trail', 0.5, 0, 1, 0.02),
  range('glow', 'Glow', 0.7, 0, 1.5, 0.02),
  range('morph', 'Morph steps', 0.95, 0.2, 2.5, 0.05),
  range('wipeSoft', 'Wipe soften', 0.42, 0.05, 1.2, 0.01),
  { type: 'group', key: 'gFlow', label: 'Flow' },
  range('cards', 'Cards', 16, 3, 40, 1),
  range('step', 'Seconds / card', 0.4, 0.1, 1.2, 0.01, 's'),
  range('growth', 'Zoom / card', 1.22, 1.05, 2.2, 0.01),
  range('flowAngle', 'Flow angle', 38, -180, 180, 1, '°'),
  range('spread', 'Flow spread', 640, 40, 1800, 10),
  range('anchorX', 'Anchor X', 0.42, 0, 1, 0.005),
  range('anchorY', 'Anchor Y', 0.45, 0, 1, 0.005),
  { key: 'order', type: 'select', label: 'Stacking', default: 'behind', options: [{ value: 'behind', label: 'New card behind' }, { value: 'front', label: 'New card in front' }] },
  { type: 'group', key: 'gExit', label: 'Exit' },
  range('outro', 'Outro', 0.9, 0, 2.5, 0.05, 's'),
  range('exitScale', 'Exit zoom', 3.4, 1.6, 20, 0.1),
  range('exitFade', 'Exit fade', 0.18, 0, 1, 0.01),
  { type: 'group', key: 'gCards', label: 'Cards' },
  range('cardW', 'Card width', 430, 140, 900, 5),
  range('cardAspect', 'Card aspect', 1.62, 0.7, 2.4, 0.01),
  range('cardRadius', 'Card radius', 18, 0, 80, 1),
  range('rotJitter', 'Card tilt', 11, 0, 40, 0.5, '°'),
  range('shadow', 'Shadow', 0.35, 0, 1, 0.02),
  { type: 'group', key: 'gColor', label: 'Gradient' },
  { key: 'gradFrom', type: 'color', label: 'Gradient from', default: '#1140e8' },
  { key: 'gradMid', type: 'color', label: 'Gradient mid', default: '#3d92ff' },
  { key: 'gradTo', type: 'color', label: 'Gradient to', default: '#d7ecff' },
];

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };

// MotionFast's helpers (motionTemplates/mtl.js), verbatim
const noise = (x) => { const y = Math.sin(x) * 10000; return y - Math.floor(y); };
const easeOutCubic = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const easeInOutCubic = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOutQuad = (t) => { t = clamp01(t); return 1 - (1 - t) * (1 - t); };
const expoOut = (t) => { t = clamp01(t); return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); };
const backOut = (t, c1 = 1.70158) => { t = clamp01(t); const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const elasticOut = (t) => { t = clamp01(t); if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1; };
const bounceOut = (t) => {
  t = clamp01(t);
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
};
const TRAVEL_EASES = {
  linear: (t) => clamp01(t),
  inSine: (t) => { t = clamp01(t); return 1 - Math.cos((t * Math.PI) / 2); },
  inQuad: (t) => { t = clamp01(t); return t * t; },
  inCubic: (t) => { t = clamp01(t); return t * t * t; },
  inQuart: (t) => { t = clamp01(t); return t * t * t * t; },
  inOutSine: (t) => { t = clamp01(t); return -(Math.cos(Math.PI * t) - 1) / 2; },
  inOutQuad: (t) => { t = clamp01(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
  inOutCubic: easeInOutCubic,
  outQuad: easeOutQuad,
  outCubic: easeOutCubic,
  outExpo: expoOut,
  outBack: (t) => backOut(t),
  outBounce: bounceOut,
  outElastic: elasticOut,
};
// where a travel easing bends (its pieces): a fit never straddles these
const EASE_KINKS = { outBounce: [1 / 2.75, 2 / 2.75, 2.5 / 2.75], inOutQuad: [0.5], inOutCubic: [0.5] };
function hexToRgb(h) {
  const s = String(h || '').replace('#', '');
  const v = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s.slice(0, 6), 16);
  return Number.isFinite(v) ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : [17, 64, 232];
}
const mixRgb = (a, b, t) => [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))];

// A rounded rect's outline as a Layer Mask path (eight points, unit box), as Dive's / Tumble's
function roundRect8(rx, ry) {
  const K = 0.5522847498307936, kx = K * rx, ky = K * ry;
  const P = (x, y, hi, ho) => ({ x: r4(x), y: r4(y), hIn: { x: r4(hi[0]), y: r4(hi[1]) }, hOut: { x: r4(ho[0]), y: r4(ho[1]) }, manual: true });
  return [
    P(-0.5 + rx, -0.5, [-kx, 0], [0, 0]), P(0.5 - rx, -0.5, [0, 0], [kx, 0]),
    P(0.5, -0.5 + ry, [0, -ky], [0, 0]), P(0.5, 0.5 - ry, [0, 0], [0, ky]),
    P(0.5 - rx, 0.5, [kx, 0], [0, 0]), P(-0.5 + rx, 0.5, [0, 0], [-kx, 0]),
    P(-0.5, 0.5 - ry, [0, ky], [0, 0]), P(-0.5, -0.5 + ry, [0, 0], [0, -ky]),
  ];
}

// A track through f(t) over [a, b] (seconds): straight pieces where f is straight, else Custom beziers with x handles at
// 1/3, 2/3 (a cubic in time through f and its slopes at both ends), halved until the curve the editor draws is within
// `tol` of f, then joined again where one piece still is (Dive's). `knots` are times f bends at (never straddled);
// `slack(t)` scales the tolerance (Infinity where nothing shows).
const TESTS = 12;
function fitPieces(f, a, b, knots, tol, out, slack = null) {
  const bez = (u, y1, y2) => 3 * u * (1 - u) * (1 - u) * y1 + 3 * u * u * (1 - u) * y2 + u * u * u;
  const keyFor = (x0, x1) => {
    const L = x1 - x0, fa = f(x0), fb = f(x1), dv = fb - fa;
    const within = (g) => {
      for (let k = 1; k < TESTS; k += 1) {
        const t = x0 + (k / TESTS) * L;
        if (!(Math.abs(g(k / TESTS) - f(t)) <= tol * (slack ? slack(t) : 1))) return false;
      }
      return true;
    };
    if (within((u) => fa + dv * u)) return { t: x0, v: fa, easing: 'Linear' };
    if (Math.abs(dv) > 1e-12 && L > 0) {
      const h = L * 1e-4;
      const da = (-3 * fa + 4 * f(x0 + h) - f(x0 + 2 * h)) / (2 * h), db = (3 * fb - 4 * f(x1 - h) + f(x1 - 2 * h)) / (2 * h);
      const y1 = r4((da * L) / 3 / dv), y2 = r4(1 - (db * L) / 3 / dv);
      if (y1 >= -3 && y1 <= 4 && y2 >= -3 && y2 <= 4 && within((u) => fa + dv * bez(u, y1, y2))) return { t: x0, v: fa, easing: 'Custom', bezier: [0.3333, y1, 0.6667, y2] };
    }
    return null;
  };
  const ks = [...new Set([a, b, ...knots.filter((k) => k > a + 1e-9 && k < b - 1e-9)])].sort((x, y) => x - y);
  const JUMP = 2e-5;
  for (let k = 0; k + 1 < ks.length; k += 1) {
    const cuts = [];
    const jumps = new Set();
    const split = (x0, x1, depth) => {
      if (keyFor(x0, x1)) { cuts.push(x0); return; }
      if (x1 - x0 < JUMP || depth >= 40) { jumps.add(cuts.length); cuts.push(x0); return; }
      split(x0, (x0 + x1) / 2, depth + 1);
      split((x0 + x1) / 2, x1, depth + 1);
    };
    split(ks[k], ks[k + 1], 0);
    cuts.push(ks[k + 1]);
    for (let i = 0; i + 1 < cuts.length;) {
      if (jumps.has(i)) { out.push({ t: cuts[i], v: f(cuts[i]), easing: 'Hold' }); i += 1; continue; }
      let j = i + 1;
      while (j + 1 < cuts.length && !jumps.has(j) && keyFor(cuts[i], cuts[j + 1])) j += 1;
      out.push(keyFor(cuts[i], cuts[j]) || { t: cuts[i], v: f(cuts[i]), easing: 'Linear' });
      i = j;
    }
  }
}

export default {
  id: 'spawn-zoom-cards',
  name: 'Spawn Zoom Cards',
  category: 'Carousels',
  v: 1,
  fields,
  build({ settings: p, media, frame }) {
    const { W, H } = frame;
    const warnings = [];
    const M = media.length;

    // ── MotionFast's draw(), its static part ──
    const S = Math.min(W, H) / 1080;
    const k = Math.max(1.02, num(p.growth, 1.22)), lnk = Math.log(k);
    const step = Math.max(0.02, num(p.step, 0.4));
    const N = Math.max(1, Math.round(num(p.cards, 16)));
    const D = r6(Math.max(0.6, num(p.cards, 16) * num(p.step, 0.4) + num(p.outro, 0.9)));   // (16 · 0.4 + 0.9 is 7.300000000000001)
    const cw = num(p.cardW, 430) * S, ch = cw / Math.max(0.2, num(p.cardAspect, 1.62));
    const seedSide = num(p.seedSize, 0.62) * ch;
    const A = { x: num(p.anchorX, 0.42) * W, y: num(p.anchorY, 0.45) * H };
    const seedStart = { x: num(p.seedStartX, 0.5) * W, y: num(p.seedStartY, 0.5) * H };
    const ang = (num(p.flowAngle, 38) * Math.PI) / 180;
    const spread = Math.max(20, num(p.spread, 640) * S);
    const O = { x: A.x - Math.cos(ang) * spread, y: A.y - Math.sin(ang) * spread };
    // the motion path: waypoints by arc length
    const PL = Math.max(1, num(p.pathLength, 820) * S), PA = num(p.pathAmp, 260) * S, SP = Math.max(1, num(p.pathSpacing, 275) * S);
    const pang = (num(p.pathAngle, -40) * Math.PI) / 180;
    const axX = Math.cos(pang), axY = Math.sin(pang), crX = -axY, crY = axX;
    const cyc = Math.max(0.01, num(p.pathCycles, 1.5));
    const closed = p.path === 'orbit';
    const tri = (x) => { const m = ((x % 1) + 1) % 1; return m < 0.5 ? m * 4 - 1 : 3 - m * 4; };
    const curveAt = (t) => {
      if (p.path === 'orbit') { const a = t * Math.PI * 2; return { x: Math.cos(a) * PA, y: Math.sin(a) * PA }; }
      if (p.path === 'spiral') { const a = t * cyc * Math.PI * 2, r = PA * t; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }
      const along = (t - 0.5) * PL;
      let across = 0;
      if (p.path === 'wave') across = Math.sin(t * cyc * Math.PI * 2) * PA;
      else if (p.path === 'zigzag') across = tri(t * cyc) * PA;
      else if (p.path === 'arc') across = Math.sin(t * Math.PI) * PA;
      return { x: axX * along + crX * across, y: axY * along + crY * across };
    };
    const LUT_N = 240;
    const lut = new Float64Array(LUT_N + 1);
    { let prev = curveAt(0); for (let j = 1; j <= LUT_N; j += 1) { const cur = curveAt(j / LUT_N); lut[j] = lut[j - 1] + Math.hypot(cur.x - prev.x, cur.y - prev.y); prev = cur; } }
    const total = lut[LUT_N] || 1;
    const passes = Math.max(1, Math.round(total / SP));
    const eff = total / passes;
    const tAtDist = (d) => {
      if (d <= 0) return 0;
      if (d >= total) return 1;
      let lo = 0, hi = LUT_N;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lut[mid] <= d) lo = mid; else hi = mid; }
      const seg = lut[hi] - lut[lo];
      return (lo + (seg > 0 ? (d - lut[lo]) / seg : 0)) / LUT_N;
    };
    const scatterAmt = num(p.scatter, 0);
    const anchorOf = (i) => {
      let ox = 0, oy = 0;
      if (p.path === 'scatter') {
        ox = (noise(i * 1.87 + 0.41) * 2 - 1) * PA;
        oy = (noise(i * 2.53 + 1.27) * 2 - 1) * PA * 0.8;
      } else {
        const walked = i * eff;
        let d;
        if (closed) d = ((walked % total) + total) % total;
        else { const m = ((walked % (2 * total)) + 2 * total) % (2 * total); d = m <= total ? m : 2 * total - m; }
        const q = curveAt(tAtDist(d));
        ox = q.x; oy = q.y;
      }
      return { x: A.x + ox + (noise(i * 1.73 + 0.31) * 2 - 1) * scatterAmt * cw, y: A.y + oy + (noise(i * 2.37 + 1.19) * 2 - 1) * scatterAmt * ch };
    };
    const anchors = Array.from({ length: N }, (_, i) => anchorOf(i));
    const tiltOf = (i) => ((noise(i * 3.11 + 2.71) * 2 - 1) * num(p.rotJitter, 11) * Math.PI) / 180;
    const c0 = hexToRgb(p.gradFrom), c1 = hexToRgb(p.gradMid), c2 = hexToRgb(p.gradTo);
    const lead = Math.max(0, num(p.lead, 0.88));
    const uMax = Math.log(Math.max(1.2, num(p.exitScale, 3.4))) / lnk;
    const trailAmt = num(p.trail, 0.5), glowAmt = num(p.glow, 0.7), shadowAmt = num(p.shadow, 0.35);
    const morph = Math.max(0.05, num(p.morph, 0.95));
    const seedHold = clamp01(num(p.seedHold, 0.16));
    const holdDiv = Math.max(0.05, 1 - seedHold);
    const travelEase = TRAVEL_EASES[p.travelEase] || TRAVEL_EASES.inOutSine;
    const fadeBand = clamp01(num(p.exitFade, 0.18));
    const uFade = uMax * (1 - fadeBand);
    const front = p.order === 'front';
    const bow0 = num(p.pathBow, 0.22);
    const R0 = num(p.cardRadius, 18) * S;
    const soft = Math.max(0.02, num(p.wipeSoft, 0.42));
    const rotOf = (i) => {
      const chaos = (noise(i * 7.31 + 4.17) * 2 - 1) * num(p.seedRotChaos, 0);
      return { tilt: tiltOf(i), seed: ((num(p.seedRot, 45) + chaos) * Math.PI) / 180 };
    };
    const rots = Array.from({ length: N }, (_, i) => rotOf(i));

    // MotionFast's card i at time t (its loop body): null where it is not drawn at all
    const hopOf = (i) => {
      const to = anchors[i], from = i > 0 ? anchors[i - 1] : seedStart;
      const dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy) || 1;
      const bow = bow0 * L * (i % 2 ? 1 : -1);
      return { from, to, bx: (from.x + to.x) / 2 + (-dy / L) * bow, by: (from.y + to.y) / 2 + (dx / L) * bow };
    };
    const hops = Array.from({ length: N }, (_, i) => hopOf(i));
    const quad = (h, e) => { const om = 1 - e; return { x: om * om * h.from.x + 2 * om * e * h.bx + e * e * h.to.x, y: om * om * h.from.y + 2 * om * e * h.by + e * e * h.to.y }; };
    // the same moments are asked for by every track of a layer: remembered per card (read only: copied before a change)
    const memo = Array.from({ length: N }, () => new Map());
    const cardAt = (i, t) => {
      const m = memo[i];
      if (m.has(t)) return m.get(t);
      if (m.size > 4000) m.clear();
      const c = cardAt0(i, t);
      m.set(t, c);
      return c;
    };
    const cardAt0 = (i, t) => {
      const u = t / step - i;
      if (u < -lead || u > uMax) return null;
      const g = Math.pow(k, u), a = anchors[i];
      let x = O.x + (a.x - O.x) * g, y = O.y + (a.y - O.y) * g, birth = 1, e = 1;
      const hopping = u < 0;
      if (hopping) {
        const tt = lead > 0 ? clamp01((u + lead) / lead) : 1;
        e = travelEase(clamp01(tt / holdDiv));
        ({ x, y } = quad(hops[i], e));
        birth = easeOutCubic(clamp01(tt / 0.45));
      }
      const mp = u <= 0 ? 0 : clamp01(u / morph);
      const em = easeOutCubic(mp);
      let alpha = birth;
      if (fadeBand > 0.001 && u > uFade) alpha *= 1 - clamp01((u - uFade) / (uMax - uFade));
      const side = seedSide * (hopping ? 1 : g);
      const w = lerp(side, cw * g, em), h = lerp(side, ch * g, em);
      const reach = Math.hypot(w, h) / 2;
      const shown = alpha > 0.004 && !(x + reach < 0 || x - reach > W || y + reach < 0 || y - reach > H);
      const rot = rots[i].tilt + rots[i].seed * (1 - em);
      const rad = lerp(side * 0.2, R0 * g, em);
      return { u, g, x, y, w, h, rad, rot, alpha, mp, em, e, hopping, side, shown };
    };
    const tOf = (i, u) => (i + u) * step;
    // card i in its card phase (u ≥ 0) / its hop (u < 0), the time held inside the phase: outside it the card's values
    // stay at the phase's end and it does not show (a layer's first and last keys then carry real places)
    const inCard = (i, t) => {
      const a = tOf(i, 0), b = tOf(i, uMax), tc = clamp(t, a, b);
      const c = cardAt(i, tc);
      return c && (tc !== t || c.hopping) ? { ...c, shown: false, hopping: false } : c;
    };
    const inHop = (i, t) => {
      const a = tOf(i, -lead), b = tOf(i, 0) - 1e-9, tc = clamp(t, a, b);
      const c = cardAt(i, tc);
      if (!c) return null;
      return c.hopping && tc === t ? c : { ...c, hopping: true, shown: false };
    };

    // ── the layers' values ──
    // geometry of a part: { x, y, rot (rad), s (layer scale), sw, sh, sr (shape px), o, show }
    const halo0 = Math.min(1, 0.9 * glowAmt) * Math.min(1, 0.55 * glowAmt);
    // the glow left (r) below which its layer stops shrinking: there the halo is under 1.5 % alpha (0.495·glow²·r²), and
    // its blur, MotionFast's × r, stays at its value there
    const rGlow = Math.min(0.25, 0.17 / Math.max(0.01, glowAmt));
    const glowOn = glowAmt > 0.01, shadowOn = shadowAmt > 0.01, trailOn = trailAmt > 0.02;
    // a glow layer paints its fill twice (the shadow pass and the crisp copy) and casts its shadow from that fill:
    // fill f' with 1 − (1 − f')² = MotionFast's fill alpha, the shadow colour × f / f' (its shadow alpha × its fill's)
    const gF = Math.min(1, 0.9 * glowAmt), gSh = Math.min(1, 0.55 * glowAmt);
    const gF2 = 1 - Math.sqrt(1 - gF), gSh2 = gF2 > 0 ? Math.min(1, (gSh * gF) / gF2) : gSh;
    const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${n(r4(a))})`;
    const shape = (fill, extra = {}) => ({ type: 'shape', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeFillColor: fill, ...extra });
    const stopsAt = (mp) => {
      const wipe = lerp(-soft, 1, mp);
      return Array.from({ length: 11 }, (_, s) => {
        const q = s / 10, col = q < 0.5 ? mixRgb(c0, c1, q / 0.5) : mixRgb(c1, c2, (q - 0.5) / 0.5);
        return [col, clamp01((q - wipe) / soft)];
      });
    };
    // MotionFast's createLinearGradient(−w/2, −h/2, w/2, h/2) is the CSS angle whose direction is (w, h)
    const gradAngle = (w, h) => Math.atan2(w, -h) / DEG;
    const gradCss = (angle, mp) => `linear-gradient(${n(r4(angle))}deg, ${stopsAt(mp).map(([c, a], s) => `${rgba(c, a)} ${s * 10}%`).join(', ')})`;

    // glow: a halo of blur 70·S·g·glowVis; the layer is scaled by g·r (r the glow left), its shape keyed back
    const glowPart = (c) => {
      const r = 1 - clamp01(c.mp / 0.9), gv = glowAmt * r;
      const s = Math.max(0.1, c.g * Math.max(r, rGlow));
      const halo = Math.min(1, 0.9 * gv) * Math.min(1, 0.55 * gv);
      const show = c.shown && gv > 0.01;
      return { x: c.x, y: c.y, rot: c.rot, s, sw: c.w / s, sh: c.h / s, sr: c.rad / s, o: show ? (c.alpha * halo) / halo0 : 0, show };
    };
    const plainPart = (c, o, show) => {
      const s = c.hopping ? 1 : c.g;
      return { x: c.x, y: c.y, rot: c.rot, s, sw: c.w / s, sh: c.h / s, sr: c.rad / s, o: show ? o : 0, show };
    };
    const imgAOf = (c) => clamp01((c.mp - 0.1) / 0.5);
    const PARTS = {
      glow: glowPart,
      gradient: (c) => plainPart(c, c.alpha, c.shown && c.mp < 0.999),
      shadow: (c) => plainPart(c, c.alpha * (c.em < 1 ? c.em : 1), c.shown && shadowOn && c.em > 0.02),
      // the plain plate over the shadow plate while the card resolves: the two cover the card with MotionFast's α
      cover: (c) => plainPart(c, (c.alpha * (1 - c.em)) / Math.max(1e-9, 1 - c.alpha * c.em), c.shown && shadowOn && c.em > 0.02 && c.em < 1),
      picture: (c) => plainPart(c, c.alpha * imgAOf(c), c.shown && imgAOf(c) > 0.004 && c.em > 0.02),
    };
    // a trail ghost n of a hopping card: the gradient plate at the hop's eased place e·(1 − n/7), its side × (1 − n/10)
    const ghostPart = (i, nn) => (t) => {
      const c = inHop(i, t);
      if (!c) return null;
      const ge = c.e * (1 - nn / (TRAIL_N + 1));
      const ga = c.alpha * trailAmt * Math.pow(1 - nn / (TRAIL_N + 1), 1.35);
      const { x, y } = quad(hops[i], ge);
      const show = c.shown && trailOn && ge > 0.0001 && ga > 0.004;
      return { x, y, rot: c.rot, s: 1, sw: c.side * (1 - nn * 0.1), sh: c.side * (1 - nn * 0.1), sr: c.side * (1 - nn * 0.1) * 0.2, o: show ? ga : 0, show };
    };

    // ── the tracks ──
    // tolerances on screen: 0.05 px in place, 0.02 px in size (× TQ: coarser keys when a dense build would pass the bytes a
    // script may hand back, below), 0.01° in a turn, 0.002 in opacity
    let TQ = 1, TOL = {};
    const setTol = (q) => { TQ = q; TOL = { x: (0.05 * q * 100) / W, y: (0.05 * q * 100) / H, rot: 0.01 * q, o: 0.002, sw: 0.02 * q, sh: 0.02 * q, sr: 0.02 * q }; };
    setTol(1);
    const pctX = (x) => ((x - W / 2) * 100) / W, pctY = (y) => ((y - H / 2) * 100) / H;
    // the kinks of card i's values (seconds)
    const kinksOf = (i) => {
      const us = [-lead, -lead + 0.45 * lead, -lead + holdDiv * lead, 0, morph * (1 - Math.cbrt(0.98)), 0.1 * morph, 0.102 * morph, 0.6 * morph,
        0.9 * morph, 0.999 * morph, morph, uFade, uMax];
      for (const kk of EASE_KINKS[p.travelEase] || []) us.push(-lead + kk * holdDiv * lead);
      return us.map((u) => tOf(i, u)).filter((t) => t > 0 && t < D);
    };
    // where `show` changes over [a, b]: sampled at 240 Hz, bisected to 1e-7 s
    const showCuts = (part, a, b) => {
      const cuts = [];
      const on = (t) => !!(part(t)?.show);
      const dt = 1 / 240;
      let prevT = a, prev = on(a);
      for (let t = a + dt; ; t += dt) {
        const tt = Math.min(t, b), cur = on(tt);
        if (cur !== prev) {
          let lo = prevT, hi = tt;
          for (let j = 0; j < 40 && hi - lo > 1e-7; j += 1) { const m = (lo + hi) / 2; if (on(m) === prev) lo = m; else hi = m; }
          cuts.push({ t: hi, on: cur });
        }
        prev = cur; prevT = tt;
        if (tt >= b) break;
      }
      return cuts;
    };
    // a layer: a list of runs { a, b, f(t) → part }, one after another; [fs, fe] its span. Geometry tracks are fitted over
    // each run (nothing counts where the part does not show); opacity is cut where it shows / stops showing (a jump: a Hold
    // key 0.1 ms before).
    const keysOn = (runs, fs, fe, get, tol, knots, slack) => {
      const span = Math.max(0.1, fe - fs);
      const pos = (t) => r6(clamp(((t - fs) / span) * 100, 0, 100));
      const keys = [];
      runs.forEach((R, idx) => {
        const g = (t) => get(R.f(t));
        const a = Math.max(fs, R.a), b = Math.min(fe, R.b);
        const next = runs[idx + 1];
        const jumpAt = next ? Math.max(a, b - 1e-4) : b;
        if (jumpAt > a + 1e-9) fitPieces(g, a, jumpAt, R.knots ? knots.concat(R.knots) : knots, tol, keys, slack ? (t) => slack(R.f(t)) : null);
        keys.push({ t: jumpAt, v: g(jumpAt), easing: next ? 'Hold' : 'Linear' });
      });
      // a straight key between two straight pieces on one line says nothing (the fit cuts at every knot)
      for (let j = keys.length - 2; j >= 1; j -= 1) {
        const P0 = keys[j - 1], P1 = keys[j], P2 = keys[j + 1];
        if (P0.easing !== 'Linear' || P1.easing !== 'Linear' || !(P2.t > P0.t)) continue;
        const v = P0.v + ((P2.v - P0.v) * (P1.t - P0.t)) / (P2.t - P0.t);
        if (Math.abs(v - P1.v) <= 1e-9 * Math.max(1, Math.abs(P1.v))) keys.splice(j, 1);
      }
      const list = keys.map(({ t, v, easing, bezier }) => ({ position: pos(t), value: n(v), easing, ...(bezier ? { bezier } : {}) }))
        .filter((kk, j, arr) => j === 0 || kk.position > arr[j - 1].position);
      return list.every((kk) => kk.value === list[0].value) ? [{ position: 0, value: list[0].value, easing: 'Linear' }] : list;
    };
    const HIDDEN = (q) => (q && q.show ? 1 : Infinity);
    // the layer's tracks from its runs: { propertyKeyframes, propertyKeyframeFx? }, positions past ±190 % ride a ƒx (value·k)
    const tracksOf = (runs, fs, fe, knots, { size = true, scale = true } = {}) => {
      const pk = {}, fx = {};
      const geo = (name, get, tol, sl = HIDDEN) => keysOn(runs, fs, fe, get, tol, knots, sl);
      const big = (key, list) => {
        const reach = list.reduce((m, kk) => Math.max(m, Math.abs(Number(kk.value))), 0);
        if (reach <= 190) { pk[key] = list; return; }
        const kMul = Math.ceil(reach / 190);
        pk[key] = list.map((kk) => ({ ...kk, value: n(Number(kk.value) / kMul) }));
        fx[key] = { type: 'custom', params: { code: `value*${kMul}` } };
      };
      big('xPercent', geo('x', (q) => pctX(q ? q.x : 0), TOL.x));
      big('yPercent', geo('y', (q) => pctY(q ? q.y : 0), TOL.y));
      pk.rotate = geo('rot', (q) => (q ? q.rot / DEG : 0), TOL.rot);
      if (scale) {
        // 0.02 px at the far corner of the part's own shape
        let hw = 1;
        for (const R of runs) for (let j = 0; j <= 16; j += 1) { const q = R.f(R.a + ((R.b - R.a) * j) / 16); if (q) hw = Math.max(hw, Math.hypot(q.sw, q.sh) / 2); }
        pk.scale = geo('s', (q) => (q ? q.s : 1), (0.02 * TQ) / hw);
      }
      if (size) {
        const perScale = (q) => (q && q.show ? 1 / Math.max(1e-6, q.s) : Infinity);
        pk.shapeWidthPx = geo('sw', (q) => (q ? q.sw : 1), TOL.sw, perScale);
        pk.shapeHeightPx = geo('sh', (q) => (q ? q.sh : 1), TOL.sh, perScale);
        pk.borderRadius = geo('sr', (q) => (q ? q.sr : 0), TOL.sr, perScale);
      }
      // opacity: the runs cut where the part shows / stops showing
      const oRuns = [];
      for (const R of runs) {
        let a = R.a;
        for (const cut of showCuts(R.f, R.a, R.b)) { if (cut.t > a + 1e-9) oRuns.push({ a, b: cut.t, f: R.f, knots: R.knots }); a = cut.t; }
        oRuns.push({ a, b: R.b, f: R.f, knots: R.knots });
      }
      pk.opacity = keysOn(oRuns, fs, fe, (q) => (q ? q.o : 0), TOL.o, knots, null);
      return { propertyKeyframes: pk, ...(Object.keys(fx).length ? { propertyKeyframeFx: fx } : {}) };
    };
    // a span [first shown, last shown] of a part over [a, b], or null
    const spanOf = (f, a, b) => {
      const cuts = showCuts(f, a, b);
      const on0 = !!(f(a)?.show);
      const ons = [on0 ? a : null, ...cuts.filter((c) => c.on).map((c) => c.t)].filter((x) => x !== null);
      if (!ons.length) return null;
      const offs = cuts.filter((c) => !c.on).map((c) => c.t);
      const last = cuts.length && !cuts[cuts.length - 1].on ? offs[offs.length - 1] : b;
      return [ons[0], last];
    };
    const spanFix = (a, b) => {
      let fs = Math.max(0, Math.floor(a * 1e4) / 1e4), fe = Math.min(r4(D), Math.ceil(b * 1e4) / 1e4);
      if (fe - fs < 0.1) { if (fs + 0.1 <= D) fe = r4(fs + 0.1); else fs = Math.max(0, r4(fe - 0.1)); }
      return [r4(fs), r4(fe)];
    };

    // ── the card layers (u ≥ 0: the morph and the card) ──
    const name = (i) => `Card ${i + 1}`;
    const plateOf = (i) => PALETTE[i % PALETTE.length];
    const assemble = () => {
    warnings.length = 0;
    const groups = [];                      // per card: its seed layers and its card layers, in MotionFast's paint order
    for (let i = 0; i < N; i += 1) {
      const t0 = Math.max(0, tOf(i, 0)), t1 = Math.min(D, tOf(i, uMax));
      const kn = kinksOf(i);
      const cardLayers = [];
      const cardBox = { shapeWidthPx: r6(cw), shapeHeightPx: r6(ch), borderRadius: r6(R0) };   // the card's own (the keys win)
      const add = (key, nm, part, look, opts = {}) => {
        const f = (t) => { const c = inCard(i, t); return c ? part(c) : null; };
        const sp = t1 > t0 ? spanOf(f, t0, t1) : null;
        if (!sp) return;
        const [fs, fe] = spanFix(sp[0], sp[1]);
        const runs = [{ a: fs, b: fe, f }];
        cardLayers.push({ key, name: nm, ...look, ...cardBox, freeStart: fs, trimEnd: r4(fe - fs), ...tracksOf(runs, fs, fe, kn, opts), _f: f, _span: [fs, fe] });
      };
      if (glowOn) add(`card[${i}].glow`, `${name(i)} glow`, PARTS.glow, shape(rgba(c1, gF2), { shadows: [{ x: 0, y: 0, blur: r4(70 * S * glowAmt), spread: 0, color: rgba(c1, gSh2), inset: false }] }));
      if (shadowOn) {
        // MotionFast's shadow offset is straight down the screen; the layer's own is turned with the card (its tilt)
        const tilt = rots[i].tilt, oy = 18 * S * shadowAmt;
        add(`card[${i}].shadow`, `${name(i)} shadow`, PARTS.shadow, shape('#ffffff', { shadows: [{ x: r4(oy * Math.sin(tilt)), y: r4(oy * Math.cos(tilt)), blur: r4(46 * S * shadowAmt), spread: 0, color: `rgba(15,23,42,${n(r4(0.26 * shadowAmt))})`, inset: false }] }));
        add(`card[${i}].cover`, `${name(i)} plate`, PARTS.cover, shape('#ffffff'));
      }
      if (M) {
        // the photo: while the card resolves, a mask whose size and corners follow the rect and a scale that keeps the
        // picture covering it (MotionFast's cover crop of the current rect); then a plain cover box scaled by the zoom
        const md = media[i % M], mi = i % M;
        const known = Number(md.w) > 0 && Number(md.h) > 0;
        const iw = known ? Number(md.w) : cw, ih = known ? Number(md.h) : ch;
        const cv0 = Math.max(cw / iw, ch / ih);
        const pic = { type: md.type === 'video' ? 'video' : 'image', media: mi, box: { w: r6(cw), h: r6(ch), fit: 'cover', radius: r6(R0) } };
        const tm = Math.min(t1, tOf(i, morph));
        const fM = (t) => {
          const c = inCard(i, t);
          if (!c) return null;
          const q = PARTS.picture(c);
          const cv = Math.max(c.w / iw, c.h / ih);
          return { ...q, s: cv / cv0, mw: (100 * c.w) / (iw * cv), mh: (100 * c.h) / (ih * cv), rr: [clamp(c.rad / c.w, 0, 0.5), clamp(c.rad / c.h, 0, 0.5)], show: q.show && t <= tm + 1e-9 };
        };
        const spM = tm > t0 ? spanOf(fM, t0, tm) : null;
        if (spM) {
          const [fs, fe] = spanFix(spM[0], Math.min(spM[1], tm));
          const runs = [{ a: fs, b: fe, f: fM }];
          const tr = tracksOf(runs, fs, fe, kn, { size: false });
          const span = Math.max(0.1, fe - fs);
          const mk = (get, tol) => keysOn(runs, fs, fe, get, tol, kn, HIDDEN);
          tr.propertyKeyframes['msk:m1:w'] = mk((q) => (q ? q.mw : 100), 2e-3 * TQ);
          tr.propertyKeyframes['msk:m1:h'] = mk((q) => (q ? q.mh : 100), 2e-3 * TQ);
          // the corners: outline keys where a straight blend between two stays within 0.25 px of the radius (the photo is
          // fading in under the gradient plate then)
          const cornerAt = (t) => { const c = inCard(i, t); return c ? [clamp(c.rad / c.w, 0, 0.5), clamp(c.rad / c.h, 0, 0.5), c.w, c.h] : [R0 / cw, R0 / ch, cw, ch]; };
          let pts = [fs, fe];
          for (let pass = 0; pass < 14; pass += 1) {
            const next = [pts[0]];
            let split = false;
            for (let j = 1; j < pts.length; j += 1) {
              const a0 = cornerAt(pts[j - 1]), b0 = cornerAt(pts[j]);
              let worst = 0;
              for (const w of [0.25, 0.5, 0.75]) {
                const m0 = cornerAt(pts[j - 1] + (pts[j] - pts[j - 1]) * w);
                worst = Math.max(worst, Math.abs(a0[0] + (b0[0] - a0[0]) * w - m0[0]) * m0[2], Math.abs(a0[1] + (b0[1] - a0[1]) * w - m0[1]) * m0[3]);
              }
              if (worst > 0.25 * TQ && pts[j] - pts[j - 1] > 2e-4) { next.push((pts[j - 1] + pts[j]) / 2); split = true; }
              next.push(pts[j]);
            }
            pts = next;
            if (!split) break;
          }
          tr.propertyKeyframes['msk:m1:path'] = pts.map((t) => { const [rx, ry] = cornerAt(t); return { position: r6(clamp(((t - fs) / span) * 100, 0, 100)), value: JSON.stringify(roundRect8(rx, ry)), easing: 'Linear' }; })
            .filter((kk, j, arr) => j === 0 || kk.position > arr[j - 1].position);
          const mask = [{ id: 'layerMask', eid: 'box-mask', enabled: true, params: { mskAmount: 100, mskQuality: 0 },
            masks: [{ mid: 'm1', name: 'Box', mode: 'add', enabled: true, inverted: false, path: { points: roundRect8(R0 / cw, R0 / ch), closed: true },
              x: 0, y: 0, w: r6((100 * cw) / (iw * cv0)), h: r6((100 * ch) / (ih * cv0)), rot: 0, feather: 0, expand: 0, opacity: 100, grow: 0 }] }];
          cardLayers.push({ key: `card[${i}].pictureMorph`, name: `${name(i)} picture (morph)`, ...pic, freeStart: fs, trimEnd: r4(fe - fs), ...tr, layerEffects: mask, _span: [fs, fe] });
        }
        const fC = (t) => { const c = inCard(i, Math.max(t, tm)); if (!c) return null; return PARTS.picture(t < tm - 1e-9 ? { ...c, shown: false } : c); };
        const spC = t1 > tm ? spanOf(fC, tm, t1) : null;
        if (spC) {
          const [fs, fe] = spanFix(Math.max(spC[0], tm), spC[1]);
          cardLayers.push({ key: `card[${i}].picture`, name: `${name(i)} picture`, ...pic, freeStart: fs, trimEnd: r4(fe - fs), ...tracksOf([{ a: fs, b: fe, f: fC }], fs, fe, kn, { size: false }), _span: [fs, fe] });
        }
      } else add(`card[${i}].plate`, `${name(i)} picture`, PARTS.picture, shape(plateOf(i)));
      // the gradient plate, wiped away: its fill keyed (straight between the stops' kinks, closer where the rect's
      // aspect turns the gradient)
      {
        const f = (t) => { const c = inCard(i, t); return c ? PARTS.gradient(c) : null; };
        const tg = Math.min(t1, tOf(i, morph));
        const sp = tg > t0 ? spanOf(f, t0, tg) : null;
        if (sp) {
          const [fs, fe] = spanFix(sp[0], sp[1]);
          const tr = tracksOf([{ a: fs, b: fe, f }], fs, fe, kn);
          const span = Math.max(0.1, fe - fs);
          const gAt = (t) => { const c = inCard(i, t); return c ? { angle: gradAngle(c.w, c.h), stops: stopsAt(c.mp) } : null; };
          const ts = new Set([fs, fe]);
          for (let s = 0; s <= 10; s += 1) for (const mpk of [s / 10 / (1 + soft), (s / 10 + soft) / (1 + soft)]) { const t = tOf(i, mpk * morph); if (t > fs && t < fe) ts.add(t); }
          let times = [...ts].sort((x, y) => x - y);
          // closer keys where a straight blend between two misses the angle by > 0.05° or an alpha by > 0.002
          const ok = (a, b) => {
            const A0 = gAt(a), B0 = gAt(b);
            if (!A0 || !B0) return true;
            for (let j = 1; j < 8; j += 1) {
              const t = a + ((b - a) * j) / 8, M0 = gAt(t), w = j / 8;
              if (!M0) continue;
              if (Math.abs(A0.angle + (B0.angle - A0.angle) * w - M0.angle) > 0.05 * TQ) return false;
              for (let s = 0; s <= 10; s += 1) if (Math.abs(A0.stops[s][1] + (B0.stops[s][1] - A0.stops[s][1]) * w - M0.stops[s][1]) > 0.002) return false;
            }
            return true;
          };
          for (let pass = 0; pass < 12; pass += 1) {
            const next = [times[0]];
            let split = false;
            for (let j = 1; j < times.length; j += 1) {
              if (!ok(times[j - 1], times[j]) && times[j] - times[j - 1] > 1e-4) { next.push((times[j - 1] + times[j]) / 2); split = true; }
              next.push(times[j]);
            }
            times = next;
            if (!split) break;
          }
          const fill = times.map((t) => { const q = gAt(t); return { position: r6(clamp(((t - fs) / span) * 100, 0, 100)), value: gradCss(q.angle, clamp01((t - tOf(i, 0)) / (morph * step))), easing: 'Linear' }; })
            .filter((kk, j, arr) => j === 0 || kk.position > arr[j - 1].position);
          tr.propertyKeyframes.shapeFill = fill;
          cardLayers.push({ key: `card[${i}].gradient`, name: `${name(i)} gradient`, ...shape(rgba(c0, 1), { shapeBackground: { type: 'gradient', solidColor: rgba(c0, 1), gradientCss: gradCss(135, 0) } }),
            ...cardBox, freeStart: fs, trimEnd: r4(fe - fs), ...tr, _span: [fs, fe] });
        }
      }
      groups.push({ i, cardLayers, seedLayers: [] });
    }

    // ── the seeds: the hop of card i over u ∈ [−lead, 0): its ghosts, its glow, its gradient plate ──
    const hopWin = (i) => [Math.max(0, tOf(i, -lead)), Math.min(D, tOf(i, 0))];
    const hopping = [];
    for (let i = 0; i < N; i += 1) { const [a, b] = hopWin(i); if (b > a + 1e-9 && lead > 0) hopping.push(i); }
    const seedPartsOf = (i) => {
      const parts = [];
      for (let nn = TRAIL_N; nn >= 1; nn -= 1) parts.push({ sub: `trail${nn}`, label: `trail ${nn}`, f: ghostPart(i, nn), look: 'ghost', nn });
      if (glowOn) parts.push({ sub: 'glow', label: 'glow', f: (t) => { const c = inHop(i, t); return c ? glowPart(c) : null; }, look: 'glow' });
      parts.push({ sub: 'gradient', label: 'gradient', f: (t) => { const c = inHop(i, t); return c ? PARTS.gradient(c) : null; }, look: 'gradient' });
      return parts;
    };
    const seedLook = (look) => {
      if (look === 'glow') return shape(rgba(c1, gF2), { shadows: [{ x: 0, y: 0, blur: r4(70 * S * glowAmt), spread: 0, color: rgba(c1, gSh2), inset: false }] });
      return shape(rgba(c0, 1), { shapeBackground: { type: 'gradient', solidColor: rgba(c0, 1), gradientCss: gradCss(135, 0) } });
    };
    // the seed layers' size: a ghost and the seed are fixed squares (its glow's keyed against its scale)
    const seedLayer = (key, nm, look, nn, runs, kn) => {
      const fs0 = runs[0].a, fe0 = runs[runs.length - 1].b;
      const [fs, fe] = spanFix(fs0, fe0);
      const tr = tracksOf(runs, fs, fe, kn, { size: look === 'glow', scale: look === 'glow' });
      if (look !== 'glow') {
        const side = seedSide * (nn ? 1 - nn * 0.1 : 1);
        return { key, name: nm, ...seedLook(look), shapeWidthPx: r6(side), shapeHeightPx: r6(side), borderRadius: r6(side * 0.2), freeStart: fs, trimEnd: r4(fe - fs), ...tr, _span: [fs, fe] };
      }
      return { key, name: nm, ...seedLook(look), shapeWidthPx: r6(seedSide), shapeHeightPx: r6(seedSide), borderRadius: r6(seedSide * 0.2), freeStart: fs, trimEnd: r4(fe - fs), ...tr, _span: [fs, fe] };
    };
    const seedRunsOf = (i, f) => { const [a, b] = hopWin(i); const sp = spanOf(f, a, b); return sp ? { a: sp[0], b: sp[1], f } : null; };
    // per card when travels overlap (and it fits), else one set of layers carrying every hop (slots by arrival)
    const cardLayerCount = groups.reduce((m, g) => m + g.cardLayers.length, 0);
    const perSeed = TRAIL_N + (glowOn ? 1 : 0) + 1;
    const overlap = lead > 1 + 1e-9;
    let shared = !overlap;
    if (overlap && cardLayerCount + hopping.length * perSeed > MAX_LAYERS) {
      shared = true;
      warnings.push(`With a travel time over one step every travelling seed needs its own layers, more than a template holds (${cardLayerCount + hopping.length * perSeed} > ${MAX_LAYERS}): the seeds share layers under the cards, so where two seeds in flight overlap, their stacking may differ from the original.`);
    }
    const sharedLayers = [];
    if (!shared) {
      for (const i of hopping) {
        const g = groups[i];
        for (const part of seedPartsOf(i)) {
          const R = seedRunsOf(i, part.f);
          if (!R) continue;
          g.seedLayers.push(seedLayer(`seed[${i}].${part.sub}`, `Seed ${i + 1} ${part.label}`, part.look, part.nn, [R], kinksOf(i)));
        }
      }
    } else {
      // slots: a hop takes the first slot free since the last one's end (one slot while travels never overlap)
      const slots = [];
      for (const i of hopping) {
        const [a] = hopWin(i);
        let s = slots.findIndex((sl) => sl.end <= a + 1e-9);
        if (s < 0) { slots.push({ end: -Infinity, cards: [] }); s = slots.length - 1; }
        slots[s].cards.push(i); slots[s].end = hopWin(i)[1];
      }
      slots.forEach((sl, s) => {
        for (const sub of seedPartsOf(sl.cards[0])) {
          const runs = [];
          for (const i of sl.cards) {
            const part = seedPartsOf(i).find((q) => q.sub === sub.sub);
            const R = seedRunsOf(i, part.f);
            if (R) runs.push({ ...R, knots: kinksOf(i) });
          }
          if (!runs.length) continue;
          // between two hops the layer jumps halfway between one's end and the next one's start
          runs.forEach((R, j) => { const nx = runs[j + 1]; if (nx) { const mid = (R.b + nx.a) / 2; R.b = mid; nx.a = mid; } });
          sharedLayers.push(seedLayer(`seed${slots.length > 1 ? `[${s}]` : ''}.${sub.sub}`, `Seed${slots.length > 1 ? ` ${s + 1}` : ''} ${sub.label}`, sub.look, sub.nn, runs, []));
        }
      });
    }

    // ── the stack, MotionFast's paint order: new cards behind (newest first) or in front (oldest first) ──
    const order = groups.map((g) => g.i).sort((a, b) => (front ? a - b : b - a));
    let layers = [];
    if (shared && !front) layers.push(...sharedLayers);
    for (const i of order) layers.push(...groups[i].seedLayers, ...groups[i].cardLayers);
    if (shared && front) layers.push(...sharedLayers);
    if (layers.length > MAX_LAYERS) {
      // the cards that come last go first (their layers are left out, a warning says so)
      const keep = new Set(layers.slice().sort((a, b) => a._span[0] - b._span[0]).slice(0, MAX_LAYERS).map((ly) => ly.key));
      const gone = layers.length - keep.size;
      layers = layers.filter((ly) => keep.has(ly.key));
      warnings.push(`The cards need more layers than a template holds (${MAX_LAYERS}): the ${gone} layers that start last are left out.`);
    }
    return layers.map((ly) => { const out = { ...ly }; delete out._f; delete out._span; return out; });
    };
    // the answer stays under the 4 MB a script may hand back: a build past ~3.4 MB is keyed again, coarser
    let layers = assemble();
    for (const q of [3, 8]) {
      if (JSON.stringify(layers).length <= 3.4e6) break;
      setTol(q);
      layers = assemble();
      warnings.push(`So many keys that this template is keyed coarser: cards within ${n(0.05 * q)} px of the original's places.`);
    }
    return { duration: D, layers, warnings };
  },
};
