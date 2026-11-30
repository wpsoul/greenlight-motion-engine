// Dive (MotionFast `dive`): a seeded field of picture cards the camera moves through. Dive streams rounded cards toward
// the camera out of the dark, Mirage drifts loose tilted cards across with parallax; Direction moves either field toward,
// away, up, down, left or right. Start / End on full frame open on / end on one picture filling the frame.
//
// Built from ordinary layers in real 3D, filmed by the sequence's own camera: MotionFast projects a card at depth D
// (world px of a 1080-tall frame) with a pinhole of focal `persp`; a Field null scaled L / (persp·S) (L the editor's
// lens distance, S = H / 1080) holds every card at its MotionFast place (x, y) · S and translateZ (persp − D) · S, and
// the camera's camZoom persp · S / L films it from MotionFast's eye: every corner of every card lands where MotionFast
// draws it, tilted cards included (their turn is MotionFast's X-then-Y, written as the editor's X·Y·Z angles).
//
// A card is ONE layer however often it passes: in depth a card wraps from the near end (faded out) to the far end
// (faded out), a Hold key jumps it there; sideways, the copies a card shows one after another (a seamless loop, a
// field wider than its travel) take as many layers as that card has copies on screen at once, each layer jumping to its
// next copy while both are out of MotionFast's own reach. The tracks are MotionFast's values, keyed by straight pieces
// where they are straight (every card's depth or place at constant speed) and fitted Custom-bezier pieces elsewhere (the
// fade, the depth darkening, the eased start and stop around a hero), within a hundredth of a pixel. The depth
// darkening is a card-shaped layer of the fog colour over its card, at the card's opacity × its shade (MotionFast's
// fill over the card, the same arithmetic).
//
// The full-frame hero: MotionFast films the field through a 2D camera over the projected cards, X = C + Z·(s − F) =
// C + Z·(s − C) + Z·(C − F). Its zoom is the camera's camZoom (× Z); its pan Z·(C − F), the same for every card whatever
// its depth or turn, is the camera's lens shift (camShiftX / camShiftY): exact on turned cards too. The hero card itself
// grows from the frame to the card (its mask, its cover scale, its corners), as Tumble's.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/dive.js).
const REF_H = 1080;
const LENS_FOV = 28;                      // the editor's camera (projectCamera.js CAMERA_FOV)
const MAX_LAYERS = 400;                   // a template's layers (scriptGuest.js SCRIPT_LIMITS.layers)
const KEY_BUDGET = 24000;                 // keys a build may hold (~2 MB of the 4 MB a script's answer may be)
const HARD_KEYS = 40000;                  // never more (~3.5 MB)
const PLACEHOLDERS = ['#1d9bf1', '#f9492d', '#ffffff', '#33efab'];
const STYLES = {
  dive: { dir: 'toward', count: 68, w: 170, wr: 2.5, aspect: 1, tall: 0.12, tallRatio: 1.6, radius: 0.17, tilt: 0,
    persp: 1000, near: 150, range: 5600, X: 1400, Y: 1400, fade: 900, latNear: 800, latFar: 4000,
    speedZ: 400, speedXY: 160, shade: 0.9, gamma: 0.4 },
  mirage: { dir: 'up', count: 36, w: 264, wr: 1.5625, aspect: 1.8, tall: 0, tallRatio: 1, radius: 0.04, tilt: 12,
    persp: 1000, near: 150, range: 3200, X: 1400, Y: 1400, fade: 700, latNear: 1000, latFar: 1250,
    speedZ: 400, speedXY: 95, shade: 0.35, gamma: 1 },
};
const DIRS = { toward: 'z', away: 'z', up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const CARD_SHAPES = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '3:4': 3 / 4, '9:16': 9 / 16 };
const TILTS = { none: 0, subtle: 6, loose: 12, strong: 20, wild: 30 };
const EASE_OPTIONS = [
  ['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'],
  ['expo', 'Expo'], ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'],
  ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out'],
].map(([value, label]) => ({ value, label }));

const fields = [
  { type: 'group', key: 'gMedia', label: 'Media' },
  { key: 'media', type: 'media', label: 'Images / videos', slots: { from: 'media', max: 64 }, accept: 'media', ifFewer: 'reuse' },
  { key: 'fillEmpty', type: 'switch', label: 'Repeat media', default: true },
  { type: 'group', key: 'gPlates', label: 'Placeholders' },
  { key: 'color1', type: 'color', label: 'Fill 1', default: PLACEHOLDERS[0] },
  { key: 'color2', type: 'color', label: 'Fill 2', default: PLACEHOLDERS[1] },
  { key: 'color3', type: 'color', label: 'Fill 3', default: PLACEHOLDERS[2] },
  { key: 'color4', type: 'color', label: 'Fill 4', default: PLACEHOLDERS[3] },
  { type: 'group', key: 'gField', label: 'Field' },
  { key: 'style', type: 'select', label: 'Style', default: 'dive', options: [{ value: 'dive', label: 'Dive' }, { value: 'mirage', label: 'Mirage' }] },
  { key: 'direction', type: 'select', label: 'Direction', default: 'style', options: [
    { value: 'style', label: 'Style' }, { value: 'toward', label: 'Toward' }, { value: 'away', label: 'Away' },
    { value: 'up', label: '↑ Up' }, { value: 'down', label: '↓ Down' }, { value: 'left', label: '← Left' }, { value: 'right', label: '→ Right' },
  ] },
  { key: 'density', type: 'range', label: 'Density', default: 100, min: 10, max: 300, step: 1, suffix: '%' },
  { key: 'spread', type: 'range', label: 'Spread', default: 100, min: 20, max: 250, step: 1, suffix: '%' },
  { key: 'depth', type: 'range', label: 'Depth', default: 100, min: 20, max: 300, step: 1, suffix: '%' },
  { key: 'clearCenter', type: 'range', label: 'Clear centre', default: 0, min: 0, max: 80, step: 1, suffix: '%' },
  { key: 'seed', type: 'range', label: 'Shuffle', default: 1, min: 1, max: 99, step: 1, integer: true },
  { type: 'group', key: 'gCards', label: 'Cards' },
  { key: 'cardSize', type: 'range', label: 'Card size', default: 100, min: 30, max: 300, step: 1, suffix: '%' },
  { key: 'sizeVariety', type: 'range', label: 'Size variety', default: 100, min: 0, max: 250, step: 1, suffix: '%' },
  { key: 'cardShape', type: 'select', label: 'Card shape', default: 'style', options: [
    { value: 'style', label: 'Style default' }, { value: '16:9', label: '16:9' }, { value: '4:3', label: '4:3' },
    { value: '1:1', label: 'Square' }, { value: '3:4', label: '3:4 portrait' }, { value: '9:16', label: '9:16 portrait' },
  ] },
  { key: 'radius', type: 'range', label: 'Corner radius', default: 100, min: 0, max: 300, step: 1, suffix: '%' },
  { key: 'tilt', type: 'select', label: 'Tilt', default: 'style', options: [
    { value: 'style', label: 'Style default' }, { value: 'none', label: 'None (face the camera)' }, { value: 'subtle', label: 'Subtle ±6°' },
    { value: 'loose', label: 'Loose ±12°' }, { value: 'strong', label: 'Strong ±20°' }, { value: 'wild', label: 'Wild ±30°' },
  ] },
  { type: 'group', key: 'gMotion', label: 'Motion' },
  { key: 'speed', type: 'range', label: 'Speed', default: 100, min: 0, max: 400, step: 1, suffix: '%' },
  { key: 'seamless', type: 'switch', label: 'Seamless loop', default: true },
  { key: 'duration', type: 'range', label: 'Duration', default: 12, min: 2, max: 60, step: 0.1, suffix: 's' },
  { key: 'fog', type: 'range', label: 'Depth darkening', default: 0, min: 0, max: 300, step: 1, suffix: '%' },
  { key: 'fogColor', type: 'color', label: 'Fog colour', default: '#000000' },
  { type: 'group', key: 'gHero', label: 'Hero' },
  { key: 'startHero', type: 'switch', label: 'Start from full frame', default: false },
  { key: 'startHeroImage', type: 'range', label: 'Start picture #', default: 1, min: 1, max: 30, step: 1, integer: true, showIf: { key: 'startHero', equals: true } },
  { key: 'endHero', type: 'switch', label: 'End on full frame', default: false },
  { key: 'endHeroImage', type: 'range', label: 'End picture #', default: 1, min: 1, max: 30, step: 1, integer: true, showIf: { key: 'endHero', equals: true } },
  { key: 'heroHold', type: 'range', label: 'Full-frame hold', default: 0.8, min: 0, max: 5, step: 0.05, suffix: 's' },
  { key: 'heroTime', type: 'range', label: 'Zoom time', default: 1.8, min: 0.3, max: 5, step: 0.05, suffix: 's' },
  { key: 'heroEase', type: 'select', label: 'Zoom easing', default: 'natural', options: EASE_OPTIONS },
];

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);
const mod = (a, k) => ((a % k) + k) % k;
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const DEG = Math.PI / 180;
function hash01(a, b) {                   // MotionFast's (dive.js)
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// ∫ smoothstep (MotionFast's rampIn): distance covered while the motion eases from rest to full speed
const rampIn = (x) => x * x * x - (x * x * x * x) / 2;

// MotionFast's easings (mtl.js getEase), the curves solved to the end: a fit follows the smooth curve, not the 1e-4 steps
// of MotionFast's own bezier solver
function bezierSmooth(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => { x = clamp01(x); let lo = 0, hi = 1; for (let i = 0; i < 52; i += 1) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; } return by((lo + hi) / 2); };
}
const TABLE = (s) => s.split(',').map(Number);
const sampled = (tb) => (t) => { t = clamp01(t); const i = t * (tb.length - 1), lo = Math.floor(i), hi = Math.min(tb.length - 1, lo + 1); return tb[lo] + (tb[hi] - tb[lo]) * (i - lo); };
const powOut = (p) => (t) => 1 - Math.pow(1 - clamp01(t), p);
function bounceOut(t) {
  t = clamp01(t);
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
}
const T_ELASTIC = '0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1';
const T_OVERSHOOT = '0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1';
const T_IMPULSE = '0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1';
const T_SWING = '0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1';
const EASES = {
  smooth: () => bezierSmooth(0.5, 0, 0, 1),
  power2: () => powOut(3),
  power3: () => powOut(4),
  power4: () => powOut(5),
  back: () => (t) => { t = clamp01(t); return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); },
  bounce: () => bounceOut,
  expo: () => (t) => { t = clamp01(t); return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); },
  natural: () => bezierSmooth(0.8, 0, 0.2, 1),
  slowDown: () => bezierSmooth(0, 0, 0, 1),
  elastic: () => sampled(TABLE(T_ELASTIC)),
  overshoot: () => sampled(TABLE(T_OVERSHOOT)),
  impulse: () => sampled(TABLE(T_IMPULSE)),
  swing: () => sampled(TABLE(T_SWING)),
  aeIn: () => bezierSmooth(0.3141666673, 0, 0.0875000209, 1),
  aeSmooth: () => bezierSmooth(0.8820833270, 0, 0.2445833683, 1),
  aeOut: () => bezierSmooth(0.8699999754, 0, 0.6433336333, 1),
};
const getEase = (name) => (EASES[name] || EASES.smooth)();

// A rounded rect's outline as a Layer Mask path (eight points, unit box), as Tumble's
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

// MotionFast turns a card about X by rx, then about Y by ry (y down, z toward the viewer). In the editor's axes (y up)
// that is Ry(ry)·Rx(−rx); the editor turns a layer by Rx·Ry·Rz with its angles negated (keyframeParenting.js ownPrs):
// the Euler XYZ angles of that matrix, as Rotate X / Y / Z.
// (gx, gy): a shear along z (r' = r − r_z·(gx, gy, 0)) taken as the nearest orthonormal pair with Scale X / Y — v1 put the
// hero's pan on each card this way; since v2 the pan is the camera's lens shift and no card is sheared (gx = gy = 0).
function tiltPose(rxDeg, ryDeg, gx = 0, gy = 0) {
  const a = -rxDeg * DEG, b = ryDeg * DEG;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  // R = Ry(b)·Rx(a) = [[cb, sb·sa, sb·ca], [0, ca, −sa], [−sb, cb·sa, cb·ca]]: its columns, sheared
  let r1 = [cb, 0, -sb], r2 = [sb * sa, ca, cb * sa];
  let kx = 1, ky = 1;
  if (gx || gy) {
    r1 = [r1[0] - r1[2] * gx, r1[1] - r1[2] * gy, r1[2]];
    r2 = [r2[0] - r2[2] * gx, r2[1] - r2[2] * gy, r2[2]];
    kx = Math.hypot(...r1); ky = Math.hypot(...r2);
    const u1 = r1.map((x) => x / kx), u2 = r2.map((x) => x / ky);
    const p = u1.map((x, i) => x + u2[i]), q = u1.map((x, i) => x - u2[i]);
    const lp = Math.hypot(...p), lq = Math.hypot(...q);
    const A = p.map((x) => x / lp), B = q.map((x) => x / lq);
    r1 = A.map((x, i) => (x + B[i]) / Math.SQRT2); r2 = A.map((x, i) => (x - B[i]) / Math.SQRT2);
  }
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  // three's Euler XYZ of [r1 r2 r3]: ey = asin(R02), ex = atan2(−R12, R22), ez = atan2(−R01, R00)
  const m02 = clamp(r3[0], -1, 1);
  const ey = Math.asin(m02);
  let ex, ez;
  if (Math.abs(m02) < 0.9999999) { ex = Math.atan2(-r3[1], r3[2]); ez = Math.atan2(-r2[0], r1[0]); } else { ex = Math.atan2(r2[2], r2[1]); ez = 0; }
  return { rotateX: -ex / DEG, rotateY: -ey / DEG, rotate: -ez / DEG, kx, ky };
}
const tiltAngles = (rxDeg, ryDeg) => tiltPose(rxDeg, ryDeg);

// A track through f(t) over [a, b] (seconds): straight pieces where f is straight, else Custom beziers with x handles at
// 1/3, 2/3 (each a cubic in time through f and its slopes at both ends), halved until the curve the editor draws is within
// `tol` of f, then joined again where one piece still is. `knots` are times f bends at (never straddled). `slack(t)`
// scales the tolerance at a moment (Infinity where the card is hidden: its place does not show).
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
  // a stretch shorter than JUMP that no key draws is a jump (MotionFast's value steps there): a Hold key over it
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
// time of a value on a non-decreasing function (bisection)
function invert(g, target, a, b) {
  if (g(a) >= target) return a;
  if (g(b) < target) return b;
  let lo = a, hi = b;
  for (let i = 0; i < 64; i += 1) { const m = (lo + hi) / 2; if (g(m) < target) lo = m; else hi = m; }
  return hi;
}

export default {
  id: 'dive',
  name: 'Dive',
  category: 'Carousels',
  // v2: the hero's pan is the sequence camera's lens shift (v1 moved and sheared every card); a small card on a large
  // photo keeps its size (a box K× larger at 1/K scale: the editor keeps a picture's zoom ≥ 0.1)
  v: 2,
  fields,
  build({ settings: p, media, frame }) {
    const { W, H } = frame;
    const warnings = [];
    const st = STYLES[p.style] || STYLES.dive;
    const M = media.length;
    const dirName = DIRS[p.direction] ? p.direction : st.dir;
    const mode = DIRS[dirName] === 'z' ? 'depth' : 'lateral';
    const sign = dirName === 'away' ? -1 : 1;
    const N = Math.max(1, Math.round(st.count * Math.max(0.05, num(p.density, 100) / 100)));
    const seed = Math.round(num(p.seed, 1));
    const aspect = CARD_SHAPES[p.cardShape] || st.aspect;
    const custom = !!CARD_SHAPES[p.cardShape];
    const tilt = p.tilt in TILTS ? TILTS[p.tilt] : st.tilt;
    const dk = Math.max(0.05, num(p.depth, 100) / 100);
    const fill = p.fillEmpty !== false;
    const v = ((mode === 'depth' ? st.speedZ : st.speedXY) * Math.max(0, num(p.speed, 100))) / 100;

    // the timeline (MotionFast's): motion(t) = seconds of full-speed motion covered by time t
    const hold = Math.max(0, num(p.heroHold, 0.8)), zt = Math.max(0.05, num(p.heroTime, 1.8));
    const start = !!p.startHero, end = !!p.endHero;
    const D = Math.max(Math.max(0.5, num(p.duration, 12)), (start ? hold + zt : 0) + (end ? hold + zt : 0) + 0.4);
    const a0 = start ? hold : 0, rr0 = start ? zt : 0;
    const rr1 = end ? zt : 0, b0 = D - (end ? hold : 0) - rr1;
    const motion = (t) => {
      if (t <= a0) return 0;
      let m = 0;
      if (rr0 > 0) { const x = Math.min(1, (t - a0) / rr0); m = rr0 * rampIn(x); if (x < 1) return m; }
      m += Math.max(0, Math.min(t, b0) - (a0 + rr0));
      if (t <= b0 || rr1 <= 0) return m;
      const x = Math.min(1, (t - b0) / rr1);
      return m + rr1 * (x - rampIn(x));
    };
    const travel = v * motion(D);
    const sOf = (t) => v * motion(clamp(t, 0, D));
    const PHASES = [0, a0, a0 + rr0, b0, b0 + rr1, D].filter((x) => x >= 0 && x <= D);
    const timeOfS = (s) => invert(sOf, s, 0, D);

    // cards (MotionFast's seeds)
    const cards = [];
    for (let i = 0; i < N; i += 1) {
      const R = (k) => hash01(i, seed * 131 + k);
      const tall = !custom && R(5) < st.tall;
      cards.push({
        i, bx: R(1) * 2 - 1, by: R(2) * 2 - 1, a: R(3), kz: R(4), zs: R(6), asp: tall ? 1 / st.tallRatio : aspect,
        rx: (R(7) * 2 - 1) * tilt, ry: (R(8) * 2 - 1) * tilt, m: M && (fill || i < M) ? i % M : -1, pc: i % PLACEHOLDERS.length,
      });
    }
    const range0 = st.range * dk;
    let P = range0;
    const loop = !!p.seamless && !start && !end;
    if (mode === 'depth' && loop && travel >= range0 * 0.5) P = travel / Math.max(1, Math.round(travel / range0));
    const ease = getEase(p.heroEase);
    const heroOf = (k, tHand, nPick) => {
      const R = (j) => hash01(9000 + k, seed * 131 + j), pick = Math.round(num(nPick, 1)) - 1;
      return { k, tHand, mHand: motion(tHand), zs: 0.5, asp: aspect, rx: (R(1) * 2 - 1) * tilt * 0.6, ry: (R(2) * 2 - 1) * tilt * 0.6,
        m: M ? mod(pick, M) : -1, pc: mod(pick, PLACEHOLDERS.length) };
    };
    const heroes = [];
    if (start) heroes.push({ ...heroOf(0, hold + zt, p.startHeroImage), phase: 'start' });
    if (end) heroes.push({ ...heroOf(1, D - hold - zt, p.endHeroImage), phase: 'end' });

    // the frame (MotionFast's renderField, its static parts)
    const S = H / REF_H, cx = W / 2, cy = H / 2;
    const persp = st.persp, Wh = W / S / 2, Hh = REF_H / 2;
    const size = Math.max(0.05, num(p.cardSize, 100) / 100);
    const lnWr = Math.log(st.wr) * Math.max(0, num(p.sizeVariety, 100) / 100);
    const dims = (c) => {
      const w0 = st.w * size * Math.exp(c.zs * lnWr);
      if (!custom) return [w0, w0 / c.asp];
      const w = Math.sqrt(((w0 * w0) / st.aspect) * c.asp);
      return [w, w / c.asp];
    };
    const spread = Math.max(0.05, num(p.spread, 100) / 100);
    const hole = clamp(num(p.clearCenter, 0) / 100, 0, 0.95);
    const rad = (st.radius * Math.max(0, num(p.radius, 100))) / 100;
    const shadeK = Math.max(0, num(p.fog, 0)) / 100;
    const near = st.near, far = near + P, fadeLen = st.fade * dk;
    const depthShade = (d) => clamp(st.shade * shadeK * Math.pow(clamp(d / far, 0, 1), st.gamma), 0, 1);
    const depthAlpha = (d) => clamp((far - d) / fadeLen, 0, 1) * clamp((d - near) / (near * 0.4), 0, 1);
    const latNear = st.latNear, latFar = st.latNear + (st.latFar - st.latNear) * dk;
    const latShade = (d) => clamp(st.shade * shadeK * Math.pow(clamp((d - latNear) / Math.max(1, latFar - latNear), 0, 1), st.gamma), 0, 1);
    const X = st.X * spread * (W / H), Y = st.Y * spread;
    const lat = mode === 'lateral' ? DIRS[dirName] : null;

    // per card: its size, its place across (the clear centre pushes it out), its turn; sideways, its depth and its copies'
    // period (MotionFast's latPlace with the static card)
    for (const c of cards) {
      [c.w, c.h] = dims(c);
      let bx = c.bx, by = c.by;
      if (hole > 0) { const r = Math.max(Math.abs(bx), Math.abs(by)) || 1e-6, k = (hole + (1 - hole) * r) / r; bx *= k; by *= k; }
      c.px = bx; c.py = by;
      c.r = rad * Math.min(c.w, c.h);
      c.ang = tiltAngles(c.rx, c.ry);
      if (mode === 'lateral') {
        const [dx] = lat;
        c.D = latNear + c.kz * (latFar - latNear);
        const f = persp / c.D;
        const hA = (dx ? Wh : Hh) / f, hC = (dx ? Hh : Wh) / f;
        const hc = 0.62 * Math.hypot(c.w, c.h);
        c.span = 2 * (hA + hc);
        const nn = Math.floor(travel / c.span);
        c.Pl = nn >= 1 ? travel / nn : (loop && travel > 1 ? travel : c.span);
        c.base = c.a * c.Pl - c.Pl / 2;   // a copy m sits at base + s + m·Pl along the motion
        c.cross = bx * (hC + hc * 0.3) * spread;
      }
    }
    for (const hr of heroes) {
      [hr.w, hr.h] = dims(hr);
      hr.r = rad * Math.min(hr.w, hr.h);
    }

    // the 2D camera over the projected field while a hero zooms: e (0 full frame … 1 one card of the field), Z and F
    const heroPhase = (hr, t) => {
      let he = 1;
      if (hr.phase === 'start' && t < hold + zt) he = t <= hold ? 0 : ease((t - hold) / zt);
      else if (hr.phase === 'end' && t > D - hold - zt) he = t >= D - hold ? 0 : 1 - ease((t - (D - hold - zt)) / zt);
      return clamp01(he);
    };
    const heroPlace = (hr, t) => {
      const m = motion(t);
      if (mode === 'depth') {
        const Dh = clamp((persp * hr.h * S) / (0.34 * Math.min(W, H)), near * 2.5, near + P * 0.6);
        return { x: 0.16 * Wh * Dh / persp, y: -0.08 * Hh * Dh / persp, D: Dh + sign * v * (hr.mHand - m) };
      }
      const along = v * (m - hr.mHand);
      return { x: lat[0] * along, y: lat[1] * along, D: latNear * 0.995 };
    };
    const memo = new Map();
    const camAt = (t) => {
      if (memo.has(t)) return memo.get(t);
      let out = { Z: 1, Fx: cx, Fy: cy, e: 1, hero: null };
      for (const hr of heroes) {
        const he = heroPhase(hr, t);
        if (he >= 1) continue;
        const at = heroPlace(hr, t);
        if (at.D < near * 0.5 || (mode === 'depth' && at.D > far + fadeLen)) continue;
        const f = persp / at.D;
        const hx = cx + at.x * f * S, hy = cy + at.y * f * S;
        const Z0 = 1.003 * Math.max(W / (hr.w * f * S), H / (hr.h * f * S));
        const Z = Math.exp((1 - he) * Math.log(Z0));
        out = { Z, Fx: hx - (he * (hx - cx)) / Z, Fy: hy - (he * (hy - cy)) / Z, e: he, hero: hr, D: at.D, Z0, f };
      }
      if (memo.size > 50000) memo.clear();
      memo.set(t, out);
      return out;
    };
    // a card's opacity once the hero has its say: nothing but the hero at full frame, the cards in front of it fade in over
    // the last part of the pull back
    const heroFade = (cam, d) => {
      if (!cam.hero) return 1;
      if (cam.e <= 0) return 0;
      if (d >= cam.D) return 1;
      const k = clamp((cam.e - 0.55) / 0.45, 0, 1);
      return k * k * (3 - 2 * k);
    };

    // ---- the layers ----
    const L = (H * 0.5) / Math.tan((LENS_FOV * DEG) / 2);
    const fieldScale = L / (persp * S);
    const one = (x) => [{ position: 0, value: n(x), easing: 'Linear' }];
    // a state → the layer's values (null-local: MotionFast's world · S, y down; depth as translateZ). The hero's pan is
    // the camera's lens shift (below): it moves no card.
    const xPct = (x) => (x * S * 100) / W;
    const yPct = (y) => (y * S * 100) / H;
    const zOf = (d) => (persp - d) * S;
    // how far a card (MotionFast's place x, y at depth d, w × h) is off the frame, in frame px (0: on it), as MotionFast's
    // cull measures it (its projected centre ± 0.75 of its diagonal)
    const offOf = (x, y, d, w, h, cam) => {
      const f = persp / d;
      const sx = cx + cam.Z * (cx + x * f * S - cam.Fx), sy = cy + cam.Z * (cy + y * f * S - cam.Fy);
      const r = 0.75 * Math.hypot(w, h) * f * S * cam.Z;
      return Math.max(0, -(sx + r), sx - r - W, -(sy + r), sy - r - H);
    };
    // tolerances: 0.02 frame px in place (0.01 px in depth: ≤ 0.07 px on screen at the near end), 0.002 in opacity, 0.01° in
    // a turn, 5e-5 in Scale X / Y
    // frame px a unit of a track moves the card's farthest corner, at its place (q.mag: frame px a px of the field)
    const pxPer = (name, q) => (name === 'x' ? q.mag * W / 100 : name === 'y' ? q.mag * H / 100 : name === 'z' ? q.mag * 1.5 / S
      : name[0] === 'a' ? q.hw * DEG * q.mag : q.hw * q.mag);
    const zoomWins = heroes.map((hr) => (hr.phase === 'start' ? [hold, Math.min(D, hold + zt)] : [Math.max(0, D - hold - zt), D - hold]));
    let sampleZoom = 0;                     // 0: fitted keys through the zooms; else straight keys at this many points a zoom
    const zooming = (t) => heroes.some((hr) => (hr.phase === 'start' ? t < hold + zt : t > D - hold - zt));
    const TOL = { x: (0.02 * 100) / W, y: (0.02 * 100) / H, z: 0.01, o: 0.002, so: 0.002, ax: 0.01, ay: 0.01, az: 0.01, kx: 5e-5, ky: 5e-5 };
    const magOf = (d, cam) => (cam.Z * persp) / d;
    // a layer: a list of runs ({ a, b, f(t) → { x, y, z, o, so } }) one after another; between two runs it jumps (a Hold key
    // 0.1 ms before the next run starts). Tracks keyed over [fs, fe]
    const tracksOf = (runs, fs, fe, knots, names) => {
      const span = Math.max(0.1, fe - fs);
      const pos = (t) => r6(clamp(((t - fs) / span) * 100, 0, 100));
      const out = {};
      const big = {};
      for (const name of names) {
        const keys = [];
        runs.forEach((R, i) => {
          const g = (t) => R.f(t)[name];
          const a = Math.max(fs, R.a), b = Math.min(fe, R.b);
          const next = runs[i + 1];
          const jumpAt = next ? Math.max(a, b - 1e-4) : b;
          const pcs = [];
          // the tolerance on screen: 0.02 px (a quarter pixel while a hero zooms and the field flies past under it; off the
          // frame half the way to it, so whatever the keys do there stays off it; nothing where the card is hidden),
          // through what a unit of the track moves on screen there
          const slack = name === 'o' || name === 'so' ? null : (t) => {
            const q = R.f(t);
            if (q.o < 1e-9) return Infinity;
            const allowed = Math.max(zooming(t) ? 0.25 : 0.02, q.off / 2);
            return allowed / (TOL[name] * pxPer(name, q));
          };
          if (jumpAt > a + 1e-9) {
            if (!sampleZoom) fitPieces(g, a, jumpAt, knots.concat(R.knots || []), TOL[name], pcs, slack);
            else {
              // a field too dense for fitted keys through the zoom: there, straight keys at `sampleZoom` points a zoom
              const cuts = [a, jumpAt, ...zoomWins.flat()].filter((x) => x >= a && x <= jumpAt).sort((x, y) => x - y);
              for (let k = 0; k + 1 < cuts.length; k += 1) {
                const x0 = cuts[k], x1 = cuts[k + 1];
                if (x1 - x0 < 1e-9) continue;
                if (!zoomWins.some(([w0, w1]) => x0 >= w0 - 1e-9 && x1 <= w1 + 1e-9)) { fitPieces(g, x0, x1, knots.concat(R.knots || []), TOL[name], pcs, slack); continue; }
                const m = Math.max(1, Math.round((sampleZoom * (x1 - x0)) / zt));
                for (let j = 0; j < m; j += 1) { const t = x0 + ((x1 - x0) * j) / m; pcs.push({ t, v: g(t), easing: 'Linear' }); }
              }
            }
          }
          for (const k of pcs) keys.push(k);
          keys.push({ t: jumpAt, v: g(jumpAt), easing: next ? 'Hold' : 'Linear' });
        });
        // values past the track's range ride a ƒx multiplier (value·k)
        const lim = name === 'z' ? 2900 : name === 'x' || name === 'y' ? 190 : Infinity;
        const reach = keys.reduce((m, k) => Math.max(m, Math.abs(k.v)), 0);
        const kMul = Number.isFinite(lim) && reach > lim ? Math.ceil(reach / lim) : 1;
        if (kMul > 1) big[name] = kMul;
        const list = keys.map(({ t, v: val, easing, bezier }) => ({ position: pos(t), value: n(val / kMul), easing, ...(bezier ? { bezier } : {}) }))
          .filter((k, i, arr) => i === 0 || k.position > arr[i - 1].position);
        out[name] = list.every((k) => k.value === list[0].value) ? [{ position: 0, value: list[0].value, easing: 'Linear' }] : list;
      }
      return { tracks: out, big };
    };
    const TRACK = { x: 'xPercent', y: 'yPercent', z: 'translateZ', o: 'opacity', so: 'opacity', ax: 'rotateX', ay: 'rotateY', az: 'rotate', kx: 'scaleX', ky: 'scaleY' };
    // a card's turn is its own (the hero's pan is the lens shift: nothing shears a card); a hero's turns as it zooms (keyed)
    const poseAt = (rx, ry) => {
      const q = tiltPose(rx, ry);
      return { ax: q.rotateX, ay: q.rotateY, az: q.rotate };
    };
    const keysOf = ({ tracks, big }, own) => {
      const propertyKeyframes = {}, fx = {};
      for (const [k, list] of Object.entries(tracks)) {
        if (k === 'o' && own !== 'card') continue;
        if (k === 'so' && own !== 'shade') continue;
        propertyKeyframes[TRACK[k]] = list;
        if (big[k]) fx[TRACK[k]] = { type: 'custom', params: { code: `value*${big[k]}` } };
      }
      return { propertyKeyframes, ...(Object.keys(fx).length ? { propertyKeyframeFx: fx } : {}) };
    };
    const plateColor = (pc) => p[`color${pc + 1}`] || PLACEHOLDERS[pc];
    const fogColor = p.fogColor || '#000000';
    const shades = shadeK > 0;
    // A photo's box: the host covers it with the picture's plate (its pixels shrunk into the frame) at a zoom the editor
    // keeps ≥ 0.1; a card smaller than a tenth of its plate (small cards, large photos) takes a box K× larger and the
    // layer a scale of 1/K (Curved Wall's), so it shows at its own size
    const boxK = (m, w, h) => {
      const md = media[m], known = Number(md?.w) > 0 && Number(md?.h) > 0;
      if (!known) return 1;
      const fit = Math.min(1, W / md.w, H / md.h), z = Math.max((w * S) / (md.w * fit), (h * S) / (md.h * fit));
      return z < 0.12 ? Math.min(10, 0.12 / z) : 1;
    };
    const scaleOf = (c) => {
      const K = c.m >= 0 ? boxK(c.m, c.w, c.h) : 1;
      return K > 1 ? { scale: one(r6(1 / K)) } : {};
    };
    // a card's picture: its photo slot (a cover box of the card, rounded), or a plate (a rounded rect of its fill)
    const pictureOf = (c) => {
      if (!(c.m >= 0)) return { type: 'shape', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r6(c.w * S), shapeHeightPx: r6(c.h * S), shapeFillColor: plateColor(c.pc), borderRadius: r6(c.r * S) };
      const K = boxK(c.m, c.w, c.h);
      return { type: media[c.m].type === 'video' ? 'video' : 'image', media: c.m, box: { w: r6(c.w * S * K), h: r6(c.h * S * K), fit: 'cover', radius: r6(c.r * S * K) } };
    };
    const shadeOf = (c) => ({ type: 'shape', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r6(c.w * S), shapeHeightPx: r6(c.h * S), shapeFillColor: fogColor, borderRadius: r6(c.r * S) });
    const turn = (ang) => ({ rotateX: one(r6(ang.rotateX)), rotateY: one(r6(ang.rotateY)), rotate: one(r6(ang.rotate)) });
    const parent = { keyframeParenting: { parentItemId: 'field', type: 'additive' } };
    const heroKnots = [];
    for (const hr of heroes) {
      const [h0, h1] = hr.phase === 'start' ? [hold, hold + zt] : [D - hold - zt, D - hold];
      heroKnots.push(h0, h1, h0 + 0.55 * (h1 - h0));
      // where the cards in front start to come back (e = 0.55): found on the curve
      const eAt = (t) => heroPhase(hr, t);
      const tq = hr.phase === 'start' ? invert(eAt, 0.55, h0, h1) : invert((t) => -eAt(t), -0.55, h0, h1);
      heroKnots.push(tq);
    }
    const KNOTS = [...PHASES, ...heroKnots];

    const groups = [];                      // per card: its layers ({ key, name, runs, fs, fe }) and how to draw it
    if (mode === 'depth') {
      // q = kz·P − sign·s: the card's depth is near + q mod P; it wraps each time q crosses a whole P
      for (const c of cards) {
        const q0 = c.kz * P, qOf = (t) => q0 - sign * sOf(t);
        const qa = qOf(0), qb = qOf(D);
        const j0 = Math.floor(Math.min(qa, qb) / P), j1 = Math.floor(Math.max(qa, qb) / P);
        const runs = [];
        for (let j = j0; j <= j1; j += 1) {
          // the run where j·P ≤ q < (j + 1)·P, in time
          const sAt = (qv) => sign * (q0 - qv);
          const tA = sign > 0 ? timeOfS(sAt((j + 1) * P)) : timeOfS(sAt(j * P));
          const tB = sign > 0 ? timeOfS(sAt(j * P)) : timeOfS(sAt((j + 1) * P));
          const a = clamp(tA, 0, D), b = clamp(tB, 0, D);
          if (b - a < 1e-7 && !(j0 === j1)) continue;
          const f = (t) => {
            const d = near + (qOf(t) - j * P);
            const cam = camAt(t);
            const o = depthAlpha(d) * heroFade(cam, d);
            return { x: xPct(c.px * X), y: yPct(c.py * Y), z: zOf(d), o, so: o * depthShade(d),
              off: offOf(c.px * X, c.py * Y, d, c.w, c.h, cam), mag: magOf(d, cam), hw: (Math.max(c.w, c.h) * S) / 2 };
          };
          // the fade's corners: near · 1.4 and far − fade (MotionFast's depthAlpha)
          const kn = [near * 1.4, far - fadeLen].map((d) => timeOfS(sign * (q0 - (d - near) - j * P))).filter((t) => t > a && t < b);
          runs.push({ a, b, f, knots: kn });
        }
        runs.sort((x, y) => x.a - y.a);
        groups.push({ c, layers: [{ key: `card[${c.i}]`, name: `Card ${c.i + 1}`, runs, fs: 0, fe: D }] });
      }
    } else {
      // sideways: copy m of a card sits at base + s + m·Pl along the motion and MotionFast draws it while that is within
      // ±span / 2; a layer shows every K-th copy (K·Pl > span: the next one comes in after the last one went out)
      const [dx, dy] = lat;
      const vMax = v;
      for (const c of cards) {
        const gapS = Math.max(1e-6, vMax * 0.004);
        const K = Math.max(1, Math.floor((c.span + gapS) / c.Pl) + 1);
        const mLo = Math.ceil((-c.span / 2 - travel - c.base) / c.Pl - 1e-9), mHi = Math.floor((c.span / 2 - c.base) / c.Pl + 1e-9);
        const copies = [];
        for (let m = mHi; m >= mLo; m -= 1) {
          const at0 = c.base + m * c.Pl;
          const a = travel > 0 ? clamp(timeOfS(-c.span / 2 - at0), 0, D) : 0;
          const b = travel > 0 ? clamp(timeOfS(c.span / 2 - at0), 0, D) : D;
          if (Math.abs(at0 + sOf(a)) > c.span / 2 + 1e-6 && Math.abs(at0 + sOf(b)) > c.span / 2 + 1e-6 && b - a < 1e-9) continue;
          if (travel <= 0 && Math.abs(at0) > c.span / 2) continue;
          const f = (t) => {
            const al = at0 + sOf(t), cam = camAt(t);
            const x = dx * al + (dx ? 0 : c.cross), y = dy * al + (dy ? 0 : c.cross);
            const o = heroFade(cam, c.D);
            return { x: xPct(x), y: yPct(y), z: zOf(c.D), o, so: o * latShade(c.D),
              off: offOf(x, y, c.D, c.w, c.h, cam), mag: magOf(c.D, cam), hw: (Math.max(c.w, c.h) * S) / 2 };
          };
          copies.push({ m, a, b, f });
        }
        const layers = [];
        copies.forEach((cp, idx) => {
          const j = idx % K;
          if (!layers[j]) layers[j] = { key: `card[${c.i}][${j}]`, name: `Card ${c.i + 1}${j ? `.${j + 1}` : ''}`, runs: [] };
          layers[j].runs.push({ a: cp.a, b: cp.b, f: cp.f });
        });
        for (const ly of layers) {
          // between two runs the jump sits halfway between one copy's exit and the next one's entry
          ly.runs.forEach((R, i) => { const nx = ly.runs[i + 1]; if (nx) { const mid = (R.b + nx.a) / 2; R.b = mid; nx.a = mid; } });
          ly.fs = Math.max(0, Math.floor(ly.runs[0].a * 1e4) / 1e4);
          ly.fe = Math.min(D, Math.ceil(ly.runs[ly.runs.length - 1].b * 1e4) / 1e4);
          if (ly.fe - ly.fs < 0.1) { if (ly.fs + 0.1 <= D) ly.fe = ly.fs + 0.1; else ly.fs = Math.max(0, ly.fe - 0.1); }
        }
        groups.push({ c, layers });
      }
    }

    // the layer budget: the field null, the camera, the heroes' layers; the rest for the cards (and their shades)
    const heroLayerCount = heroes.length * 2 * (shades ? 2 : 1);
    const budget = MAX_LAYERS - 2 - heroLayerCount;
    const per = shades ? 2 : 1;
    let need = groups.reduce((m, g) => m + g.layers.length * per, 0);
    if (need > budget) {
      // the farthest cards' layers go first (the smallest on screen)
      const order = groups.flatMap((g) => g.layers.map((ly) => ({ g, ly, d: mode === 'depth' ? -g.c.kz : g.c.D })))
        .sort((A, B) => B.d - A.d);
      let dropped = 0;
      for (const o of order) {
        if (need <= budget) break;
        o.g.layers = o.g.layers.filter((x) => x !== o.ly);
        need -= per; dropped += 1;
      }
      warnings.push(`The field shows more cards at once than a template holds (${budget} card layers${shades ? ', a card and its shade each' : ''}): ${dropped} of the farthest card ${mode === 'depth' ? 'layers are' : 'copies are'} left out.`);
    }

    const layers = [{ key: 'field', type: 'null', name: 'Field', freeStart: 0, trimEnd: r4(D), propertyKeyframes: { scale: one(r6(fieldScale)) } }];
    const NAMES = ['x', 'y', 'z', 'o', ...(shades ? ['so'] : [])];
    const turnOf = (ang) => turn(ang);
    // A dense field with heroes: the cards' eased start and stop around a zoom take fitted keys a card. A few cards' keys
    // estimate the total; past KEY_BUDGET the zooms are keyed by straight keys at as many points a card as the budget
    // allows (a warning says so).
    if (heroes.length) {
      const all = groups.flatMap((g) => g.layers);
      const probe = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / 6)) === 0).slice(0, 6);
      let keysIn = 0;
      for (const ly of probe) {
        const tr = tracksOf(ly.runs, r4(ly.fs), r4(ly.fe), KNOTS, NAMES);
        for (const list of Object.values(tr.tracks)) keysIn += list.length;
      }
      const projected = (keysIn / Math.max(1, probe.length)) * all.length * (shades ? 2 : 1);
      if (projected > KEY_BUDGET) {
        sampleZoom = Math.max(4, Math.floor((KEY_BUDGET * 0.8) / (all.length * (shades ? 2 : 1) * NAMES.length * zoomWins.length)));
        warnings.push(`The field is dense for the full-frame zoom: through the zoom each card is keyed at ${sampleZoom} points (cards may sit a few px off MotionFast's while it runs).`);
      }
    }
    for (const g of groups) {
      for (const ly of g.layers) {
        const fs = r4(ly.fs), fe = r4(ly.fe);
        const tr = tracksOf(ly.runs, fs, fe, KNOTS, NAMES);
        const span = r4(Math.max(0.1, fe - fs));
        const common = { freeStart: fs, trimEnd: span, ...parent };
        const card = keysOf(tr, 'card');
        layers.push({ key: ly.key, name: ly.name, ...pictureOf(g.c), ...common, ...card,
          propertyKeyframes: { ...card.propertyKeyframes, ...turnOf(g.c.ang), ...scaleOf(g.c) } });
        if (shades) {
          const sh = keysOf(tr, 'shade');
          layers.push({ key: `shade${ly.key.slice(4)}`, name: `${ly.name} shade`, ...shadeOf(g.c), ...common, ...sh,
            propertyKeyframes: { ...sh.propertyKeyframes, ...turnOf(g.c.ang) } });
        }
      }
    }
    // the answer stays under the 4 MB a script may hand back: past HARD_KEYS the farthest cards go (a warning says so)
    const keyCount = (ly) => Object.values(ly.propertyKeyframes || {}).reduce((m, k) => m + k.length, 0);
    let total = layers.reduce((m, ly) => m + keyCount(ly), 0);
    if (total > HARD_KEYS) {
      const far = groups.map((g) => ({ g, d: mode === 'depth' ? -g.c.kz : g.c.D })).sort((A, B) => B.d - A.d);
      let gone = 0;
      for (const { g } of far) {
        if (total <= HARD_KEYS) break;
        for (const ly of g.layers) {
          for (const key of [ly.key, `shade${ly.key.slice(4)}`]) {
            const at = layers.findIndex((x) => x.key === key);
            if (at >= 0) { total -= keyCount(layers[at]); layers.splice(at, 1); }
          }
          gone += 1;
        }
      }
      warnings.push(`The field holds too many keyed cards for one template: the ${gone} farthest card layers are left out.`);
    }

    // the heroes: one card each, the whole clip (a card of the field outside its zoom), its zoom on a layer of its own
    const FW = W, FH = H;
    for (const hr of heroes) {
      const [z0t, z1t] = hr.phase === 'start' ? [0, Math.min(D, hold + zt)] : [Math.max(0, D - hold - zt), D];
      const plate = plateColor(hr.pc);
      const box0 = { w: r6(hr.w * S), h: r6(hr.h * S), fit: 'cover', radius: r6(hr.r * S) };
      const svg = (fillc) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(box0.w)}" height="${Math.round(box0.h)}"><rect width="100%" height="100%" fill="${fillc}"/></svg>`)}`;
      const mm = hr.m >= 0 ? media[hr.m] : null;
      const pic = mm ? { type: mm.type === 'video' ? 'video' : 'image', media: hr.m } : { type: 'image', src: svg(plate) };
      // a photo's box K× larger where its card is under a tenth of its plate (boxK), the layer at 1/K; its plates (SVG) as they are
      const K = mm ? boxK(hr.m, hr.w, hr.h) : 1;
      const box = K > 1 ? { w: r6(hr.w * S * K), h: r6(hr.h * S * K), fit: 'cover', radius: r6(hr.r * S * K) } : box0;
      // the picture's plate as the renderer draws it, and the host's cover zoom of the card (scriptAssembler fitBox)
      const known = !!(mm && Number(mm.w) > 0 && Number(mm.h) > 0);
      const nw = known ? Number(mm.w) : Math.round(box0.w), nh = known ? Number(mm.h) : Math.round(box0.h);
      const kk = Math.min(1, FW / nw, FH / nh);
      const hw = known ? nw : box.w, hh = known ? nh : box.h, hk = Math.min(1, FW / hw, FH / hh);
      const pw = nw * kk, ph = nh * kk, zc = Math.max(box.w / (hw * hk), box.h / (hh * hk));
      const sk = Math.min(1, FW / Math.round(box0.w), FH / Math.round(box0.h));
      const spw = Math.round(box0.w) * sk, sph = Math.round(box0.h) * sk, szc = Math.max(box0.w / (box0.w * Math.min(1, FW / box0.w, FH / box0.h)), box0.h / (box0.h * Math.min(1, FW / box0.w, FH / box0.h)));
      const w0 = FW / (1.003 * Math.max(FW / (hr.w * S), FH / (hr.h * S))), h0 = FH / (1.003 * Math.max(FW / (hr.w * S), FH / (hr.h * S)));
      const state = (t) => {
        const he = heroPhase(hr, t), at = heroPlace(hr, t), cam = camAt(t);
        let o = 1, sh;
        if (mode === 'depth') { o = he < 1 ? 1 : depthAlpha(at.D); sh = depthShade(at.D); } else sh = latShade(at.D);
        if (at.D < near * 0.5 || (mode === 'depth' && at.D > far + fadeLen)) o = 0;
        if (he >= 1 && cam.hero && cam.e <= 0) o = 0;
        return { x: xPct(at.x), y: yPct(at.y), z: zOf(at.D), o, so: o * sh * he, ...poseAt(hr.rx * he, hr.ry * he),
          off: he < 1 ? 0 : offOf(at.x, at.y, at.D, hr.w, hr.h, cam), mag: magOf(at.D, cam), hw: (Math.max(hr.w, hr.h) * S) / 2 };
      };
      const keyOf = `hero[${hr.k}]`, nameOf = hr.phase === 'start' ? 'Start picture' : 'End picture';
      // outside its zoom: a card of the field (its own turn)
      const outside = hr.phase === 'start' ? [[z1t, D]] : [[0, z0t]];
      for (const [a, b] of outside) {
        if (b - a < 1e-6) continue;
        const tr = tracksOf([{ a, b, f: state }], r4(a), r4(b), KNOTS, NAMES);
        const common = { freeStart: r4(a), trimEnd: r4(Math.max(0.1, r4(b) - r4(a))), track: keyOf, ...parent };
        const ang = tiltAngles(hr.rx, hr.ry);
        const card = keysOf(tr, 'card');
        layers.push({ key: keyOf, name: nameOf, ...pic, box, ...common, ...card,
          propertyKeyframes: { ...card.propertyKeyframes, ...turnOf(ang), ...(K > 1 ? { scale: one(r6(1 / K)) } : {}) } });
        if (shades) {
          const sh = keysOf(tr, 'shade');
          layers.push({ key: `heroShade[${hr.k}]`, name: `${nameOf} shade`, type: 'image', src: svg(fogColor), box: box0, ...common, track: `heroShade[${hr.k}]`, ...sh,
            propertyKeyframes: { ...sh.propertyKeyframes, ...turnOf(ang) } });
        }
      }
      // its zoom: the window grows from the frame (w0 × h0) to the card, the corners and the turn from 0 to its own (keyed)
      const fs = r4(z0t), fe = r4(z1t), span = r4(Math.max(0.1, fe - fs));
      const tr = tracksOf([{ a: fs, b: fe, f: state }], fs, fe, KNOTS, [...NAMES, 'ax', 'ay', 'az']);
      const win = (t) => { const e = heroPhase(hr, t); return { Wd: w0 + (hr.w * S - w0) * e, Hd: h0 + (hr.h * S - h0) * e, e }; };
      const zoomTracks = (pwx, phx, zcx) => {
        const kx = (t) => win(t).Wd / pwx, ky = (t) => win(t).Hd / phx;
        const fitT = (g, tol) => { const pcs = []; fitPieces(g, fs, fe, KNOTS, tol, pcs); pcs.push({ t: fe, v: g(fe), easing: 'Linear' }); return pcs; };
        const toKeys = (pcs) => {
          const list = pcs.map(({ t, v: val, easing, bezier }) => ({ position: r6(clamp(((t - fs) / span) * 100, 0, 100)), value: n(val), easing, ...(bezier ? { bezier } : {}) }))
            .filter((k, i, arr) => i === 0 || k.position > arr[i - 1].position);
          return list.every((k) => k.value === list[0].value) ? [{ position: 0, value: list[0].value, easing: 'Linear' }] : list;
        };
        const steps = Math.max(2, Math.ceil((fe - fs) * 30));
        const path = [];
        for (let j = 0; j <= steps; j += 1) {
          const t = fs + ((fe - fs) * j) / steps, { Wd, Hd, e } = win(t), rr = hr.r * S * e;
          path.push({ position: r6(clamp(((t - fs) / span) * 100, 0, 100)), value: JSON.stringify(roundRect8(clamp(rr / Wd, 0, 0.5), clamp(rr / Hd, 0, 0.5))), easing: 'Linear' });
        }
        return {
          scale: toKeys(fitT((t) => Math.max(kx(t), ky(t)) / zcx, 1e-5)),
          'msk:m1:w': toKeys(fitT((t) => (100 * kx(t)) / Math.max(kx(t), ky(t)), 1e-4)),
          'msk:m1:h': toKeys(fitT((t) => (100 * ky(t)) / Math.max(kx(t), ky(t)), 1e-4)),
          'msk:m1:path': path,
        };
      };
      const maskOf = (pwx, phx, zcx, bx) => [{ id: 'layerMask', eid: 'box-mask', enabled: true, params: { mskAmount: 100, mskQuality: 0 },
        masks: [{ mid: 'm1', name: 'Box', mode: 'add', enabled: true, inverted: false, path: { points: roundRect8(0, 0), closed: true },
          x: 0, y: 0, w: r6((100 * bx.w) / (pwx * zcx)), h: r6((100 * bx.h) / (phx * zcx)), rot: 0, feather: 0, expand: 0, opacity: 100, grow: 0 }] }];
      const common = { freeStart: fs, trimEnd: span, ...parent };
      const card = keysOf(tr, 'card');
      layers.push({ key: `${keyOf}.zoom`, name: `${nameOf} (full frame)`, ...pic, box, track: keyOf, ...common, ...card,
        propertyKeyframes: { ...card.propertyKeyframes, ...zoomTracks(pw, ph, zc) }, layerEffects: maskOf(pw, ph, zc, box) });
      if (shades) {
        const sh = keysOf(tr, 'shade');
        layers.push({ key: `heroShade[${hr.k}].zoom`, name: `${nameOf} shade (full frame)`, type: 'image', src: svg(fogColor), box: box0, track: `heroShade[${hr.k}]`, ...common, ...sh,
          propertyKeyframes: { ...sh.propertyKeyframes, ...zoomTracks(spw, sph, szc) }, layerEffects: maskOf(spw, sph, szc, box0) });
      }
    }

    // the camera: MotionFast's eye (camZoom persp·S / L), times the hero's zoom Z; the hero's pan Z·(C − F) is its lens
    // shift (camShiftX / Y, % of the frame: the frame slides by Z·(F − C)), fitted within a hundredth of a pixel
    const base = (persp * S) / L;
    const camTrack = (g, tol, rest) => {
      const pcs = [];
      fitPieces(g, 0, D, KNOTS, tol, pcs);
      pcs.push({ t: D, v: g(D), easing: 'Linear' });
      const list = pcs.map(({ t, v: val, easing, bezier }) => ({ position: r6(clamp((t / D) * 100, 0, 100)), value: n(val), easing, ...(bezier ? { bezier } : {}) }))
        .filter((k, i, arr) => i === 0 || k.position > arr[i - 1].position);
      return list.every((k) => k.value === list[0].value) ? one(rest) : list;
    };
    const camKeys = { camZoom: one(r6(base)) };
    if (heroes.length) {
      camKeys.camZoom = camTrack((t) => camAt(t).Z * base, 1e-5 * base, r6(base));
      camKeys.camShiftX = camTrack((t) => { const c = camAt(t); return (100 * c.Z * (c.Fx - cx)) / W; }, (100 * 0.01) / W, 0);
      camKeys.camShiftY = camTrack((t) => { const c = camAt(t); return (100 * c.Z * (c.Fy - cy)) / H; }, (100 * 0.01) / H, 0);
    }
    layers.push({ key: 'camera', type: 'camera', name: 'Camera', freeStart: 0, trimEnd: r4(D), propertyKeyframes: camKeys });
    return { duration: D, layers, warnings };
  },
};
