// Release Notes Card (MotionFast `release-notes-card`): a notched dark-glass card grows from a band to the height its
// content needs; a version badge fades up, the headline's words and the list's lines rise out of their masks one after
// another, a dot pops in front of each item and a hairline draws in under it. Thin runners and a soft glow circle the
// border, two fog blobs ride it inside the card.
//
// Built from ordinary layers, every word a user would retype a TEXT layer and a field:
//   Card / Card matte / Border   the notched outline as a path shape (fill, the matte that keeps the glow and the fog
//                  inside it, the 1 px hairline). The outline is linear in the card's bottom edge, so its `shapePath`
//                  keys at the grow's start and end on the grow's own curve ARE MotionFast's outline at every frame; the
//                  fill's gradient rides the same keys.
//   Fog grey / Fog mint          radial blobs riding the border (sampled, fitted Linear keys), cut to the card.
//   Glow grey / Glow mint        wide blurred strokes along the outline: a Trim span looping every 8 s, cut to the card.
//   Runner grey / Runner mint    1 px strokes on the border on the same loop (MotionFast's eight stacked dashes = one
//                  span fading at both ends).
//   Version        the badge: one text layer, its vertical gradient as the text colour, the accent glow its shadow.
//   Headline · line k  one text layer per headline line: the words rise one after another (a word Text Animator on
//                  MotionFast's curve), cut at the line's own mask (a track matte: MotionFast's band, 0.1 em above the
//                  line to 0.28 em below it). A line has its own layer because each line has its own mask.
//   Item i · line k    one text layer per wrapped line of an item, rising out of its own mask; Dot i pops in front of
//                  the item, Separator i draws in under it.
//
// Text widths: the headline's words sit where MotionFast's word layout puts them and the list wraps at its width, so the
// script asks the host to measure (measure(): every distinct word and a space at the headline's and the list's fonts,
// the badge) and build() reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/releaseNotesCard.js).
const D0 = {
  version: 'V5.3',
  headline: 'New Workflow\nImprovements',
  items: 'Smarter automation rules\nImproved task orchestration\nFaster sync & data handling\nEnhanced collaboration tools',
  accentColor: '#33efab', headlineColor: '#ffffff', itemColor: '#ffffff', fontFamily: 'Helvetica',
  easing: 'aeSmooth', introSeconds: 0.45, growSeconds: 1.3, endSeconds: 2.5, showLines: true,
};
const EASING_OPTIONS = [
  ['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'],
  ['expo', 'Expo'], ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'],
  ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out'],
].map(([value, label]) => ({ value, label }));
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const fields = [
  { type: 'group', key: 'gContent', label: 'Content' },
  { key: 'version', type: 'text', label: 'Version Badge', default: D0.version },
  { key: 'headline', type: 'textarea', label: 'Headline', default: D0.headline, rows: 2 },
  { key: 'items', type: 'textarea', label: 'List (one item per line)', default: D0.items, rows: 5 },
  { type: 'group', key: 'gStyle', label: 'Style' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  { key: 'accentColor', type: 'color', label: 'Accent', default: D0.accentColor },
  { key: 'headlineColor', type: 'color', label: 'Headline Color', default: D0.headlineColor },
  { key: 'itemColor', type: 'color', label: 'List Text Color', default: D0.itemColor },
  { key: 'showLines', type: 'switch', label: 'Separator Lines', default: D0.showLines },
  { type: 'group', key: 'gTiming', label: 'Timing' },
  { key: 'easing', type: 'select', label: 'Grow Easing', default: D0.easing, options: EASING_OPTIONS },
  range('introSeconds', 'Intro Hold', 0, 2, 0.05, { suffix: 's' }),
  range('growSeconds', 'Grow Time', 0.4, 3, 0.05, { suffix: 's' }),
  range('endSeconds', 'End Hold', 0.5, 6, 0.1, { suffix: 's' }),
];

// MotionFast's timing and 1080-reference geometry
const CARD_FADE = 0.35, WORD_STAGGER = 0.07, LINE_STAGGER = 0.12, TEXT_ANIM = 0.55, ITEM_OVERLAP = 0.45, ITEM_MIN_GAP = 0.15;
const SEP_EARLY = 0.3, SEP_DUR = 0.6, DOT_DUR = 0.45, RUN_DUR = 8, EDGE_PAD = 24;
const B_MIN = 300, B_MAX = 1056, PAD_BOTTOM = 96;
const VER_X = 280, VER_Y = 262, VER_SIZE = 77;
const HL_X = 280, HL_Y = 382, HL_SIZE = 64, HL_LH = 0.97;
const LIST_X = 288, LIST_Y = 548, LIST_W = 486;
const ITEM_PAD = 13, ITEM_GAP = 24, DOT_R = 4, DOT_TOP = 14, ITEM_SIZE = 27, ITEM_LH = 1.3;
const GREY_BLOOM = [206, 216, 219], GREY_LINE = [226, 234, 236];
const W_OPACITY = [0.55, 0.3, 0.25, 0.22, 0.17, 0.12, 0.08, 0.06];
const G_OPACITY = [1, 0.55, 0.45, 0.4, 0.3, 0.22, 0.15, 0.1];
const RISE = [0.22, 1, 0.36, 1], DOT_EASE = [0.34, 1.56, 0.64, 1];
const REQ_MAX = 128, REQ_TEXT = 256, REQ_CHARS = 4096;   // the host's measure caps

const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const num = (v, d) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const splitLines = (t) => String(t || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

// ── MotionFast's easing functions (mtl.js getEase, easingEngine.js bezierEase), for its reveal schedule ──────────────
function bezierEase(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => {
    x = Math.max(0, Math.min(1, x));
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i += 1) { const cx = bx(t); if (Math.abs(cx - x) < 1e-4) break; if (cx < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return by(t);
  };
}
const ELASTIC = '0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1'.split(',').map(Number);
const OVERSHOOT = '0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1'.split(',').map(Number);
const IMPULSE = '0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1'.split(',').map(Number);
const SWING = '0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1'.split(',').map(Number);
const sampled = (vals) => (t) => { t = clamp01(t); const i = t * (vals.length - 1); const lo = Math.floor(i); const hi = Math.min(vals.length - 1, lo + 1); return lerp(vals[lo], vals[hi], i - lo); };
const powerOut = (k) => (t) => 1 - Math.pow(1 - clamp01(t), k);
const backOutFn = (t) => { t = clamp01(t); const c1 = 1.70158; return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const bounceOut = (t) => {
  t = clamp01(t);
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
};
const AE = { aeIn: [0.3141666673, 0, 0.0875000209, 1], aeSmooth: [0.8820833270, 0, 0.2445833683, 1], aeOut: [0.8699999754, 0, 0.6433336333, 1] };
// name → [MotionFast's function, the app's key easing (name, or Custom + bezier: the same curve), or null = fitted keys]
const BACK_C = 1.70158;
const EASES = {
  smooth: [() => bezierEase(0.5, 0, 0, 1), ['Custom', [0.5, 0, 0, 1]]],
  power2: [() => powerOut(3), ['Custom', [1 / 3, 1, 2 / 3, 1]]],       // easeOutCubic is this bezier exactly
  power3: [() => powerOut(4), ['Cubic Out']],                         // GSAP power3.out = quartic
  power4: [() => powerOut(5), ['Power']],                             // power4.out = quintic
  back: [() => backOutFn, ['Custom', [1 / 3, (BACK_C + 3) / 3, 2 / 3, 1]]],
  bounce: [() => bounceOut, ['Bounce Out']],
  // (the app's Expo Out is GSAP's, up to 0.0078 off MotionFast's 1 − 2^(−10t): fitted Custom pieces instead)
  expo: [() => (t) => (clamp01(t) === 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t))), null],
  natural: [() => bezierEase(0.8, 0, 0.2, 1), ['Natural']],
  slowDown: [() => bezierEase(0, 0, 0, 1), ['Slow Down']],
  elastic: [() => sampled(ELASTIC), null],                            // MotionFast's own table: no app curve has it
  overshoot: [() => sampled(OVERSHOOT), ['Overshoot']],                // the app's sampled curves = MotionFast's tables
  impulse: [() => sampled(IMPULSE), ['Impulse']],
  swing: [() => sampled(SWING), ['Swing']],
  aeIn: [() => bezierEase(...AE.aeIn), ['AE In (arrive)']],
  aeSmooth: [() => bezierEase(...AE.aeSmooth), ['AE Smooth']],
  aeOut: [() => bezierEase(...AE.aeOut), ['AE Out (leave)']],
  aeLate: [() => bezierEase(...AE.aeOut), ['AE Out (leave)']],
  aeSnappy: [() => bezierEase(...AE.aeIn), ['AE In (arrive)']],
};
const easeOf = (name) => EASES[name] || EASES.smooth;

// ── keys ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// one key: t seconds on a layer `D` seconds long
function key(t, D, value, easing = 'Linear', bezier = null) {
  const k = { position: r4(Math.min(100, Math.max(0, (t / D) * 100))), value: String(typeof value === 'number' ? r6(value) : value), easing };
  if (easing === 'Custom' && Array.isArray(bezier)) k.bezier = bezier.map((v) => r4(v));
  return k;
}
function track(D, entries) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}
// the fewest samples [[t, v…]] whose straight lines stay within tol of every sample (Douglas–Peucker in time)
function fitLinear(samples, tol) {
  const N = samples.length;
  if (N <= 2) return samples.slice();
  const keep = new Uint8Array(N);
  keep[0] = 1; keep[N - 1] = 1;
  const stack = [[0, N - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i += 1) {
      const u = (samples[i][0] - samples[a][0]) / (samples[b][0] - samples[a][0]);
      for (let j = 1; j < samples[i].length; j += 1) {
        const e = Math.abs(samples[i][j] - (samples[a][j] + (samples[b][j] - samples[a][j]) * u));
        if (e > worst) { worst = e; at = i; }
      }
    }
    if (worst > tol && at > a) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return samples.filter((_, i) => keep[i]);
}
// the piece of a timing curve (a bezier whose x handles are ⅓ and ⅔, so its parameter is its time) between u0 and u1,
// as a Custom bezier of its own (de Casteljau, normalised to its ends)
function cutBez(bz, u0, u1) {
  const L = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  const split = (Q, u) => {
    const a = L(Q[0], Q[1], u), b = L(Q[1], Q[2], u), c = L(Q[2], Q[3], u), d = L(a, b, u), e = L(b, c, u), f = L(d, e, u);
    return [[Q[0], a, d, f], [f, e, c, Q[3]]];
  };
  const right = split([[0, 0], [bz[0], bz[1]], [bz[2], bz[3]], [1, 1]], u0)[1];
  const Q = split(right, u0 >= 1 ? 0 : (u1 - u0) / (1 - u0))[0];
  const dx = Q[3][0] - Q[0][0], dy = (Q[3][1] - Q[0][1]) || 1e-9;
  return [(Q[1][0] - Q[0][0]) / dx, (Q[1][1] - Q[0][1]) / dy, (Q[2][0] - Q[0][0]) / dx, (Q[2][1] - Q[0][1]) / dy];
}
// a smooth timing function as Custom pieces (cubic Hermite through its values and slopes, x handles ⅓ / ⅔), halved
// until every piece is within tol of it → [[u, f(u), bezier]] (u = 0…1)
function fitPieces(f, tol) {
  const slope = (u) => { const a = Math.max(0, u - 1e-5), b = Math.min(1, u + 1e-5); return (f(b) - f(a)) / (b - a); };
  const out = [];
  const piece = (a, b, depth) => {
    const fa = f(a), fb = f(b), h = b - a;
    const y1 = fa + (slope(a) * h) / 3, y2 = fb - (slope(b) * h) / 3;
    let worst = 0;
    for (let i = 1; i < 16; i += 1) {
      const u = i / 16, m = 1 - u;
      worst = Math.max(worst, Math.abs(m * m * m * fa + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * fb - f(a + u * h)));
    }
    if (worst > tol && depth < 8) { piece(a, (a + b) / 2, depth + 1); piece((a + b) / 2, b, depth + 1); return; }
    const dy = (fb - fa) || 1e-9;
    out.push([a, fa, [1 / 3, (y1 - fa) / dy, 2 / 3, (y2 - fa) / dy]]);
  };
  piece(0, 1, 0);
  return out;
}
// a value rising at `rate` per second from v0 at t0, wrapping from hi back to lo (Linear; a Hold key a hair before the wrap)
function wrapRamp(t0, t1, v0, rate, lo, hi, eps = 0.001) {
  const out = [];
  let t = t0, v = v0;
  for (let guard = 0; guard < 400 && t < t1 - 1e-9; guard += 1) {
    const tw = t + (hi - v) / rate;
    out.push([t, v, 'Linear']);
    if (tw >= t1 - 1e-9) { out.push([t1, v + rate * (t1 - t), 'Linear']); return out; }
    out.push([tw - eps, hi - rate * eps, 'Hold']);
    t = tw; v = lo;
  }
  out.push([t1, v, 'Linear']);
  return out;
}

// ── the notched card (1080-reference units; the bottom edge at B) ─────────────────────────────────────────────────
function cardSegments(B) {
  return [
    [244, 195],
    ['L', 566, 195], ['Q', 585, 195, 594, 179], ['L', 600, 168], ['Q', 609, 151, 628, 151],
    ['L', 853, 151], ['Q', 891, 151, 891, 189], ['L', 891, B - 81], ['Q', 891, B - 43, 853, B - 43],
    ['L', 758, B - 43], ['Q', 739, B - 43, 730, B - 27], ['L', 724, B - 16], ['Q', 715, B, 696, B],
    ['L', 244, B], ['Q', 206, B, 206, B - 38], ['L', 206, 233], ['Q', 206, 195, 244, 195],
  ];
}
// the outline as the app's closed path: anchors with their handles (a quadratic's control → two cubic handles), in
// a shape box (cx, cy, bw, bh) as unit-box fractions round its centre; the first anchor is MotionFast's first point
function outlinePoints(B, box) {
  const segs = cardSegments(B);
  const anchors = [{ x: segs[0][0], y: segs[0][1], hIn: [0, 0], hOut: [0, 0] }];
  for (let i = 1; i < segs.length; i += 1) {
    const g = segs[i];
    const prev = anchors[anchors.length - 1];
    if (g[0] === 'L') anchors.push({ x: g[1], y: g[2], hIn: [0, 0], hOut: [0, 0] });
    else {
      prev.hOut = [(2 / 3) * (g[1] - prev.x), (2 / 3) * (g[2] - prev.y)];
      anchors.push({ x: g[3], y: g[4], hIn: [(2 / 3) * (g[1] - g[3]), (2 / 3) * (g[2] - g[4])], hOut: [0, 0] });
    }
  }
  // the last segment closes on the first point: fold it into the first anchor
  const last = anchors.pop();
  anchors[0].hIn = last.hIn;
  return anchors.map((a) => ({
    x: r4((a.x - box.cx) / box.w), y: r4((a.y - box.cy) / box.h),
    hIn: { x: r4(a.hIn[0] / box.w), y: r4(a.hIn[1] / box.h) }, hOut: { x: r4(a.hOut[0] / box.w), y: r4(a.hOut[1] / box.h) }, manual: true,
  }));
}
// MotionFast's flattened outline (8 pieces a quadratic) and a point at a length along it (its fog's offset-path)
function polyline(B) {
  const segs = cardSegments(B);
  const pts = [[segs[0][0], segs[0][1]]];
  let cx = segs[0][0], cy = segs[0][1];
  for (let i = 1; i < segs.length; i += 1) {
    const g = segs[i];
    if (g[0] === 'L') { pts.push([g[1], g[2]]); cx = g[1]; cy = g[2]; } else {
      for (let q = 1; q <= 8; q += 1) { const u = q / 8, v = 1 - u; pts.push([v * v * cx + 2 * v * u * g[1] + u * u * g[3], v * v * cy + 2 * v * u * g[2] + u * u * g[4]]); }
      cx = g[3]; cy = g[4];
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  const pointAt = (d) => {
    d = ((d % total) + total) % total;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
    const f = (d - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    return [lerp(pts[lo][0], pts[hi][0], f), lerp(pts[lo][1], pts[hi][1], f)];
  };
  return { total, pointAt };
}

function parseColor(v) {
  const str = String(v || '');
  const m = str.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(',').map((x) => parseFloat(x));
    if (parts.length >= 3 && parts.every((x) => Number.isFinite(x))) return [parts[0], parts[1], parts[2]];
  }
  let h = str.trim().replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  const x = parseInt(h.slice(0, 6), 16);
  if (!Number.isFinite(x) || h.length < 6) return [51, 239, 171];
  return [(x >> 16) & 255, (x >> 8) & 255, x & 255];
}
const mixRgb = (a, b, t) => [0, 1, 2].map((i) => Math.round(lerp(a[i], b[i], t)));
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const hex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

// the words both measure() and build() read
function inputs(p, frame) {
  const s = Math.min(frame.W, frame.H) / 1080;
  const family = String(p.fontFamily || 'Helvetica');
  const hlLines = splitLines(p.headline).map((line) => line.split(/\s+/).filter(Boolean));
  const rawItems = splitLines(p.items);
  const items = rawItems.map((t) => t.split(/\s+/).filter(Boolean));
  // each distinct word once per font, within the host's caps (2 spaces + the badge first)
  const reqs = [];
  let chars = 3 + Math.min(REQ_TEXT, Array.from(String(p.version || '')).length);
  const keyed = (prefix, words) => {
    const seen = new Map();
    for (const w of words) {
      if (seen.has(w)) continue;
      const len = Array.from(w).length;
      const ok = reqs.length + 3 < REQ_MAX && len <= REQ_TEXT && chars + len <= REQ_CHARS;
      const k = `${prefix}[${seen.size}]`;
      seen.set(w, ok ? k : null);
      if (ok) { reqs.push({ key: k, text: w, prefix }); chars += len; }
    }
    return seen;
  };
  const hlKey = keyed('hl', hlLines.flat());
  const itKey = keyed('it', items.flat());
  return { s, family, hlLines, items, rawItems, reqs, hlKey, itKey };
}

export default {
  id: 'release-notes-card',
  name: 'Release Notes Card',
  category: 'UI Animation',
  v: 1,
  fields,
  // every distinct word and a space at the headline's (500) and the list's (400) fonts, and the badge (700)
  measure({ settings, frame }) {
    const p = { ...D0, ...settings };
    const I = inputs(p, frame);
    const hl = { font: I.family, size: HL_SIZE * I.s, weight: 500 };
    const it = { font: I.family, size: ITEM_SIZE * I.s, weight: 400 };
    const out = [{ key: 'hl.space', text: ' ', ...hl }, { key: 'it.space', text: ' ', ...it }];
    const ver = String(p.version || '').replace(/[\r\n]+/g, ' ');
    if (ver && Array.from(ver).length <= REQ_TEXT) out.push({ key: 'ver', text: ver, font: I.family, size: VER_SIZE * I.s, weight: 700 });
    for (const r of I.reqs) out.push({ key: r.key, text: r.text, ...(r.prefix === 'hl' ? hl : it) });
    return out;
  },
  build({ settings, frame, metrics }) {
    const p = { ...D0, ...settings };
    const { W, H } = frame;
    const warnings = [];
    const I = inputs(p, frame);
    const { s, family } = I;
    const M = metrics || {};
    let estimated = 0;
    // a text's metrics as the host measured them, else the estimate (0.55 em a letter, a space 0.28 em, a 1.2 em box)
    const metric = (k, text, size) => {
      const m = k && M[k];
      if (m && Number.isFinite(m.width)) return { width: m.width, ascent: num(m.ascent, size * 0.95), descent: num(m.descent, size * 0.25), middle: num(m.middle, size * 0.35) };
      estimated += 1;
      const len = Array.from(text).length;
      return { width: text === ' ' ? 0.28 * size : len * 0.55 * size, ascent: size * 0.95, descent: size * 0.25, middle: size * 0.35 };
    };
    // a text layer centres its font box; MotionFast draws with the canvas 'middle' baseline: the layer sits this far below
    const dropOf = (m) => m.middle - (m.ascent - m.descent) / 2;

    const accent = parseColor(p.accentColor);
    const ease = easeOf(p.easing);
    const growEase = ease[0]();
    const intro = Math.max(0, num(p.introSeconds, 0.45));
    const grow = Math.max(0.2, num(p.growSeconds, 1.3));
    const endHold = Math.max(0.2, num(p.endSeconds, 2.5));
    const showLines = p.showLines !== false && p.showLines !== 'false';

    // ── MotionFast's layout (buildLayout) ──
    const hlSize = HL_SIZE * s, hlLineH = HL_SIZE * HL_LH * s;
    const hlSpaceM = metric('hl.space', ' ', hlSize);
    const hlWords = [];
    const hlRows = I.hlLines.map((words, li) => {
      let x = HL_X * s;
      const row = words.map((word) => {
        const m = metric(I.hlKey.get(word), word, hlSize);
        const e = { word, x, w: m.width, li, i: hlWords.length };
        hlWords.push(e);
        x += m.width + hlSpaceM.width;
        return e;
      });
      return { li, words: row, top: HL_Y * s + li * hlLineH };
    });
    const hlHeight = Math.max(1, I.hlLines.length) * hlLineH;
    const itSize = ITEM_SIZE * s, itemLineH = ITEM_SIZE * ITEM_LH * s;
    const textX = (LIST_X + DOT_R * 2 + ITEM_GAP) * s;
    const textW = (LIST_W - DOT_R * 2 - ITEM_GAP) * s;
    const itSpaceM = metric('it.space', ' ', itSize);
    const itSpace = itSpaceM.width;
    let cursorY = LIST_Y;
    const items = I.items.map((words) => {
      const lines = [];
      let cur = '', curW = 0;
      for (const word of words) {
        const w = metric(I.itKey.get(word), word, itSize).width;
        if (cur && curW + itSpace + w > textW) { lines.push({ text: cur, w: curW }); cur = word; curW = w; } else {
          cur = cur ? `${cur} ${word}` : word;
          curW = cur === word ? w : curW + itSpace + w;
        }
      }
      if (cur || !lines.length) lines.push({ text: cur, w: curW });
      const heightRef = ITEM_PAD * 2 + lines.length * (ITEM_SIZE * ITEM_LH);
      const item = { lines, topRef: cursorY, heightRef };
      cursorY += heightRef;
      return item;
    });
    const bEnd = Math.min(B_MAX, Math.max(640, cursorY + PAD_BOTTOM));
    // the first time the growing edge reaches targetB (MotionFast scans 240 steps)
    const timeForB = (targetB) => {
      if (targetB <= B_MIN) return intro;
      if (targetB >= bEnd) return intro + grow;
      const frac = (targetB - B_MIN) / (bEnd - B_MIN);
      for (let i = 1; i <= 240; i += 1) if (growEase(i / 240) >= frac) return intro + (i / 240) * grow;
      return intro + grow;
    };
    const tVer = timeForB(VER_Y + VER_SIZE * 1.15 + 30 + EDGE_PAD);
    const tHead = timeForB(HL_Y + (hlHeight / s) * 0.6 + EDGE_PAD);
    const durs = items.map((it) => Math.max(0, it.lines.length - 1) * LINE_STAGGER + 0.5);
    const starts = [];
    let prevEnd = -Infinity;
    items.forEach((it, i) => {
      const edge = timeForB(it.topRef + it.heightRef + EDGE_PAD);
      const start = i === 0 ? edge : Math.max(edge, prevEnd);
      starts.push(start);
      prevEnd = start + Math.max(ITEM_MIN_GAP, durs[i] - ITEM_OVERLAP);
    });
    // the clip's length: MotionFast's getDuration (a layout-free estimate: ~38 characters a wrapped line)
    const estLines = I.rawItems.map((t) => Math.max(1, Math.ceil(t.length / 38)));
    let cur = intro + grow, lastEnd = intro + grow;
    estLines.forEach((k, i) => { const d = Math.max(0, k - 1) * LINE_STAGGER + 0.5; if (i === estLines.length - 1) lastEnd = cur + d; cur += Math.max(ITEM_MIN_GAP, d - ITEM_OVERLAP); });
    const D = r4(Math.max(1, lastEnd + SEP_DUR + endHold));

    // ── frame placement: MotionFast's 1080 square centred in the frame (s = min(W, H) / 1080) ──
    const panX = (xPx) => r6(((xPx - 540 * s) / W) * 100);     // a place in the square (px) → Pan X of the frame
    const panY = (yPx) => r6(((yPx - 540 * s) / H) * 100);
    const at = (x, y) => ({ panX: panX(x), panY: panY(y) });
    const layers = [];
    const span = (t0) => (t0 > 1e-6 ? { freeStart: r4(Math.min(t0, D - 0.1)) } : {});
    const lt = (t0) => Math.max(0, Math.min(t0, D - 0.1));      // where a layer starting at t0 starts (its keys count from it)

    // ── the card: outline keys on the grow ──
    const samplesB = [];
    for (let i = 0; i <= 400; i += 1) samplesB.push(B_MIN + (bEnd - B_MIN) * growEase(i / 400));
    const bLo = Math.min(B_MIN, ...samplesB), bHi = Math.max(bEnd, ...samplesB);
    const MARGIN = 90;                                          // room for the blurred glow round the outline
    const yTop = Math.min(151, bLo - 81), yBot = Math.max(bHi, 233);
    const box = { cx: (206 + 891) / 2, cy: (yTop + yBot) / 2, w: 891 - 206 + 2 * MARGIN, h: yBot - yTop + 2 * MARGIN };
    const pathAt = (B) => ({ points: outlinePoints(B, box), closed: true });
    const fillAt = (B) => {
      // MotionFast's vertical fill from the top edge (151) to the bottom edge, as stops in the shape box
      const a = ((151 - (box.cy - box.h / 2)) / box.h) * 100, b = ((B - (box.cy - box.h / 2)) / box.h) * 100;
      return `linear-gradient(180deg, rgba(23,26,25,0.97) ${r4(a)}%, rgba(10,13,12,0.98) ${r4(b)}%)`;
    };
    // the grow as keys: [t, B, easing, bezier] (the app's same curve). A path morph holds its eased progress within
    // 0…1, so a curve that runs past its end and back (Back) is cut at its turn into two exact pieces, and the sampled
    // tables that leave 0…1 (Elastic, Overshoot, Impulse, Swing) are Linear keys at their own points (they ARE
    // straight between them)
    let growKeys;
    const name = EASES[p.easing] ? p.easing : 'smooth';
    if (name === 'back') {
      const um = 1 - (2 * BACK_C) / (3 * (BACK_C + 1));                 // backOut's peak
      const bz = ease[1][1];
      const A = cutBez(bz, 0, um), Bz = cutBez(bz, um, 1);
      growKeys = [[intro, B_MIN, 'Custom', A], [intro + um * grow, B_MIN + (bEnd - B_MIN) * backOutFn(um), 'Custom', Bz], [intro + grow, bEnd, 'Linear']];
    } else if (name === 'expo') {
      const span = (bEnd - B_MIN) || 1;
      growKeys = [...fitPieces(growEase, 0.3 / (Math.abs(span) * s)).map(([u, v, bz]) => [intro + u * grow, B_MIN + span * v, 'Custom', bz]), [intro + grow, bEnd, 'Linear']];
    } else if (ease[1] && !['overshoot', 'impulse', 'swing'].includes(name)) growKeys = [[intro, B_MIN, ease[1][0], ease[1][1]], [intro + grow, bEnd, 'Linear']];
    else {
      const sm = [];
      for (let i = 0; i <= 100; i += 1) sm.push([intro + (grow * i) / 100, B_MIN + (bEnd - B_MIN) * growEase(i / 100)]);
      growKeys = fitLinear(sm, 0.75 / Math.max(s, 0.01)).map(([t, B]) => [t, B, 'Linear']);
    }
    const outlineTrack = track(D, growKeys.map(([t, B, e, b]) => [t, JSON.stringify(pathAt(B).points), e, b]));
    const fillTrack = track(D, growKeys.map(([t, B, e, b]) => [t, fillAt(B), e, b]));
    const shapeBase = {
      type: 'shape', shapeType: 'path', shapePath: pathAt(B_MIN), shapeSizeUnit: 'px',
      shapeWidthPx: r4(box.w * s), shapeHeightPx: r4(box.h * s), ...at(box.cx * s, box.cy * s),
    };
    const cardIn = (op) => track(D, [[0, 0, 'Linear'], [CARD_FADE, op, 'Linear']]);
    // MotionFast draws the content under the card's fade too: a layer starting at l0 with its own opacity own(t)
    // (template seconds; null = 1) gets keys of fade(t) × own(t), sampled where both still move
    const contentOpacity = (l0, own = null, ownEnd = l0) => {
      const Dl = D - l0;
      if (l0 >= CARD_FADE - 1e-9) return own ? { opacity: track(Dl, own.keys.map(([t, v, e]) => [t - l0, v, e])) } : {};
      const fade = (t) => Math.min(1, t / CARD_FADE);
      if (!own) return { opacity: track(Dl, [[0, fade(l0), 'Linear'], [CARD_FADE - l0, 1, 'Linear']]) };
      const end = Math.max(CARD_FADE, ownEnd);
      const sm = [];
      for (let i = 0; ; i += 1) { const t = Math.min(end, l0 + i / 240); sm.push([t - l0, fade(t) * own.at(t)]); if (t >= end) break; }
      return { opacity: track(Dl, fitLinear(sm, 0.002).map(([t, v]) => [t, v, 'Linear'])) };
    };
    const ramp = (a, d) => ({ keys: [[a, 0, 'Linear'], [a + d, 1, 'Linear']], at: (t) => clamp01((t - a) / d) });
    layers.push({
      key: 'card', name: 'Card', ...shapeBase, shapePathRenderMode: 'fill', shapeFillColor: 'rgba(17,20,19,0.975)',
      shapeBackground: { type: 'gradient', solidColor: '#111413', gradientCss: fillAt(B_MIN) },
      propertyKeyframes: { shapePath: outlineTrack, shapeFill: fillTrack, opacity: cardIn(1) },
    });
    layers.push({
      key: 'border', name: 'Border', ...shapeBase, shapePathRenderMode: 'stroke', shapeFillColor: 'rgba(255,255,255,0.15)',
      lineWidth: r4(Math.max(1, s)), lineCap: 'butt', lineJoin: 'miter',
      propertyKeyframes: { shapePath: outlineTrack, opacity: cardIn(1) },
    });
    layers.push({
      key: 'cardMatte', name: 'Card matte', ...shapeBase, shapePathRenderMode: 'fill', shapeFillColor: '#ffffff',
      propertyKeyframes: { shapePath: outlineTrack },
    });
    // fog: a radial blob (radius 450) centred on the outline at (t + delay) / 8 s of the way round; the app's radial
    // gradient reaches its box's corners, so a box of 450·√2 is a 450 radius
    const growB = (t) => (t <= intro ? B_MIN : t >= intro + grow ? B_MIN + (bEnd - B_MIN) * growEase(1) : B_MIN + (bEnd - B_MIN) * growEase((t - intro) / grow));
    const fogKeys = (delay) => {
      const sm = [];
      for (let i = 0; ; i += 1) {
        const t = Math.min(D, i / 60);
        const { total, pointAt } = polyline(growB(t));
        const [x, y] = pointAt((((t + delay) % RUN_DUR) / RUN_DUR) * total);
        sm.push([t, (x - 540) * s, (y - 540) * s]);
        if (t >= D) break;
      }
      const kept = fitLinear(sm, 1.5 * s);
      return { translateX: track(D, kept.map(([t, x]) => [t, x, 'Linear'])), translateY: track(D, kept.map(([t, , y]) => [t, y, 'Linear'])) };
    };
    const FOG = 450 * s * Math.SQRT2;
    const fog = (k, name, c, a0, a1, delay) => ({
      key: k, type: 'shape', name, shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(FOG), shapeHeightPx: r4(FOG),
      shapeFillColor: rgba(c, 0),
      shapeBackground: { type: 'gradient', solidColor: hex(c), gradientCss: `radial-gradient(circle, ${rgba(c, a0)} 0%, ${rgba(c, a1)} 42%, ${rgba(c, 0)} 72%, ${rgba(c, 0)} 100%)` },
      trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },
      propertyKeyframes: { ...fogKeys(delay), opacity: cardIn(1) },
    });
    layers.push(fog('fogGrey', 'Fog grey', GREY_BLOOM, 0.13, 0.043, 1.76));
    layers.push(fog('fogMint', 'Fog mint', accent, 0.26, 0.1, 5.76));
    // the loop: Trim offset +100 % every 8 s (MotionFast's dash offset), wrapping at 100
    const loopKeys = track(D, wrapRamp(0, D, 0, 100 / RUN_DUR, 0, 100));
    const stroke = (k, name, color, { centre, spanPct, width, op, extra = {} }) => ({
      key: k, name, ...shapeBase, shapePathRenderMode: 'stroke', shapeFillColor: color,
      lineWidth: r4(width), lineCap: 'round', lineJoin: 'round',
      lineTrimStart: r4(centre - spanPct / 2), lineTrimEnd: r4(centre + spanPct / 2), lineTrimOffset: 0,
      ...extra,
      propertyKeyframes: { shapePath: outlineTrack, lineTrimOffset: loopKeys, opacity: cardIn(op) },
    });
    // the glow: MotionFast's [40, 60] dash, 24 / 30 px wide, blurred 22 px (a Gaussian of σ 22 s = Fast Blur's three
    // boxes of r: σ² = r² + r, its Blurriness counted per 1080 px of frame height), cut to the card
    const sigma = 22 * s;
    const blurriness = r4(((Math.sqrt(1 + 4 * sigma * sigma) - 1) / 2) * (1080 / H));
    const glow = (k, name, color, centre, width, op) => stroke(k, name, color, {
      centre, spanPct: 40, width: width * s, op,
      extra: {
        trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },
        effects: [{ id: 'fastBlur', eid: `${k}-blur`, enabled: true, mix: 100, params: { blurriness, iterations: 3, dimensions: 0, repeatEdges: 0 } }],
      },
    });
    layers.push(glow('glowGrey', 'Glow grey', rgba(GREY_BLOOM, 1), 22, 24, 0.14));
    layers.push(glow('glowMint', 'Glow mint', rgba(accent, 1), 72, 30, 0.3));
    // a runner: eight stacked dashes (6–20 % long) = one 20 % span, its opacity theirs over each other, fading at both ends
    const stackOp = (ops) => 1 - ops.reduce((a, o) => a * (1 - o), 1);
    const runner = (k, name, color, centre, op) => stroke(k, name, color, {
      centre, spanPct: 20, width: Math.max(1, s), op,
      extra: { lineStroke: { paint: { mode: 'fill', fadeIn: 40, fadeOut: 40 } } },
    });
    layers.push(runner('runnerGrey', 'Runner grey', rgba(GREY_LINE, 1), 22, r4(stackOp(W_OPACITY))));
    layers.push(runner('runnerMint', 'Runner mint', rgba(accent, 1), 72, r4(stackOp(G_OPACITY))));

    // ── text ──
    // a one-line text layer whose line starts at x (px, left) with its canvas 'middle' line at yMid (px): a centred
    // no-wrap line on its measured width (a text box wider than the frame would be held to it)
    const textLayer = (k, name, t0, text, color, size, weight, x, yMid, m, extra = {}) => {
      return {
        key: k, type: 'text', name, ...span(t0),
        textContent: text, textColor: color, textFontFamily: family, textFontWeight: weight,
        textFontSizeUnit: 'px', textFontSize: r4(size), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
        ...at(x + m.width / 2, yMid + dropOf(m)),
        ...extra,
      };
    };
    // a line's mask (MotionFast's clip): 0.06 em either side of the line, 0.1 em above its box to 0.28 em below it
    const matte = (k, name, t0, x, top, w, lineH, em) => {
      const mw = w + 0.12 * em, mh = lineH + 0.28 * em;
      return {
        key: k, type: 'shape', name, ...span(t0), shapeType: 'rectangle', shapeSizeUnit: 'px',
        shapeWidthPx: r4(Math.max(1, mw)), shapeHeightPx: r4(Math.max(1, mh)), shapeFillColor: '#ffffff',
        ...at(x - 0.06 * em + mw / 2, top - 0.1 * em + mh / 2),
      };
    };

    // version badge: fades (linear) and rises 22 px on the rise curve; a vertical gradient over 1.15 em, an accent glow
    const version = String(p.version || '').replace(/[\r\n]+/g, ' ');
    if (version.trim()) {
      const vSize = VER_SIZE * s;
      const vm = metric(M.ver ? 'ver' : null, version, vSize);
      const vh = VER_SIZE * 1.15 * s;
      const grad = [mixRgb(accent, [255, 255, 255], 0.52), mixRgb(accent, [255, 255, 255], 0.26), mixRgb(accent, [0, 0, 0], 0.11)];
      const t0 = lt(tVer), Dl = D - t0;
      layers.push(textLayer('version', 'Version', t0, version,
        `linear-gradient(180deg, ${rgba(grad[0], 1)} 0%, ${rgba(grad[1], 1)} 50%, ${rgba(grad[2], 1)} 100%)`, vSize, 700,
        VER_X * s, VER_Y * s + vh / 2, vm, {
          textLineHeight: 1.15,
          textShadowColor: rgba(accent, 0.45), textShadowBlur: r4(22 * s), textShadowX: 0, textShadowY: 0,
          propertyKeyframes: {
            translateY: track(Dl, [[tVer - t0, 22 * s, 'Custom', RISE], [tVer - t0 + TEXT_ANIM, 0, 'Linear']]),
            ...contentOpacity(t0, ramp(tVer, TEXT_ANIM), tVer + TEXT_ANIM),
          },
        }));
    }

    // headline: a layer per line, its words rising one after another out of the line's mask
    hlRows.forEach((row) => {
      if (!row.words.length) return;
      const first = row.words[0], last = row.words[row.words.length - 1];
      const t0 = lt(tHead + first.i * WORD_STAGGER);
      const text = row.words.map((w) => w.word).join(' ');
      const m = metric('hl.space', ' ', hlSize);
      const lineW = last.x + last.w - first.x;
      layers.push(matte(`hl[${row.li}].mask`, `Headline line ${row.li + 1} mask`, t0, first.x, row.top, lineW, hlLineH, hlSize));
      layers.push({
        ...textLayer(`hl[${row.li}]`, `Headline · line ${row.li + 1}`, t0, text, p.headlineColor, hlSize, 500, first.x, row.top + hlLineH / 2, { ...m, width: lineW }),
        trackMatte: { sourceId: `hl[${row.li}].mask`, mode: 'alpha' },
        textAnimators: [{
          aid: 'a1', name: 'Rise', enabled: true,
          range: { drive: 'time', animate: 'in', basedOn: 'words', order: 'forward', delay: r4(tHead + first.i * WORD_STAGGER - t0), stagger: WORD_STAGGER, duration: TEXT_ANIM, curve: 'Custom', bezier: RISE },
          effects: [{ pid: 'p1', type: 'position', enabled: true, x: 0, y: r4(1.3 * hlLineH), z: 0 }],
        }],
        ...(t0 < CARD_FADE ? { propertyKeyframes: contentOpacity(t0) } : {}),
      });
    });

    // the list: dot pop, each wrapped line rising out of its mask, the separator drawing in under the item
    const dotLight = mixRgb(accent, [255, 255, 255], 0.55), dotDark = mixRgb(accent, [0, 0, 0], 0.2);
    const SS = 4, dr = DOT_R * s, dbox = 2 * dr;
    const dot = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(dbox * SS)}" height="${r4(dbox * SS)}" viewBox="0 0 2 2"><defs><radialGradient id="g" cx="1" cy="1" r="1" fx="0.7" fy="0.6" fr="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${hex(dotLight)}"/><stop offset="0.55" stop-color="${hex(accent)}"/><stop offset="1" stop-color="${hex(dotDark)}"/></radialGradient></defs><circle cx="1" cy="1" r="1" fill="url(#g)"/></svg>`)}`;
    const itemSpaceM = itSpaceM;
    items.forEach((it, i) => {
      const start = starts[i];
      const t0 = lt(start), Dl = D - t0;
      const itemTop = it.topRef * s;
      // the dot: scale on MotionFast's overshoot curve (keys hold 1 + scale, a ƒx takes the 1 off: the key range stops
      // at 0.1), opacity over 0.35 s
      layers.push({
        key: `item[${i}].dot`, type: 'image', name: `Item ${i + 1} · dot`, src: dot, zoom: r6(1 / SS), ...span(t0),
        ...at((LIST_X + DOT_R) * s, itemTop + (ITEM_PAD + DOT_TOP + DOT_R) * s),
        propertyKeyframes: {
          scale: track(Dl, [[start - t0, 1, 'Custom', DOT_EASE], [start - t0 + DOT_DUR, 2, 'Linear']]),
          ...contentOpacity(t0, ramp(start, CARD_FADE), start + CARD_FADE),
        },
        propertyKeyframeFx: { scale: { type: 'custom', params: { code: 'value-1' } } },
      });
      it.lines.forEach((line, li) => {
        if (!line.text) return;
        const ls = start + li * LINE_STAGGER;
        const l0 = lt(ls), Dk = D - l0;
        const top = itemTop + ITEM_PAD * s + li * itemLineH;
        layers.push(matte(`item[${i}].line[${li}].mask`, `Item ${i + 1} · line ${li + 1} mask`, l0, textX, top, line.w, itemLineH, itSize));
        layers.push(textLayer(`item[${i}].line[${li}]`, `Item ${i + 1} · line ${li + 1}`, l0, line.text, p.itemColor, itSize, 400,
          textX, top + itemLineH / 2, { ...itemSpaceM, width: line.w }, {
            trackMatte: { sourceId: `item[${i}].line[${li}].mask`, mode: 'alpha' },
            propertyKeyframes: { translateY: track(Dk, [[ls - l0, 1.3 * itemLineH, 'Custom', RISE], [ls - l0 + TEXT_ANIM, 0, 'Linear']]), ...contentOpacity(l0) },
          }));
      });
      if (showLines && i < items.length - 1) {
        const ss = start + Math.max(0, durs[i] - SEP_EARLY);
        const s0 = lt(ss), Ds = D - s0;
        const h = Math.max(1, s), left = LIST_X * s, full = LIST_W * s;
        layers.push({
          key: `item[${i}].sep`, type: 'shape', name: `Separator ${i + 1}`, ...span(s0),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: 1, shapeHeightPx: r4(h), shapeFillColor: 'rgba(255,255,255,0.13)',
          panY: panY(itemTop + it.heightRef * s - h / 2), panX: panX(540 * s),
          propertyKeyframes: {
            shapeWidthPx: track(Ds, [[ss - s0, 1, 'Custom', RISE], [ss - s0 + SEP_DUR, full, 'Linear']]),
            ...contentOpacity(s0),
            translateX: track(Ds, [[ss - s0, left + 0.5 - 540 * s, 'Custom', RISE], [ss - s0 + SEP_DUR, left + full / 2 - 540 * s, 'Linear']]),
          },
        });
      }
    });

    if (estimated) warnings.push('No text metrics from the host: the words are laid out from an estimate (0.55 em a letter); lines may wrap or space differently.');
    return { duration: D, layers, warnings };
  },
};
