// Curved Wall (MotionFast `curved-wall`): an unbounded grid of pictures on the INSIDE of a curved surface, drifting one
// way. Mosaic (a fine sphere drifting up), Panorama (a wide sphere drifting sideways), Barrel (a lying cylinder drifting
// up); shape, bulge, card size, gap, direction and speed relative to the style; optional heroes open on / end on one
// picture of the grid filling the frame.
//
// Built from ordinary layers in real 3D, filmed by the sequence's own camera, as Dive: MotionFast projects the wall
// through a pinhole of focal `persp` (the wall's centre at depth persp); a Field null scaled L / (persp·S) holds every card
// at its MotionFast place × S and the camera's camZoom persp·S / L films it from MotionFast's eye. MotionFast itself draws
// each card as a FLAT tile at its surface point, turned to the surface (surf(): its right and down axes), so a turned layer
// is that tile exactly; its place and turn follow the drift (fitted keys within a twentieth of a pixel).
//
// A card is a cell (i, j) of the grid; its picture is the cell's place in MotionFast's shuffled 16 × 16 block. A layer
// shows one picture and carries one cell after another (Tiled Gallery's reuse): cells come in and go out as the wall
// drifts, so the layers follow the cards on screen at one moment, per picture. Between two cells a layer jumps while both
// are hidden (a Hold key).
//
// The heroes: MotionFast films the projected wall through a 2D camera X = C + Z·(s − F) while one card zooms from the
// frame to its slot. Z is the camera's camZoom; the pan Z·(C − F) is a sideways shift of each card ∝ its depth (exact for a
// card facing the camera; on a turned card a shear no layer draws: the nearest turn and Scale X / Y, as Dive). The hero
// card is drawn over the wall: its layer sits nearer the eye on its own ray, shrunk by as much (the same picture), so the
// editor's depth order puts it in front.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/curvedWall.js).
const REF_H = 1080;
const LENS_FOV = 28;                      // the editor's camera (projectCamera.js CAMERA_FOV)
const MAX_LAYERS = 400;                   // a template's layers (scriptGuest.js SCRIPT_LIMITS.layers)
const PLATES = ['#4b4c55', '#6c6e79', '#5a5c66', '#80828e', '#51535c', '#747682', '#62646f', '#8a8c98', '#474850', '#686a75'];
const STYLES = {
  mosaic: { cardW: 114.44, cardH: 66.25, gap: 54.5, kx: 1 / 1750, ky: 1 / 1750, persp: 1836.9, dir: 'up', speed: 48.2 },
  panorama: { cardW: 202.25, cardH: 113.5, gap: 54, kx: 1 / 1153, ky: 1 / 1153, persp: 1340.5, dir: 'left', speed: 102.3 },
  barrel: { cardW: 230.5, cardH: 127.5, gap: 51, kx: 0, ky: 1 / 1200, persp: 1421.25, dir: 'up', speed: 71.2 },
};
const CARD_SHAPES = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '3:4': 3 / 4, '9:16': 9 / 16 };
const DIRS = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] };
const EASE_OPTIONS = [
  ['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'],
  ['expo', 'Expo'], ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'],
  ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out'],
].map(([value, label]) => ({ value, label }));

const fields = [
  { type: 'group', key: 'gMedia', label: 'Media' },
  { key: 'media', type: 'media', label: 'Images / videos', slots: { from: 'media', max: 64 }, accept: 'media', ifFewer: 'reuse' },
  { type: 'group', key: 'gWall', label: 'Wall' },
  { key: 'style', type: 'select', label: 'Style', default: 'mosaic', options: [{ value: 'mosaic', label: 'Mosaic' }, { value: 'panorama', label: 'Panorama' }, { value: 'barrel', label: 'Barrel' }] },
  { key: 'shape', type: 'select', label: 'Shape', default: 'style', options: [
    { value: 'style', label: 'Style default' }, { value: 'sphere', label: 'Sphere' }, { value: 'barrel', label: 'Barrel' }, { value: 'tower', label: 'Tower' },
  ] },
  { key: 'bulge', type: 'range', label: 'Bulge', default: 100, min: 0, max: 200, step: 1, suffix: '%' },
  { key: 'cardSize', type: 'range', label: 'Card size', default: 100, min: 40, max: 300, step: 1, suffix: '%' },
  { key: 'cardShape', type: 'select', label: 'Card shape', default: 'style', options: [
    { value: 'style', label: 'Style default' }, { value: '16:9', label: '16:9' }, { value: '4:3', label: '4:3' },
    { value: '1:1', label: 'Square' }, { value: '3:4', label: '3:4 portrait' }, { value: '9:16', label: '9:16 portrait' },
  ] },
  { key: 'gap', type: 'range', label: 'Gap', default: 100, min: 0, max: 300, step: 1, suffix: '%' },
  { key: 'radius', type: 'range', label: 'Corner radius', default: 6, min: 0, max: 60, step: 1 },
  { type: 'group', key: 'gMotion', label: 'Motion' },
  { key: 'direction', type: 'select', label: 'Direction', default: 'auto', options: [
    { value: 'auto', label: 'Style default' }, { value: 'up', label: 'Up' }, { value: 'down', label: 'Down' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' },
  ] },
  { key: 'speed', type: 'range', label: 'Speed', default: 100, min: 0, max: 400, step: 1, suffix: '%' },
  { key: 'duration', type: 'range', label: 'Duration', default: 10, min: 2, max: 60, step: 0.1, suffix: 's' },
  { type: 'group', key: 'gHero', label: 'Hero' },
  { key: 'startHero', type: 'switch', label: 'Start from full frame', default: false },
  { key: 'startHeroImage', type: 'range', label: 'Start picture #', default: 1, min: 1, max: 30, step: 1, showIf: { key: 'startHero', equals: true } },
  { key: 'endHero', type: 'switch', label: 'End on full frame', default: false },
  { key: 'endHeroImage', type: 'range', label: 'End picture #', default: 1, min: 1, max: 30, step: 1, showIf: { key: 'endHero', equals: true } },
  { key: 'heroHold', type: 'range', label: 'Full-frame hold', default: 0.8, min: 0, max: 5, step: 0.05, suffix: 's' },
  { key: 'heroTime', type: 'range', label: 'Zoom time', default: 1.8, min: 0.3, max: 5, step: 0.05, suffix: 's' },
  { key: 'heroEase', type: 'select', label: 'Zoom easing', default: 'natural', options: EASE_OPTIONS },
];

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = (v) => clamp(v, 0, 1);
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const DEG = Math.PI / 180;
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

// MotionFast's picture per cell: a shuffled 16 × 16 block tiled over the grid (curvedWall.js pictureBlock, verbatim)
const BLOCK = 16;
function pictureBlock(M) {
  const cells = new Int16Array(BLOCK * BLOCK).fill(-1);
  if (M <= 1) return cells.fill(0);
  if (M < 5) { const k = M === 4 ? 2 : 1; for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) cells[j * BLOCK + i] = (i + j * k) % M; return cells; }
  let s = 1234567;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const used = new Float64Array(M);
  const at = (i, j) => cells[((j + BLOCK) % BLOCK) * BLOCK + ((i + BLOCK) % BLOCK)];
  for (let j = 0; j < BLOCK; j++) {
    for (let i = 0; i < BLOCK; i++) {
      let best = 0, bestScore = Infinity;
      for (let m = 0; m < M; m++) {
        let score = used[m] * 4 + rnd();
        for (let dj = -2; dj <= 2; dj++) {
          for (let di = -2; di <= 2; di++) {
            if ((!di && !dj) || at(i + di, j + dj) !== m) continue;
            score += Math.max(Math.abs(di), Math.abs(dj)) === 1 ? 1e6 : 40;
          }
        }
        if (score < bestScore) { bestScore = score; best = m; }
      }
      cells[j * BLOCK + i] = best;
      used[best]++;
    }
  }
  return cells;
}
// MotionFast's surface point and frame at arc coordinates (u across, v down), verbatim
function surf(u, v, kx, ky) {
  const b = ky * v, a = kx * u;
  const sb = Math.sin(b), cb = Math.cos(b), sa = Math.sin(a), ca = Math.cos(a);
  const ev = ky ? (1 - cb) / ky : 0;
  return {
    x: (kx ? sa / kx : u) - ev * sa,
    y: ky ? sb / ky : v,
    z: (kx ? (1 - ca) / kx : 0) + ev * ca,
    ex: [ca, 0, sa],
    ey: [-sb * sa, cb, sb * ca],
    ez: [-sa * cb, -sb, ca * cb],
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// A card's frame in MotionFast's axes (right ex, down ey; y down, z toward the viewer) as the editor's turn (y up: right
// r1, up r2): the Euler XYZ angles of [r1 r2 r1×r2], negated (keyframeParenting.js ownPrs). While a hero zooms,
// MotionFast's pan shifts the field ∝ depth, a shear along z (r' = r − r_z·(gx, gy, 0)) no layer draws: the nearest
// orthonormal pair (symmetric about the sheared axes), their lengths as Scale X / Y (Dive's tiltPose).
function poseFrom(exv, eyv, gx = 0, gy = 0) {
  let r1 = [exv[0], -exv[1], exv[2]], r2 = [-eyv[0], eyv[1], -eyv[2]];
  let kx = 1, ky = 1;
  if (gx || gy) {
    r1 = [r1[0] - r1[2] * gx, r1[1] - r1[2] * gy, r1[2]];
    r2 = [r2[0] - r2[2] * gx, r2[1] - r2[2] * gy, r2[2]];
    kx = Math.hypot(...r1); ky = Math.hypot(...r2);
    const u1 = r1.map((x) => x / kx), u2 = r2.map((x) => x / ky);
    const pp = u1.map((x, i) => x + u2[i]), qq = u1.map((x, i) => x - u2[i]);
    const lp = Math.hypot(...pp), lq = Math.hypot(...qq);
    const Av = pp.map((x) => x / lp), Bv = qq.map((x) => x / lq);
    r1 = Av.map((x, i) => (x + Bv[i]) / Math.SQRT2); r2 = Av.map((x, i) => (x - Bv[i]) / Math.SQRT2);
  }
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const m02 = clamp(r3[0], -1, 1);
  const eY = Math.asin(m02);
  let eX, eZ;
  if (Math.abs(m02) < 0.9999999) { eX = Math.atan2(-r3[1], r3[2]); eZ = Math.atan2(-r2[0], r1[0]); } else { eX = Math.atan2(r2[2], r2[1]); eZ = 0; }
  return { ax: -eX / DEG, ay: -eY / DEG, az: -eZ / DEG, kx, ky };
}

export default {
  id: 'curved-wall',
  name: 'Curved Wall',
  category: 'Carousels',
  v: 1,
  fields,
  build({ settings: p, media, frame }) {
    const { W, H } = frame;
    const warnings = [];
    const st = STYLES[p.style] || STYLES.mosaic;
    const M = media.length;

    // ── MotionFast's plan (buildPlan / geometry) ──
    const shape = p.shape === 'sphere' || p.shape === 'barrel' || p.shape === 'tower' ? p.shape : (st.kx ? 'sphere' : 'barrel');
    const aspect = CARD_SHAPES[p.cardShape] || st.cardW / st.cardH;
    const k0 = (Math.max(st.kx, st.ky) * Math.max(0, num(p.bulge, 100))) / 100;
    const size = Math.max(0.05, num(p.cardSize, 100) / 100);
    const area = st.cardW * st.cardH * size * size;
    const w = Math.sqrt(area * aspect), h = Math.sqrt(area / aspect);
    const gp = (st.gap * Math.max(0, num(p.gap, 100))) / 100;
    const kx = shape === 'barrel' ? 0 : k0, ky = shape === 'tower' ? 0 : k0;
    const pU = w + gp, pV = h + gp, radius = Math.max(0, num(p.radius, 6));
    const hold = Math.max(0, num(p.heroHold, 0.8)), zt = Math.max(0.05, num(p.heroTime, 1.8));
    const start = !!p.startHero, end = !!p.endHero;
    const D = r6(Math.max(Math.max(0.5, num(p.duration, 10)), (start ? hold + zt : 0) + (end ? hold + zt : 0) + 0.4));
    const a0 = start ? hold : 0, rr0 = start ? zt : 0, rr1 = end ? zt : 0, b0 = D - (end ? hold : 0) - rr1;
    const motion = (t) => {
      if (t <= a0) return 0;
      let m = 0;
      if (rr0 > 0) { const x = Math.min(1, (t - a0) / rr0); m = rr0 * rampIn(x); if (x < 1) return m; }
      m += Math.max(0, Math.min(t, b0) - (a0 + rr0));
      if (t <= b0 || rr1 <= 0) return m;
      const x = Math.min(1, (t - b0) / rr1);
      return m + rr1 * (x - rampIn(x));
    };
    const dir = DIRS[p.direction] || DIRS[st.dir];
    let v = ((st.speed * Math.max(0, num(p.speed, 100))) / 100) / (dir[0] ? pU : pV);
    const mEnd = motion(D);
    let phase = 0;
    if (start && end && v > 0 && mEnd > 0) v = Math.max(1, Math.round(v * mEnd)) / mEnd;
    else if (end && !start) { const rem = (((v * mEnd) % 1) + 1) % 1; phase = rem > 0.5 ? 1 - rem : -rem; }
    const cells = (t) => v * motion(t) + phase;
    const heroImg = (nn) => (M ? (((Math.round(num(nn, 1)) - 1) % M) + M) % M : 0);
    const startCell = start ? { i: 0, j: 0, m: heroImg(p.startHeroImage) } : null;
    let endCell = null;
    if (end) {
      const c = Math.round(cells(D));
      let i = dir[0] * c, j = dir[1] * c;
      if (startCell && i === startCell.i && j === startCell.j) { i += dir[0]; j += dir[1]; }
      endCell = { i, j, m: heroImg(p.endHeroImage) };
    }
    const block = pictureBlock(M || PLATES.length);
    const mediaAt = (i, j) => {
      if (startCell && i === startCell.i && j === startCell.j) return startCell.m;
      if (endCell && i === endCell.i && j === endCell.j) return endCell.m;
      return block[(((j % BLOCK) + BLOCK) % BLOCK) * BLOCK + (((i % BLOCK) + BLOCK) % BLOCK)];
    };
    const ease = getEase(p.heroEase);

    // ── MotionFast's frame (renderWall) ──
    const S = H / REF_H, cx = W / 2, cy = H / 2, persp = st.persp;
    const Wh = W / S / 2, Hh = REF_H / 2;
    const Umax = Math.min(1.5 * Wh + 2 * pU, kx ? 1.9 / kx : Infinity) / pU;
    const Vmax = Math.min(1.5 * Hh + 2 * pV, ky ? 1.9 / ky : Infinity) / pV;
    const reach = 0.75 * Math.hypot(w, h);
    // the grid offset and the hero's 2D camera at time t (e: 0 full frame … 1 back on the wall)
    const camMemo = new Map();
    const camAt = (t) => {
      let o = camMemo.get(t);
      if (o) return o;
      const c = cells(t), Su = dir[0] * c, Sv = dir[1] * c;
      let heroCell = null, e = 1;
      if (start && t < hold + zt) { heroCell = startCell; e = t <= hold ? 0 : ease((t - hold) / zt); } else if (end && t > D - hold - zt) { heroCell = endCell; e = t >= D - hold ? 0 : 1 - ease((t - (D - hold - zt)) / zt); }
      e = clamp01(e);
      if (e >= 1) heroCell = null;
      let Z = 1, Fx = cx, Fy = cy, hero = null;
      if (heroCell) {
        const g = surf((heroCell.i - Su) * pU, (heroCell.j - Sv) * pV, kx, ky);
        const f = persp / Math.max(1, persp - g.z);
        const hx = cx + g.x * f * S, hy = cy + g.y * f * S;
        const Z0 = 1.003 * Math.max(W / (w * f * S), H / (h * f * S));
        const w0 = W / (Z0 * f * S), h0 = H / (Z0 * f * S);
        Z = Math.exp((1 - e) * Math.log(Z0));
        Fx = hx - (e * (hx - cx)) / Z; Fy = hy - (e * (hy - cy)) / Z;
        const hex = norm3(lerp3([1, 0, 0], g.ex, e));
        let hey = lerp3([0, 1, 0], g.ey, e);
        const dd = hey[0] * hex[0] + hey[1] * hex[1] + hey[2] * hex[2];
        hey = norm3([hey[0] - dd * hex[0], hey[1] - dd * hex[1], hey[2] - dd * hex[2]]);
        hero = { P: [g.x, g.y, g.z], ex: hex, ey: hey, w: lerp(w0, w, e), h: lerp(h0, h, e), r: radius * e, f };
      }
      o = { Su, Sv, e, heroCell, hero, Z, Fx, Fy };
      if (camMemo.size > 100000) camMemo.clear();
      camMemo.set(t, o);
      return o;
    };
    // a wall card (cell i, j) at time t: where it is and whether MotionFast draws it
    const wallAt = (i, j, t) => {
      const cam = camAt(t);
      const du = i - cam.Su, dv = j - cam.Sv;
      const g = surf(du * pU, dv * pV, kx, ky);
      const d = persp - g.z;
      let show = cam.e > 0 && du >= -Umax && du <= Umax && dv >= -Vmax && dv <= Vmax && d >= 60
        && !(cam.hero && i === cam.heroCell.i && j === cam.heroCell.j)
        && -g.ez[0] * g.x - g.ez[1] * g.y + g.ez[2] * d > 0;
      const f = persp / Math.max(1e-3, d);
      const sx = cx + cam.Z * (cx + g.x * f * S - cam.Fx), sy = cy + cam.Z * (cy + g.y * f * S - cam.Fy);
      const rad = reach * f * S * cam.Z;
      if (sx < -rad || sx > W + rad || sy < -rad || sy > H + rad) show = false;
      return { g, d, f, cam, show, off: Math.max(0, -(sx + rad), sx - rad - W, -(sy + rad), sy - rad - H) };
    };

    // ── the layers' values (null-local: MotionFast's world · S, y down; depth as translateZ) ──
    const L = (H * 0.5) / Math.tan((LENS_FOV * DEG) / 2);
    const one = (x) => [{ position: 0, value: n(x), easing: 'Linear' }];
    const posed = start || end;
    const xPct = (x, dd, cam) => ((x + ((cx - cam.Fx) * dd) / (persp * S)) * S * 100) / W;
    const yPct = (y, dd, cam) => ((y + ((cy - cam.Fy) * dd) / (persp * S)) * S * 100) / H;
    const shearOf = (cam) => (cam.hero ? [(cx - cam.Fx) / (persp * S), -(cy - cam.Fy) / (persp * S)] : [0, 0]);
    const hwCard = (Math.max(w, h) * S) / 2;
    const wallState = (i, j) => (t) => {
      const s = wallAt(i, j, t), [gx, gy] = shearOf(s.cam);
      return { x: xPct(s.g.x, s.d, s.cam), y: yPct(s.g.y, s.d, s.cam), z: s.g.z * S, ...poseFrom(s.g.ex, s.g.ey, gx, gy), o: s.show ? 1 : 0,
        show: s.show, off: s.off, mag: (s.cam.Z * persp) / Math.max(1e-3, s.d), hw: hwCard, zooming: !!s.cam.hero };
    };
    // frame px a unit of a track moves the card's far corner (q.mag: frame px a px of the field)
    const pxPer = (name, q) => (name === 'x' ? (q.mag * W) / 100 : name === 'y' ? (q.mag * H) / 100 : name === 'z' ? (q.mag * 1.5) / S
      : name[0] === 'a' ? q.hw * DEG * q.mag : name === 'sw' || name === 'sh' || name === 'sr' ? q.mag / 2
        : name === 'mw' ? (q.sw * q.mag) / 200 : name === 'mh' ? (q.sh * q.mag) / 200 : q.hw * q.mag);
    // tolerance on screen: 0.05 px (a quarter pixel while a hero zooms and the wall flies past under it; off the frame half
    // the way to it; nothing while hidden)
    let TQ = 1;
    const slackOf = (name) => (q) => {
      if (name === 'o') return 0.002;
      if (!q || !q.show) return Infinity;
      return (Math.max(q.zooming ? (q.hero ? 0.1 : 0.25) : 0.05, q.off / 2) * TQ) / pxPer(name, q);
    };
    const PHASES = [a0, a0 + rr0, b0, b0 + rr1].filter((x) => x > 0 && x < D);
    // a track over runs { a, b, f } one after another (a jump between two: a Hold key 0.1 ms before)
    const keysOn = (runs, fs, fe, get, slack, knots) => {
      const span = Math.max(0.1, fe - fs);
      const pos = (t) => r6(clamp(((t - fs) / span) * 100, 0, 100));
      const keys = [];
      runs.forEach((R, idx) => {
        const g = (t) => get(R.f(t));
        const a = Math.max(fs, R.a), b = Math.min(fe, R.b);
        const next = runs[idx + 1];
        const jumpAt = next ? Math.max(a, b - 1e-4) : b;
        if (jumpAt > a + 1e-9) fitPieces(g, a, jumpAt, knots, 1, keys, (t) => slack(R.f(t)));
        keys.push({ t: jumpAt, v: g(jumpAt), easing: next ? 'Hold' : 'Linear' });
      });
      for (let j = keys.length - 2; j >= 1; j -= 1) {
        const P0 = keys[j - 1], P1 = keys[j], P2 = keys[j + 1];
        if (P0.easing !== 'Linear' || P1.easing !== 'Linear' || !(P2.t > P0.t)) continue;
        const vv = P0.v + ((P2.v - P0.v) * (P1.t - P0.t)) / (P2.t - P0.t);
        if (Math.abs(vv - P1.v) <= 1e-9 * Math.max(1, Math.abs(P1.v))) keys.splice(j, 1);
      }
      const list = keys.map(({ t, v: val, easing, bezier }) => ({ position: pos(t), value: n(val), easing, ...(bezier ? { bezier } : {}) }))
        .filter((kk, j, arr) => j === 0 || kk.position > arr[j - 1].position);
      return list.every((kk) => kk.value === list[0].value) ? [{ position: 0, value: list[0].value, easing: 'Linear' }] : list;
    };
    // where `show` changes over [a, b]: sampled at 120 Hz, bisected to 1e-7 s
    const showCuts = (f, a, b) => {
      const cuts = [];
      const on = (t) => !!f(t).show;
      let prevT = a, prev = on(a);
      for (let t = a + 1 / 120; ; t += 1 / 120) {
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
    const TRACK = { x: 'xPercent', y: 'yPercent', z: 'translateZ', ax: 'rotateX', ay: 'rotateY', az: 'rotate', kx: 'scaleX', ky: 'scaleY', o: 'opacity', s: 'scale',
      sw: 'shapeWidthPx', sh: 'shapeHeightPx', sr: 'borderRadius', mw: 'msk:m1:w', mh: 'msk:m1:h' };
    const LIM = { x: 190, y: 190, z: 2900 };
    const tracksOf = (runs, fs, fe, names) => {
      const pk = {}, fx = {};
      for (const name of names) {
        let list;
        if (name === 'o') {
          const oRuns = [];
          for (const R of runs) {
            let a = R.a;
            for (const cut of showCuts(R.f, R.a, R.b)) { if (cut.t > a + 1e-9) oRuns.push({ a, b: cut.t, f: R.f }); a = cut.t; }
            oRuns.push({ a, b: R.b, f: R.f });
          }
          list = keysOn(oRuns, fs, fe, (q) => (q.show ? q.o : 0), slackOf('o'), PHASES);
        } else list = keysOn(runs, fs, fe, (q) => q[name], slackOf(name), PHASES);
        const lim = LIM[name];
        const reachV = list.reduce((m, kk) => Math.max(m, Math.abs(Number(kk.value))), 0);
        if (lim && reachV > lim) {
          const kMul = Math.ceil(reachV / lim);
          list = list.map((kk) => ({ ...kk, value: n(Number(kk.value) / kMul) }));
          fx[TRACK[name]] = { type: 'custom', params: { code: `value*${kMul}` } };
        }
        pk[TRACK[name]] = list;
      }
      return { propertyKeyframes: pk, ...(Object.keys(fx).length ? { propertyKeyframeFx: fx } : {}) };
    };
    const parent = { keyframeParenting: { parentItemId: 'field', type: 'additive' } };
    // A photo's box: the host covers it with the picture's plate (its pixels shrunk into the frame) at a zoom the editor
    // keeps ≥ 0.1; a card smaller than a tenth of its plate (small Mosaic cards) takes a box K× larger and the layer 1/K
    const boxK = (m) => {
      const md = media[m % M], known = Number(md.w) > 0 && Number(md.h) > 0;
      if (!known) return 1;
      const fit = Math.min(1, W / md.w, H / md.h), z = Math.max((w * S) / (md.w * fit), (h * S) / (md.h * fit));
      return z < 0.12 ? Math.min(10, 0.12 / z) : 1;
    };
    const pictureOf = (m) => (M
      ? { type: media[m % M].type === 'video' ? 'video' : 'image', media: m % M, box: { w: r6(w * S * boxK(m)), h: r6(h * S * boxK(m)), fit: 'cover', radius: r6(radius * S * boxK(m)) } }
      : { type: 'shape', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r6(w * S), shapeHeightPx: r6(h * S), shapeFillColor: PLATES[m % PLATES.length], borderRadius: r6(radius * S) });

    // ── the cells MotionFast draws over the clip, each one's first and last moment on screen ──
    const SuA = dir[0] * Math.min(cells(0), cells(D)), SuB = dir[0] * Math.max(cells(0), cells(D));
    const SvA = dir[1] * Math.min(cells(0), cells(D)), SvB = dir[1] * Math.max(cells(0), cells(D));
    const iLo = Math.floor(Math.min(SuA, SuB) - Umax) - 1, iHi = Math.ceil(Math.max(SuA, SuB) + Umax) + 1;
    const jLo = Math.floor(Math.min(SvA, SvB) - Vmax) - 1, jHi = Math.ceil(Math.max(SvA, SvB) + Vmax) + 1;
    const NS = Math.max(8, Math.ceil(D * 30));
    const instances = [];
    for (let i = iLo; i <= iHi; i += 1) {
      for (let j = jLo; j <= jHi; j += 1) {
        let first = -1, last = -1;
        for (let s = 0; s <= NS; s += 1) { const t = (D * s) / NS; if (wallAt(i, j, t).show) { if (first < 0) first = s; last = s; } }
        if (first < 0) continue;   // (the drift runs along one axis: a card crosses the frame for far longer than a sample)
        // the exact moments: bisected around the first and last samples that show
        const f = (t) => wallAt(i, j, t);
        const lo = Math.max(0, ((first - 1) * D) / NS), hi = Math.min(D, ((last + 1) * D) / NS);
        const cuts = showCuts(f, lo, hi);
        const a = f(lo).show ? lo : (cuts.find((c) => c.on)?.t ?? lo);
        const b = f(hi).show ? hi : ([...cuts].reverse().find((c) => !c.on)?.t ?? hi);
        instances.push({ i, j, m: mediaAt(i, j), a, b, f: wallState(i, j), size: 0 });
      }
    }

    // ── a layer per picture carries one cell after another (a cell takes the layer of its picture that went free last) ──
    const GAP = 0.004;
    const heroCount = (start ? 1 : 0) + (end ? 1 : 0);
    const budget = MAX_LAYERS - 2 - heroCount;
    const allocate = (list) => {
      const lanes = [];
      const byPic = new Map();
      for (const ins of list) { if (!byPic.has(ins.m)) byPic.set(ins.m, []); byPic.get(ins.m).push(ins); }
      for (const [m, group] of [...byPic].sort((A, B) => A[0] - B[0])) {
        group.sort((A, B) => A.a - B.a || A.i - B.i || A.j - B.j);
        const mine = [];
        for (const ins of group) {
          let best = null;
          for (const ln of mine) if (ln.end + GAP <= ins.a && (!best || ln.end > best.end)) best = ln;
          if (!best) { best = { m, list: [], end: -Infinity, n: mine.length }; mine.push(best); }
          best.list.push(ins); best.end = ins.b;
        }
        lanes.push(...mine);
      }
      return lanes;
    };
    let kept = instances;
    let lanes = allocate(kept);
    if (lanes.length > budget) {
      // more cards at once than a template holds: the cards farthest from the frame's centre go first (on a concave wall
      // the smallest are the middle ones)
      for (const ins of instances) {
        let near = Infinity;
        for (let s = 0; s <= 4; s += 1) {
          const q = wallAt(ins.i, ins.j, ins.a + ((ins.b - ins.a) * s) / 4), f = q.f;
          near = Math.min(near, Math.hypot(q.cam.Z * (cx + q.g.x * f * S - q.cam.Fx), q.cam.Z * (cy + q.g.y * f * S - q.cam.Fy)));
        }
        ins.size = -near;
      }
      const order = [...instances].sort((A, B) => A.size - B.size);
      let drop = 0;
      while (lanes.length > budget && drop < order.length) {
        drop += Math.max(1, Math.ceil((lanes.length - budget) / 2));
        const gone = new Set(order.slice(0, drop));
        kept = instances.filter((ins) => !gone.has(ins));
        lanes = allocate(kept);
      }
      warnings.push(`The wall shows more cards at once than a template holds (${budget} card layers): ${instances.length - kept.length} of the ${instances.length} cards it shows over the clip, the farthest from the frame's centre, are left out.`);
    }

    // ── the heroes: the card zooming between the frame and its slot, over the wall ──
    const heroes = [];
    if (start) heroes.push({ k: 0, cell: startCell, a: 0, b: Math.min(D, hold + zt), name: 'Start picture' });
    if (end) heroes.push({ k: 1, cell: endCell, a: Math.max(0, D - hold - zt), b: D, name: 'End picture' });
    for (const hr of heroes) {
      // its layer nearer the eye on its own ray, shrunk by as much: in front of every card it may cover
      let dWall = Infinity, dHero = Infinity;
      for (let s = 0; s <= 24; s += 1) {
        const t = hr.a + ((hr.b - hr.a) * s) / 24, cam = camAt(Math.min(t, hr.b - 1e-6));
        if (!cam.hero) continue;
        dHero = Math.min(dHero, persp - cam.hero.P[2]);
        for (const ins of kept) { if (t < ins.a || t > ins.b) continue; const q = wallAt(ins.i, ins.j, t); if (q.show) dWall = Math.min(dWall, q.d); }
      }
      hr.lam = Number.isFinite(dWall) && Number.isFinite(dHero) ? clamp((0.6 * dWall) / dHero, 0.15, 1) : 1;
    }

    // ── the layers ──
    const fieldScale = L / (persp * S);
    const build = () => {
      const layers = [{ key: 'field', type: 'null', name: 'Field', freeStart: 0, trimEnd: r4(D), propertyKeyframes: { scale: one(r6(fieldScale)) } }];
      const NAMES = ['x', 'y', 'z', 'ax', 'ay', 'az', ...(posed ? ['kx', 'ky'] : []), 'o'];
      for (const ln of lanes) {
        const runs = ln.list.map((ins) => ({ a: ins.a, b: ins.b, f: ins.f }));
        runs.forEach((R, j) => { const nx = runs[j + 1]; if (nx) { const mid = (R.b + nx.a) / 2; R.b = mid; nx.a = mid; } });
        let fs = Math.max(0, Math.floor(runs[0].a * 1e4) / 1e4), fe = Math.min(D, Math.ceil(runs[runs.length - 1].b * 1e4) / 1e4);
        if (fe - fs < 0.1) { if (fs + 0.1 <= D) fe = fs + 0.1; else fs = Math.max(0, fe - 0.1); }
        fs = r4(fs); fe = r4(fe);
        runs[0].a = Math.min(runs[0].a, fs); runs[runs.length - 1].b = Math.max(runs[runs.length - 1].b, fe);
        const tr = tracksOf(runs, fs, fe, NAMES);
        if (M && boxK(ln.m) > 1) tr.propertyKeyframes.scale = one(r6(1 / boxK(ln.m)));
        layers.push({ key: `card[${ln.m}][${ln.n}]`, name: `${M ? 'Picture' : 'Plate'} ${ln.m + 1}${ln.n ? `.${ln.n + 1}` : ''}`, ...pictureOf(ln.m),
          freeStart: fs, trimEnd: r4(Math.max(0.1, fe - fs)), ...parent, ...tr });
      }
      for (const hr of heroes) {
        const lam = hr.lam, m = hr.cell.m;
        const md = M ? media[m % M] : null;
        const known = !!(md && Number(md.w) > 0 && Number(md.h) > 0);
        const iw = known ? Number(md.w) : w, ih = known ? Number(md.h) : h, cv0 = Math.max(w / iw, h / ih);
        const fs = r4(hr.a), fe = r4(hr.b);
        const state = (t) => {
          // (MotionFast draws it while e < 1; its place at a moment it does not is the nearest one it does)
          const shown = !!camAt(clamp(t, hr.a, hr.b)).hero;
          let cam = camAt(clamp(t, hr.a + 1e-6, hr.b - 1e-6));
          for (const dt of [1e-5, 1e-4, 1e-3, 1e-2, 0.05]) { if (cam.hero) break; cam = camAt(clamp(t + (hr.k ? dt : -dt), hr.a, hr.b)); }
          const H0 = cam.hero;
          const dd = persp - H0.P[2], [gx, gy] = shearOf(cam);
          const cv = Math.max(H0.w / iw, H0.h / ih);
          return { x: xPct(H0.P[0] * lam, dd * lam, cam), y: yPct(H0.P[1] * lam, dd * lam, cam), z: (persp - dd * lam) * S, ...poseFrom(H0.ex, H0.ey, gx, gy), o: 1,
            sw: H0.w * S * lam, sh: H0.h * S * lam, sr: Math.min(H0.r, H0.w / 2, H0.h / 2) * S * lam,
            s: (lam * cv) / cv0 / (M ? boxK(m) : 1), mw: (100 * H0.w) / (iw * cv), mh: (100 * H0.h) / (ih * cv), rr: [clamp(H0.r / H0.w, 0, 0.5), clamp(H0.r / H0.h, 0, 0.5)],
            show: shown, off: 0, mag: (cam.Z * persp) / (dd * lam), hw: (Math.max(H0.w, H0.h) * S * lam) / 2, zooming: true, hero: true };
        };
        const runs = [{ a: fs, b: fe, f: state }];
        const names = ['x', 'y', 'z', 'ax', 'ay', 'az', 'kx', 'ky', ...(M ? ['s', 'mw', 'mh'] : ['sw', 'sh', 'sr'])];
        const tr = tracksOf(runs, fs, fe, names);
        const look = M
          ? { type: md.type === 'video' ? 'video' : 'image', media: m % M, box: { w: r6(w * S * boxK(m)), h: r6(h * S * boxK(m)), fit: 'cover', radius: r6(radius * S * boxK(m)) } }
          : { type: 'shape', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r6(w * S * lam), shapeHeightPx: r6(h * S * lam), shapeFillColor: PLATES[m % PLATES.length], borderRadius: r6(radius * S * lam) };
        let effects = {};
        if (M) {
          // the photo's window: a mask whose size follows the hero and corners its radius (0.1 px), the cover scale with it
          const span = Math.max(0.1, fe - fs);
          let pts = [fs, fe];
          const cornerAt = (t) => { const q = state(t); return [q.rr[0], q.rr[1], q.sw * q.mag, q.sh * q.mag]; };
          for (let pass = 0; pass < 14; pass += 1) {
            const next = [pts[0]];
            let split = false;
            for (let j = 1; j < pts.length; j += 1) {
              const A0 = cornerAt(pts[j - 1]), B0 = cornerAt(pts[j]);
              let worst = 0;
              for (const u of [0.25, 0.5, 0.75]) {
                const m0 = cornerAt(pts[j - 1] + (pts[j] - pts[j - 1]) * u);
                worst = Math.max(worst, Math.abs(A0[0] + (B0[0] - A0[0]) * u - m0[0]) * m0[2], Math.abs(A0[1] + (B0[1] - A0[1]) * u - m0[1]) * m0[3]);
              }
              if (worst > 0.1 * TQ && pts[j] - pts[j - 1] > 2e-4) { next.push((pts[j - 1] + pts[j]) / 2); split = true; }
              next.push(pts[j]);
            }
            pts = next;
            if (!split) break;
          }
          tr.propertyKeyframes['msk:m1:path'] = pts.map((t) => { const [rx, ry] = cornerAt(t); return { position: r6(clamp(((t - fs) / span) * 100, 0, 100)), value: JSON.stringify(roundRect8(rx, ry)), easing: 'Linear' }; })
            .filter((kk, j, arr) => j === 0 || kk.position > arr[j - 1].position);
          effects = { layerEffects: [{ id: 'layerMask', eid: 'box-mask', enabled: true, params: { mskAmount: 100, mskQuality: 0 },
            masks: [{ mid: 'm1', name: 'Box', mode: 'add', enabled: true, inverted: false, path: { points: roundRect8(radius / w, radius / h), closed: true },
              x: 0, y: 0, w: r6((100 * w) / (iw * cv0)), h: r6((100 * h) / (ih * cv0)), rot: 0, feather: 0, expand: 0, opacity: 100, grow: 0 }] }] };
        }
        layers.push({ key: `hero[${hr.k}]`, name: hr.name, ...look, freeStart: fs, trimEnd: r4(Math.max(0.1, fe - fs)), ...parent, ...tr, ...effects });
      }
      // the camera: MotionFast's eye (camZoom persp·S / L), times the hero's zoom Z
      const base = (persp * S) / L;
      let camZoom = one(r6(base));
      if (heroes.length) {
        const pcs = [];
        const knots = [...PHASES, ...heroes.flatMap((hr) => [hr.a, hr.b, hr.k ? D - hold : hold])];
        fitPieces((t) => camAt(t).Z * base, 0, D, knots, 1e-5 * base, pcs);
        pcs.push({ t: D, v: camAt(D).Z * base, easing: 'Linear' });
        const list = pcs.map(({ t, v: val, easing, bezier }) => ({ position: r6(clamp((t / D) * 100, 0, 100)), value: n(val), easing, ...(bezier ? { bezier } : {}) }))
          .filter((kk, j, arr) => j === 0 || kk.position > arr[j - 1].position);
        camZoom = list.every((kk) => kk.value === list[0].value) ? one(r6(base)) : list;
      }
      layers.push({ key: 'camera', type: 'camera', name: 'Camera', freeStart: 0, trimEnd: r4(D), propertyKeyframes: { camZoom } });
      return layers;
    };
    // the answer stays under the 4 MB a script may hand back: a build past ~3.4 MB is keyed again, coarser
    let layers = build();
    for (const q of [3, 8]) {
      if (JSON.stringify(layers).length <= 3.4e6) break;
      TQ = q;
      layers = build();
      warnings.push(`So many keys that this template is keyed coarser: cards within ${n(0.05 * q)} px of the original's places.`);
    }
    return { duration: D, layers, warnings };
  },
};
