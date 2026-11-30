// Connected Steps (MotionFast `connected-steps`): step badges joined by a line that draws itself from badge to badge, a
// dot riding its tip, while the camera travels with it; every arrival plays a colour highlight under the label and a hit
// reaction on the pill. The count follows the list of steps.
//
// Built from ordinary layers, every word a user would retype a TEXT layer and a field:
//   Camera / World   two nulls: Camera sits where MotionFast parks a badge (the frame's centre, 52 % down) and carries
//                    the camera's tilt and zoom; World, under it, carries the camera's travel (minus its position).
//                    Everything below hangs off World, in MotionFast's 1080-reference world (× frame height / 1080).
//   Lead-in, Line k  the line: one path shape per cubic (MotionFast's own control points), its Trim end keyed on the
//                    draw; Dot   the dot at the tip (its place sampled along the line and fitted).
//   Badge i          a null at the badge (its ±4° turn, the entrance scale); Hit i under it (the hit reaction: move,
//                    turn, squash). Under Hit: the Pill, the Highlight (cut to the pill by a Pill matte), the Label
//                    (text) and the Icon (a picture).
// Motion that is not a plain eased move (the camera's pull toward the tip, the hit's rings, a fade under an entrance)
// is MotionFast's own function of time, keyed as fitted Custom pieces (cubic Hermite, within a fraction of a pixel).
//
// Text widths: a pill is as wide as its label, so the script asks the host to measure every label (measure()) and
// build() reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/connectedSteps.js).
const D0 = {
  steps: 'Build structure\nCreate rhythm\nShape meaning',
  pillColor: '#0b0b10', textColor: '#e9ebf2', textSize: 40, fontFamily: "'Poppins', sans-serif", fontWeight: 400,
  iconStyle: 'sparkle', iconColorA: '#000000', iconColorB: '#ffffff',
  direction: 'down', leadIn: true, lineColor: '#34343c', lineWidth: 3, dotSize: 15, curviness: 0.8, seed: 7,
  travel: 1.2, moveEase: 'smooth', crossStart: 1.1,
  highlightStyle: 'wipe', keepEnd: true, burstColor1: '#5f00d1', burstColor2: '#2140f0', burstColor3: '#0f8356',
  hitAnim: 'elastic', hitDuration: 1.25, hitEase: 'natural', hitLead: 0.12, hitPause: 0,
  tilt: 100, zoomOut: 100, hold: 0.95, speed: 1,
};
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const EASING_OPTIONS = opt([['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'],
  ['bounce', 'Bounce'], ['expo', 'Expo'], ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'],
  ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out']]);
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const select = (key, label, options) => ({ key, type: 'select', label, default: D0[key], options });
const fields = [
  { type: 'group', key: 'gSteps', label: 'Steps' },
  { key: 'steps', type: 'textarea', label: 'Steps — one line = one badge', default: D0.steps, rows: 4 },
  { type: 'group', key: 'gType', label: 'Typeface' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  select('fontWeight', 'Weight', opt([[400, 'Regular'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra Bold'], [900, 'Black']])),
  range('textSize', 'Text size', 24, 64, 1),
  { type: 'group', key: 'gBadge', label: 'Badge' },
  color('pillColor', 'Pill'),
  color('textColor', 'Text'),
  select('iconStyle', 'Icon', opt([['sparkle', 'Sparkle'], ['star', 'Star'], ['bolt', 'Bolt'], ['check', 'Check'], ['ring', 'Ring dot'], ['none', 'None']])),
  color('iconColorA', 'Icon gradient A'),
  color('iconColorB', 'Icon gradient B'),
  { type: 'group', key: 'gPath', label: 'Path & line' },
  select('direction', 'Flow direction', opt([['down', 'Down — top/bottom points'], ['up', 'Up — top/bottom points'], ['right', 'Right — side points'], ['left', 'Left — side points']])),
  { key: 'leadIn', type: 'switch', label: 'Lead-in line', default: D0.leadIn },
  color('lineColor', 'Line colour'),
  range('lineWidth', 'Line width', 1, 8, 0.5),
  range('dotSize', 'Dot size', 3, 16, 0.5),
  range('curviness', 'Curviness', 0.4, 1.6, 0.05),
  range('seed', 'Path variation', 1, 40, 1),
  { type: 'group', key: 'gTravel', label: 'Travel between points' },
  range('travel', 'Duration', 0.5, 2.5, 0.05, { suffix: 's' }),
  select('moveEase', 'Easing', EASING_OPTIONS),
  range('crossStart', 'Cross start', 0, 1.5, 0.05, { suffix: 's' }),
  { type: 'group', key: 'gHighlight', label: 'Highlight (under text)' },
  select('highlightStyle', 'Style', opt([['glow', 'Glow appears'], ['circle', 'Circular wipe glow'], ['wipe', 'Wipe reveal'], ['fill', 'Color transition'], ['none', 'None']])),
  { key: 'keepEnd', type: 'switch', label: 'Keep color at end', default: D0.keepEnd },
  color('burstColor1', 'Color 1'),
  color('burstColor2', 'Color 2'),
  color('burstColor3', 'Color 3'),
  { type: 'group', key: 'gHit', label: 'Hit animation' },
  select('hitAnim', 'On connect', opt([['none', 'None'], ['wiggle', 'Wiggle'], ['hit', 'Hit — knock & squash'], ['elastic', 'Elastic'], ['grow', 'Grow pulse']])),
  range('hitDuration', 'Duration', 0.3, 1.5, 0.05, { suffix: 's' }),
  select('hitEase', 'Easing', EASING_OPTIONS),
  range('hitLead', 'Start before contact', 0, 0.5, 0.01, { suffix: 's' }),
  range('hitPause', 'Pause after hit', 0, 2, 0.05, { suffix: 's' }),
  { type: 'group', key: 'gCamera', label: 'Camera' },
  range('tilt', 'Tilt', 0, 200, 5, { suffix: '%' }),
  range('zoomOut', 'Travel zoom-out', 0, 200, 5, { suffix: '%' }),
  { type: 'group', key: 'gTiming', label: 'Timing' },
  range('hold', 'Hold on step', 0.4, 2.5, 0.05, { suffix: 's' }),
  range('speed', 'Speed', 0.5, 2, 0.05),
];

const INTRO = 0.5, OUTRO = 0.8, END_HOLD = 0.45, ENTER = 0.45;
const STEP_DY = 1000, STEP_DX = 230, FOCUS_Y = 0.52, SEG_SAMPLES = 150;
const REQ_MAX = 128, REQ_TEXT = 256, REQ_CHARS = 4096;

const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const num = (v, d) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = 180 / Math.PI;

// ── MotionFast's easing functions (mtl.js getEase, easingEngine.js bezierEase) ────────────────────────────────────────
// The curve solved exactly (MotionFast's bisection stops at 1e-4 of x: fitted keys would chase that jitter; the smooth
// curve is within ~1e-4 of it)
function bezierEase(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => {
    x = Math.max(0, Math.min(1, x));
    let lo = 0, hi = 1;
    for (let i = 0; i < 52; i += 1) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; }
    return by((lo + hi) / 2);
  };
}
const TABLES = {
  elastic: '0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1',
  overshoot: '0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1',
  impulse: '0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1',
  swing: '0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1',
};
const sampled = (name) => { const v = TABLES[name].split(',').map(Number); return (t) => { t = clamp01(t); const i = t * (v.length - 1); const lo = Math.floor(i); const hi = Math.min(v.length - 1, lo + 1); return lerp(v[lo], v[hi], i - lo); }; };
const powerOut = (k) => (t) => 1 - Math.pow(1 - clamp01(t), k);
const easeOutCubic = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const easeInOutCubic = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
function getEase(name) {
  switch (name) {
    case 'power2': return powerOut(3);
    case 'power3': return powerOut(4);
    case 'power4': return powerOut(5);
    case 'back': return (t) => { t = clamp01(t); return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); };
    case 'bounce': return (t) => {
      t = clamp01(t);
      const n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
      if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
      t -= 2.625 / d1;
      return n1 * t * t + 0.984375;
    };
    case 'expo': return (t) => { t = clamp01(t); return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); };
    case 'natural': return bezierEase(0.8, 0, 0.2, 1);
    case 'slowDown': return bezierEase(0, 0, 0, 1);
    case 'elastic': case 'overshoot': case 'impulse': case 'swing': return sampled(name);
    case 'aeIn': case 'aeSnappy': return bezierEase(0.3141666673, 0, 0.0875000209, 1);
    case 'aeSmooth': return bezierEase(0.8820833270, 0, 0.2445833683, 1);
    case 'aeOut': case 'aeLate': return bezierEase(0.8699999754, 0, 0.6433336333, 1);
    default: return bezierEase(0.5, 0, 0, 1);
  }
}
const softInOut = bezierEase(0.45, 0, 0.55, 1);
const camSmooth = bezierEase(0.4, 0, 0.2, 1);
const noise = (x) => { const y = Math.sin(x) * 10000; return y - Math.floor(y); };

// ── keys ──────────────────────────────────────────────────────────────────────────────────────────────────────────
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
// A value f(t) over [t0, t1] as keys: cubic Hermite pieces (MotionFast's values and one-sided slopes at the ends, x
// handles ⅓ / ⅔, so a Custom key's curve is the cubic in time), halved until within tol; a kink can only sit on a break.
// A flat stretch is one Linear key. → [t, value, easing, bezier?] entries for track()
function fitTrack(f, t0, t1, tol, breaks = []) {
  const cuts = [...new Set([t0, ...breaks.filter((b) => b > t0 + 1e-6 && b < t1 - 1e-6), t1])].sort((a, b) => a - b);
  const out = [];
  const piece = (a, b, depth) => {
    const h = b - a, fa = f(a), fb = f(b);
    const e = Math.min(1e-4, h / 8);
    const da = ((f(a + e) - fa) / e) * h, db = ((fb - f(b - e)) / e) * h;
    const y1 = fa + da / 3, y2 = fb - db / 3;
    let worst = 0;
    for (let i = 1; i < 16; i += 1) {
      const u = i / 16, m = 1 - u;
      worst = Math.max(worst, Math.abs(m * m * m * fa + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * fb - f(a + u * h)));
    }
    const dy = fb - fa;
    const flat = Math.abs(dy) <= tol * 1e-3;
    let flatOk = false;
    if (flat) { flatOk = true; for (let i = 1; i < 16; i += 1) if (Math.abs(f(a + (i / 16) * h) - fa) > tol) { flatOk = false; break; } }
    const n1 = flat ? 0 : (y1 - fa) / dy, n2 = flat ? 0 : (y2 - fa) / dy;
    const ok = flat ? flatOk : worst <= tol && n1 >= -3 && n1 <= 4 && n2 >= -3 && n2 <= 4;
    if (!ok && depth < 14 && h > 2e-3) { piece(a, a + h / 2, depth + 1); piece(a + h / 2, b, depth + 1); return; }
    if (flat || !ok) out.push([a, fa, 'Linear']); else out.push([a, fa, 'Custom', [1 / 3, n1, 2 / 3, n2]]);
  };
  for (let i = 0; i + 1 < cuts.length; i += 1) piece(cuts[i], cuts[i + 1], 0);
  out.push([t1, f(t1), 'Linear']);
  // a run of equal Linear keys keeps its ends
  return out.filter((k, i) => !(i > 0 && i + 1 < out.length && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && k[1] === out[i - 1][1] && out[i + 1][1] === k[1]));
}
// a keyed value past a property's range: keys hold value / k, a ƒx multiplies back (ƒx results are not clamped)
function scaledTrack(D, entries, limit) {
  const big = Math.max(0, ...entries.map((e) => Math.abs(e[1])));
  if (big <= limit) return { keys: track(D, entries), fx: null };
  const k = Math.ceil(big / limit);
  return { keys: track(D, entries.map(([t, v, e, b]) => [t, v / k, e, b])), fx: { type: 'custom', params: { code: `value*${k}` } } };
}

// ── geometry (MotionFast's) ───────────────────────────────────────────────────────────────────────────────────────
const rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
function cubicAt(P, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]];
}
function sampleCubic(P) {
  const pts = [cubicAt(P, 0)], len = [0];
  let total = 0, prev = pts[0];
  for (let i = 1; i <= SEG_SAMPLES; i += 1) { const q = cubicAt(P, i / SEG_SAMPLES); total += Math.hypot(q[0] - prev[0], q[1] - prev[1]); len.push(total); pts.push(q); prev = q; }
  return { P, pts, len, total };
}
function alongSeg(seg, u) {
  const target = clamp01(u) * seg.total;
  let lo = 0, hi = seg.len.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (seg.len[m] < target) lo = m + 1; else hi = m; }
  const i = Math.max(1, lo);
  const l0 = seg.len[i - 1], l1 = seg.len[i];
  const f = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
  return [lerp(seg.pts[i - 1][0], seg.pts[i][0], f), lerp(seg.pts[i - 1][1], seg.pts[i][1], f)];
}
const parseSteps = (text) => { const rows = String(text == null ? '' : text).split('\n').map((x) => x.trim()).filter(Boolean); return rows.length ? rows : ['Step one']; };

function hexRgb(c) {
  const s = String(c || '').trim();
  const m = /rgba?\(([^)]+)\)/.exec(s);
  if (m) return m[1].split(',').slice(0, 3).map((x) => Math.round(Number(x)) || 0);
  let h = s.replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
  const v = parseInt(h.slice(0, 6), 16);
  return Number.isFinite(v) ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : [0, 0, 0];
}
const rgba = (c, a) => { const [r, g, b] = hexRgb(c); return `rgba(${r},${g},${b},${a})`; };
const svgUrl = (body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}`;

// the timeline at speed 1 (MotionFast's buildTimeline)
function timeline(p, N) {
  const hold = Number(p.hold) || D0.hold;
  const cross = Math.max(0, Number(p.crossStart) || 0);
  const effHold = Math.max(0.15, hold + Math.max(0, Number(p.hitPause) || 0) - cross);
  const travel = Number(p.travel) || D0.travel;
  const leadIn = p.leadIn === true;
  const leadDur = leadIn ? travel : INTRO;
  const connect = [];
  for (let i = 0; i < N; i += 1) connect.push(leadDur + i * (effHold + travel));
  const outroStart = connect[N - 1] + effHold;
  return { n: N, hold, effHold, travel, leadIn, leadDur, connect, outroStart, total: outroStart + OUTRO + END_HOLD };
}

function measureKeys(steps) {
  const keyOf = new Map();
  let chars = 0;
  const reqs = [];
  for (const label of steps) {
    if (keyOf.has(label)) continue;
    const len = Array.from(label).length;
    const ok = reqs.length < REQ_MAX && len <= REQ_TEXT && chars + len <= REQ_CHARS;
    keyOf.set(label, ok ? `label[${reqs.length}]` : null);
    if (ok) { reqs.push({ key: `label[${reqs.length}]`, text: label }); chars += len; }
  }
  return { keyOf, reqs };
}

export default {
  id: 'connected-steps',
  name: 'Connected Steps',
  category: 'UI Animation',
  v: 1,
  fields,
  // every label at the badge's font, at MotionFast's 1080-reference size
  measure({ settings }) {
    const p = { ...D0, ...settings };
    const { reqs } = measureKeys(parseSteps(p.steps));
    const ts = Number(p.textSize) || 40;
    return reqs.map((r) => ({ key: r.key, text: r.text, font: String(p.fontFamily || 'sans-serif'), size: ts, weight: Number(p.fontWeight) || 400 }));
  },
  build({ settings, frame, metrics }) {
    const p = { ...D0, ...settings };
    const { W, H } = frame;
    const warnings = [];
    const M = metrics || {};
    const steps = parseSteps(p.steps);
    const N = steps.length;
    const tl = timeline(p, N);
    const speed = Number(p.speed) || 1;
    const D = r4(Math.max(1, tl.total / speed));
    const s0 = H / 1080;                                  // world (1080-reference) units → px before the camera's zoom
    const ts = Number(p.textSize) || 40;
    const family = String(p.fontFamily || 'sans-serif');
    const weight = Number(p.fontWeight) || 400;
    const seedBase = (Number(p.seed) || 1) * 17.23;
    const curv = Number(p.curviness) || 1;
    const horiz = p.direction === 'right' || p.direction === 'left';
    const dirY = p.direction === 'up' ? -1 : 1;
    const dirX = p.direction === 'left' ? -1 : 1;
    const leadIn = p.leadIn === true;
    const moveEase = getEase(p.moveEase);
    const hitEase = getEase(p.hitEase);
    const rnd = (k) => noise(seedBase + k * 7.91) - 0.5;
    const { keyOf } = measureKeys(steps);
    let estimated = 0;
    const metric = (label) => {
      const m = keyOf.get(label) && M[keyOf.get(label)];
      if (m && Number.isFinite(m.width)) return { width: m.width, ascent: num(m.ascent, ts * 0.95), descent: num(m.descent, ts * 0.25), middle: num(m.middle, ts * 0.35) };
      estimated += 1;
      return { width: Array.from(label).length * 0.55 * ts, ascent: ts * 0.95, descent: ts * 0.25, middle: ts * 0.35 };
    };

    // ── MotionFast's world (buildWorld) ──
    const ph = ts * 2.9;
    const iconR = (p.iconStyle === 'none' || !p.iconStyle) ? 0 : ts * 0.7;
    const padX = ts * 1.25;
    const gap = iconR ? ts * 0.75 : 0;
    const badges = steps.map((label, i) => {
      const m = metric(label);
      const pw = padX + iconR * 2 + gap + m.width + padX;
      return { label, m, pw, ph, rz: rnd(i * 3 + 1) * 2 * (Math.PI / 180) * 4, cx: 0, cy: 0 };
    });
    for (let i = 1; i < N; i += 1) {
      const side = i % 2 ? -1 : 1;
      if (horiz) {
        const span = badges[i - 1].pw / 2 + badges[i].pw / 2;
        badges[i].cx = badges[i - 1].cx + dirX * (span + 460 + rnd(i * 5 + 2) * 220);
        badges[i].cy = badges[i - 1].cy + side * (STEP_DX + rnd(i * 5 + 3) * 160);
      } else {
        badges[i].cx = badges[i - 1].cx + side * (STEP_DX + rnd(i * 5 + 2) * 200);
        badges[i].cy = badges[i - 1].cy + dirY * (STEP_DY + rnd(i * 5 + 3) * 160);
      }
    }
    const anchor = (b, lx, ly) => { const [x, y] = rot(lx, ly, b.rz); return [b.cx + x, b.cy + y]; };
    badges.forEach((b, i) => {
      if (horiz) { b.entry = anchor(b, -dirX * b.pw / 2, 0); b.exit = anchor(b, dirX * b.pw / 2, 0); } else {
        const inSide = i === 0 ? 1 : (badges[i].cx > badges[i - 1].cx ? -1 : 1);
        b.entry = anchor(b, inSide * b.pw * 0.08, -dirY * b.ph / 2);
        b.exit = anchor(b, (i === N - 1 ? -1 : 1) * b.pw * 0.06, dirY * b.ph / 2);
      }
    });
    let introSeg = null;
    if (leadIn) {
      const A = badges[0].entry;
      const along = 520 + rnd(12) * 120;
      const lat = (300 + rnd(11) * 160) * curv;
      const start = horiz ? [A[0] - dirX * along, A[1] - lat] : [A[0] - lat, A[1] - dirY * along];
      const c1 = horiz ? [start[0] + dirX * along * 0.45, start[1] + lat * 0.55] : [start[0] + lat * 0.55, start[1] + dirY * along * 0.45];
      const c2 = horiz ? [A[0] - dirX * along * 0.42 * curv, A[1] + lat * 0.32] : [A[0] + lat * 0.32, A[1] - dirY * along * 0.42 * curv];
      introSeg = sampleCubic([start, c1, c2, A]);
    }
    const segs = [];
    for (let k = 1; k < N; k += 1) {
      const from = badges[k - 1], to = badges[k];
      const E = from.exit, A = to.entry;
      const dist = Math.hypot(A[0] - E[0], A[1] - E[1]);
      const reach2 = dist * (0.62 + rnd(k * 9 + 5) * 0.24) * curv;
      const latIn = dist * (0.38 + rnd(k * 9 + 6) * 0.2) * curv;
      let c1, c2;
      if (horiz) {
        const reach1 = dist * (0.45 + rnd(k * 9 + 4) * 0.2) * curv;
        const [ex, ey] = rot(dirX * reach1, 0, from.rz);
        c1 = [E[0] + ex, E[1] + ey + rnd(k * 9 + 7) * dist * 0.55 * curv];
        c2 = [A[0] - dirX * reach2, A[1] + (to.cy > from.cy ? -1 : 1) * latIn];
      } else {
        const reach1 = dist * (0.4 + rnd(k * 9 + 4) * 0.16) * curv;
        c1 = [E[0] + rnd(k * 9 + 7) * dist * 0.5 * curv, E[1] + dirY * reach1];
        c2 = [A[0] + (to.cx > from.cx ? -1 : 1) * latIn, A[1] - dirY * reach2];
      }
      segs.push(sampleCubic([E, c1, c2, A]));
    }
    badges.forEach((b, i) => {
      const src = i === 0 ? introSeg : segs[i - 1];
      if (!src) { b.hitDir = horiz ? [dirX, 0] : [0, dirY]; return; }
      const a = src.pts[src.pts.length - 4] || src.pts[0], z = src.pts[src.pts.length - 1];
      const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
      b.hitDir = [(z[0] - a[0]) / d, (z[1] - a[1]) / d];
    });

    // ── MotionFast's state, camera, hit and highlight at speed-1 time t ──
    const stateAt = (t) => {
      if (t < tl.leadDur) return { seg: -1, prog: 1, focus: 0, travelT: 0, kind: 'intro', leadProg: leadIn ? moveEase(clamp01(t / tl.leadDur)) : 1 };
      if (t >= tl.outroStart) return { seg: N - 2, prog: 1, focus: N - 1, travelT: 0, kind: 'outro' };
      const k = Math.min(N - 1, Math.floor((t - tl.leadDur) / (tl.effHold + tl.travel)));
      const local = t - tl.connect[k];
      if (local < tl.effHold || k === N - 1) return { seg: k - 1, prog: 1, focus: k, travelT: 0, kind: 'hold', holdT: clamp01(local / tl.effHold) };
      const q = clamp01((local - tl.effHold) / tl.travel);
      return { seg: k, prog: moveEase(q), focus: k, travelT: q, kind: 'travel' };
    };
    const tiltMul = (Number(p.tilt) || 0) / 100, zoomMul = (Number(p.zoomOut) || 0) / 100;
    const camTilt = (i) => rnd(i * 3 + 8) * 2 * (Math.PI / 180) * 3 * tiltMul;
    const cameraAt = (t) => {
      const st = stateAt(t);
      let x, y, rz, zoom;
      if (st.kind === 'travel') {
        const a = badges[st.focus], b = badges[st.focus + 1];
        const e = moveEase(st.travelT);
        x = lerp(a.cx, b.cx, e); y = lerp(a.cy, b.cy, e);
        const tip = alongSeg(segs[st.seg], st.prog);
        const pull = Math.sin(Math.PI * st.travelT) * 0.5;
        x = lerp(x, tip[0], pull); y = lerp(y, tip[1], pull);
        const swing = (st.focus % 2 ? -1 : 1) * Math.sin(Math.PI * clamp01(e)) * (Math.PI / 180) * 5 * tiltMul;
        rz = lerp(camTilt(st.focus), camTilt(st.focus + 1), e) + swing;
        zoom = 1 - Math.sin(Math.PI * clamp01(e)) * 0.13 * zoomMul;
      } else {
        const b = badges[st.focus];
        x = b.cx; y = b.cy; rz = camTilt(st.focus); zoom = 1;
        if (st.kind === 'hold') zoom = 1 + Math.sin(Math.PI * (st.holdT || 0)) * 0.02;
        if (st.kind === 'outro') { const q = clamp01((t - tl.outroStart) / (OUTRO + END_HOLD)); zoom = 1 + softInOut(q) * 0.05; rz *= 1 - q * 0.6; }
        if (st.kind === 'intro') zoom = 1 + (1 - camSmooth(clamp01(t / tl.leadDur))) * 0.04;
      }
      return { x, y, rz: -rz, zoom, st };
    };
    const impactResponse = (q, attack, freq, damp, phase) => {
      if (q <= 0) return 0;
      if (q < attack) return phase ? 0 : easeOutCubic(q / attack);
      const r = (q - attack) / (1 - attack);
      const amp = 1 - hitEase(r);
      if (!freq) return amp;
      return amp * Math.exp(-damp * r) * Math.cos(Math.PI * 2 * freq * r - (phase || 0));
    };
    const hitDur = Number(p.hitDuration) || 0.7, hitLead = Math.max(0, Number(p.hitLead) || 0);
    const hitAt = (t, i, b) => {
      const kind = p.hitAnim;
      const out = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
      if (!kind || kind === 'none') return out;
      const q = (t - (tl.connect[i] - hitLead)) / hitDur;
      if (q <= 0 || q >= 1) return out;
      const [hx, hy] = rot(b.hitDir[0], b.hitDir[1], -b.rz);
      const attack = Math.min(0.3, Math.max(0.06, hitLead / hitDur));
      if (kind === 'wiggle') out.rot = Math.cos(q * Math.PI * 6) * (1 - hitEase(q)) * 0.1;
      else if (kind === 'hit') {
        const k = impactResponse(q, attack, 1.05, 2.0);
        out.dx = hx * b.ph * 0.30 * k; out.dy = hy * b.ph * 0.30 * k; out.sx = 1 + 0.07 * k; out.sy = 1 - 0.09 * k;
      } else if (kind === 'elastic') {
        const k = impactResponse(q, attack, 2.6, 3.0);
        const w = impactResponse(q, attack, 2.6, 3.0, Math.PI / 2);
        out.sx = 1 + 0.18 * k + 0.055 * w; out.sy = 1 + 0.18 * k - 0.055 * w;
      } else if (kind === 'grow') out.sx = out.sy = 1 + 0.14 * impactResponse(q, attack, 0, 0);
      return out;
    };
    const enterAt = (t, i) => (i === 0 ? 1 : easeOutCubic(clamp01((t - (tl.connect[i - 1] + tl.effHold + tl.travel * 0.3)) / ENTER)));
    const win = tl.hold * 1.05;
    const keep = p.keepEnd !== false;
    const burstAt = (t, i) => { const st = tl.connect[i]; if (t < st) return 0; if (t > st + win) return keep ? 1 : 0; return clamp01((t - st) / win); };

    // ── layers (clip seconds = speed-1 seconds / speed) ──
    const layers = [];
    const T = (tc) => tc * speed;                          // clip seconds → MotionFast's clock
    const fit = (g, a, b, tol, breaks = []) => fitTrack((tc) => g(T(tc)), a / speed, b / speed, tol, breaks.map((x) => x / speed));
    const phases = [tl.leadDur, ...tl.connect.flatMap((c) => [c, c + tl.effHold]), tl.outroStart].filter((x) => x > 0 && x < tl.total);
    const startAt = (t0) => (t0 > 1e-6 ? { freeStart: r4(Math.min(t0 / speed, D - 0.1)) } : {});
    const l0 = (t0) => Math.max(0, Math.min(t0 / speed, D - 0.1));
    const shift = (entries, from) => entries.map(([t, v, e, b]) => [t - from, v, e, b]);
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });

    // the camera: Camera at the parked spot (tilt, zoom); World under it (the travel: minus the camera's place)
    const tolPx = 0.25;
    layers.push({
      key: 'camera', type: 'null', name: 'Camera', panY: r6((FOCUS_Y - 0.5) * 100),
      propertyKeyframes: {
        rotate: track(D, fit((t) => cameraAt(t).rz * DEG, 0, tl.total, 0.005, phases)),
        scale: track(D, fit((t) => cameraAt(t).zoom, 0, tl.total, 2e-4, phases)),
      },
    });
    const camX = scaledTrack(D, fit((t) => -cameraAt(t).x * s0, 0, tl.total, tolPx, phases), 1150);
    const camY = scaledTrack(D, fit((t) => -cameraAt(t).y * s0, 0, tl.total, tolPx, phases), 1150);
    layers.push({
      key: 'world', type: 'null', name: 'World', ...child('camera'),
      propertyKeyframes: { translateX: camX.keys, translateY: camY.keys },
      ...(camX.fx || camY.fx ? { propertyKeyframeFx: { ...(camX.fx ? { translateX: camX.fx } : {}), ...(camY.fx ? { translateY: camY.fx } : {}) } } : {}),
    });
    const at = (x, y) => ({ panX: r6(((x * s0) / W) * 100), panY: r6(((y * s0) / H) * 100) });

    // the line: a path shape per cubic, its Trim end following the draw
    const lw = Number(p.lineWidth) || 3, dotR = Number(p.dotSize) || 8;
    const line = (k, name, seg, prog, from, to) => {
      const P = seg.P;
      const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
      const pad = lw + 4;
      const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
      const bw = x1 - x0, bh = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const pt = (q, hIn, hOut) => ({ x: r4((q[0] - cx) / bw), y: r4((q[1] - cy) / bh), hIn: { x: r4(hIn[0] / bw), y: r4(hIn[1] / bh) }, hOut: { x: r4(hOut[0] / bw), y: r4(hOut[1] / bh) }, manual: true });
      const t0 = Math.max(0, from);
      const Dl = D - l0(t0);
      const trim = (t) => clamp01(prog(t)) * 100;
      return {
        key: k, type: 'shape', name, ...child('world'), ...startAt(t0), ...at(cx, cy),
        shapeType: 'path', shapePathRenderMode: 'stroke', shapeSizeUnit: 'px', shapeWidthPx: r4(bw * s0), shapeHeightPx: r4(bh * s0),
        shapePath: { points: [pt(P[0], [0, 0], [P[1][0] - P[0][0], P[1][1] - P[0][1]]), pt(P[3], [P[2][0] - P[3][0], P[2][1] - P[3][1]], [0, 0])], closed: false },
        shapeFillColor: p.lineColor, lineWidth: r4(lw * s0), lineCap: 'round', lineJoin: 'round', lineTrimStart: 0, lineTrimEnd: 0,
        propertyKeyframes: { lineTrimEnd: track(Dl, shift(fit(trim, t0, to, (0.2 / Math.max(1, seg.total)) * 100), l0(t0))) },
      };
    };
    if (introSeg) layers.push(line('intro', 'Lead-in', introSeg, (t) => (t < tl.leadDur ? moveEase(clamp01(t / tl.leadDur)) : 1), 0, tl.leadDur));
    segs.forEach((seg, k) => {
      const ts0 = tl.connect[k] + tl.effHold;   // segment k (badge k → k + 1) draws over the travel after badge k's hold
      layers.push(line(`seg[${k}]`, `Line ${k + 1}`, seg, (t) => { const st = stateAt(t); return st.seg > k ? 1 : st.seg === k ? st.prog : 0; }, ts0, Math.min(tl.total, ts0 + tl.travel)));
    });
    // the dot at the tip
    const dotAt = (t) => {
      const st = stateAt(t);
      if (st.seg < 0) {
        if (introSeg) { const u = st.leadProg == null ? 1 : st.leadProg; return u < 1 ? alongSeg(introSeg, u) : introSeg.pts[introSeg.pts.length - 1]; }
        return segs.length ? badges[0].exit : null;
      }
      const active = segs[Math.min(st.seg, segs.length - 1)];
      return st.prog < 1 ? alongSeg(active, st.prog) : active.pts[active.pts.length - 1];
    };
    if (introSeg || segs.length) {
      layers.push({
        key: 'dot', type: 'shape', name: 'Dot', ...child('world'),
        shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4(Math.max(1, dotR * s0)), shapeFillColor: p.lineColor,
        propertyKeyframes: {
          translateX: track(D, fit((t) => dotAt(t)[0] * s0, 0, tl.total, tolPx, phases)),
          translateY: track(D, fit((t) => dotAt(t)[1] * s0, 0, tl.total, tolPx, phases)),
        },
      });
    }

    // the badges
    const cols = [p.burstColor1, p.burstColor2, p.burstColor3];
    const style = p.highlightStyle;
    const SS = 3;
    // MotionFast makes the icon's gradient from (ix − r, −r) to (ix + r, r) and fills after moving to ix, so the gradient
    // sits ix to the side of the icon (its far colour covers most of it): kept, per badge
    const iconOf = (ix) => {
      if (!iconR) return null;
      const r = iconR, bx = r * 1.2;
      const g = `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${r4(ix - r)}" y1="${r4(-r)}" x2="${r4(ix + r)}" y2="${r4(r)}"><stop offset="0" stop-color="${p.iconColorA}"/><stop offset="1" stop-color="${p.iconColorB}"/></linearGradient></defs>`;
      const sparkle = (R) => { const w = R * 0.17; return `M0 ${r4(-R)}Q${r4(w)} ${r4(-w)} ${r4(R)} 0Q${r4(w)} ${r4(w)} 0 ${r4(R)}Q${r4(-w)} ${r4(w)} ${r4(-R)} 0Q${r4(-w)} ${r4(-w)} 0 ${r4(-R)}Z`; };
      let body;
      if (p.iconStyle === 'star') {
        const pts = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? r * 0.45 : r; return `${r4(Math.cos(a) * rad)} ${r4(Math.sin(a) * rad)}`; });
        body = `<path d="M${pts.join('L')}Z" fill="url(#g)"/>`;
      } else if (p.iconStyle === 'bolt') {
        const P = [[0.28, -1], [-0.5, 0.16], [-0.06, 0.16], [-0.28, 1], [0.5, -0.16], [0.06, -0.16]];
        body = `<path d="M${P.map(([x, y]) => `${r4(x * r)} ${r4(y * r)}`).join('L')}Z" fill="url(#g)"/>`;
      } else if (p.iconStyle === 'check') {
        body = `<path d="M${r4(-r * 0.62)} ${r4(0.05 * r)}L${r4(-r * 0.14)} ${r4(r * 0.5)}L${r4(r * 0.66)} ${r4(-r * 0.42)}" fill="none" stroke="url(#g)" stroke-width="${r4(r * 0.3)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else if (p.iconStyle === 'ring') {
        body = `<circle r="${r4(r * 0.74)}" fill="none" stroke="url(#g)" stroke-width="${r4(r * 0.22)}"/><circle r="${r4(r * 0.28)}" fill="url(#g)"/>`;
      } else {
        body = `<path d="${sparkle(r)}" fill="url(#g)"/><path d="${sparkle(r * 0.58)}" fill="${p.pillColor}" fill-opacity="0.85"/><path d="${sparkle(r * 0.3)}" fill="url(#g)"/>`;
      }
      return { src: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${r4(2 * bx * s0 * SS)}" height="${r4(2 * bx * s0 * SS)}" viewBox="${r4(-bx)} ${r4(-bx)} ${r4(2 * bx)} ${r4(2 * bx)}">${g}${body}</svg>`) };
    };
    badges.forEach((b, i) => {
      const bk = `badge[${i}]`, hk = `${bk}.hit`;
      const e0 = i === 0 ? 0 : tl.connect[i - 1] + tl.effHold + tl.travel * 0.3;
      const B0 = l0(e0), Db = D - B0;
      const breaksB = [e0, e0 + ENTER, tl.connect[i] - hitLead, tl.connect[i], tl.connect[i] - hitLead + hitDur];
      // the badge: its place and turn; the entrance's scale (0.92 → 1 on easeOutCubic)
      layers.push({
        key: bk, type: 'null', name: `Badge ${i + 1}`, ...child('world'), ...startAt(e0), ...at(b.cx, b.cy), rotateZ: r6(b.rz * DEG),
        ...(i > 0 ? { propertyKeyframes: { scale: track(Db, [[0, 0.92, 'Custom', [1 / 3, 1, 2 / 3, 1]], [ENTER / speed, 1, 'Linear']]) } } : {}),
      });
      // the hit: MotionFast's own reaction, fitted
      const hitKeys = {};
      if (p.hitAnim && p.hitAnim !== 'none') {
        const h0 = Math.max(e0, tl.connect[i] - hitLead), h1 = Math.min(tl.total, tl.connect[i] - hitLead + hitDur);
        const chan = (name, g, tol) => {
          const ent = fit((t) => g(hitAt(t, i, b)), Math.max(e0, h0 - 1e-3), h1, tol, [tl.connect[i] - hitLead + Math.min(0.3, Math.max(0.06, hitLead / hitDur)) * hitDur]);
          if (ent.some(([, v]) => Math.abs(v - g({ dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 })) > 1e-9)) hitKeys[name] = track(Db, shift(ent, B0));
        };
        chan('translateX', (h) => h.dx * s0, tolPx);
        chan('translateY', (h) => h.dy * s0, tolPx);
        chan('rotate', (h) => h.rot * DEG, 0.01);
        chan('scaleX', (h) => h.sx, 2e-4);
        chan('scaleY', (h) => h.sy, 2e-4);
      }
      layers.push({ key: hk, type: 'null', name: `Hit ${i + 1}`, ...child(bk), ...startAt(e0), ...(Object.keys(hitKeys).length ? { propertyKeyframes: hitKeys } : {}) });
      // what fades with the entrance (opacity is not inherited)
      const fadeIn = i > 0 ? { opacity: track(Db, [[0, 0, 'Custom', [1 / 3, 1, 2 / 3, 1]], [ENTER / speed, 1, 'Linear']]) } : {};
      const pill = (k, name, fill, extra = {}) => ({
        key: k, type: 'shape', name, ...child(hk), ...startAt(e0),
        shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(b.pw * s0), shapeHeightPx: r4(b.ph * s0), borderRadius: r4((b.ph / 2) * s0), shapeFillColor: fill,
        ...extra,
      });
      layers.push(pill(`${bk}.pill`, `Pill ${i + 1}`, p.pillColor, Object.keys(fadeIn).length ? { propertyKeyframes: fadeIn } : {}));
      // the highlight, under the label, cut to the pill
      if (style && style !== 'none') {
        const col = cols[i % 3] || p.burstColor1;
        const org = (i === 0 && !leadIn) ? b.exit : b.entry;
        const [lx, ly] = rot(org[0] - b.cx, org[1] - b.cy, -b.rz);
        const c0 = tl.connect[i];
        const hEnd = keep ? tl.total : Math.min(tl.total, c0 + win);
        const H0 = l0(c0), Dh = (keep ? D : Math.min(D, hEnd / speed + 1e-4)) - H0;
        const span = { ...startAt(c0), ...(keep ? {} : { trimEnd: r4(Dh) }) };
        const grow = (t) => easeOutCubic(clamp01(burstAt(t, i) / 0.3));
        const fade = (t) => { const u = burstAt(t, i); return keep ? 1 : (u < 0.4 ? 1 : 1 - easeInOutCubic((u - 0.4) / 0.5)); };
        const alpha = (g) => track(Dh, shift(fit((t) => (t > hEnd ? 0 : enterAt(t, i) * g(t)), c0, hEnd, 0.002, [c0 + 0.3 * win, c0 + 0.4 * win, c0 + 0.42 * win, c0 + 0.52 * win, c0 + 0.9 * win, c0 + 0.94 * win]), H0));
        const matte = `${bk}.matte`;
        const cut = { trackMatte: { sourceId: matte, mode: 'alpha' } };
        let hl;
        if (style === 'fill') {
          hl = pill(`${bk}.hl`, `Highlight ${i + 1}`, col, { ...span, propertyKeyframes: { opacity: alpha((t) => grow(t) * fade(t)) } });
        } else {
          layers.push({ ...pill(matte, `Pill matte ${i + 1}`, '#ffffff'), ...span });
          if (style === 'wipe') {
            const fromLeft = lx <= 0;
            const tail = b.pw * 0.22, len = b.pw + 2 + tail;
            // one strip: solid, then the feather fading to the leading edge; its leading edge rides the sweep
            const edge = (t) => { const wp = easeInOutCubic(clamp01(burstAt(t, i) / 0.34)); const sweep = (b.pw + tail) * wp; return fromLeft ? -b.pw / 2 + sweep : b.pw / 2 - sweep; };
            const cxOf = (t) => (fromLeft ? edge(t) - len / 2 : edge(t) + len / 2) * s0;
            const solid = r4(((b.pw + 2) / len) * 100);
            hl = {
              key: `${bk}.hl`, type: 'shape', name: `Highlight ${i + 1}`, ...child(hk), ...span, ...cut,
              shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(len * s0), shapeHeightPx: r4(b.ph * s0), shapeFillColor: col,
              shapeBackground: { type: 'gradient', solidColor: col, gradientCss: `linear-gradient(${fromLeft ? 90 : 270}deg, ${rgba(col, 1)} 0%, ${rgba(col, 1)} ${solid}%, rgba(0,0,0,0) 100%)` },
              propertyKeyframes: {
                translateX: track(Dh, shift(fit(cxOf, c0, Math.min(hEnd, c0 + 0.34 * win), 0.1, []).concat([[hEnd, cxOf(hEnd), 'Linear']]), H0)),
                opacity: alpha(fade),
              },
            };
          } else {
            // glow / circle: a radial blob from the point the line lands on (the app's radial gradient reaches its box's
            // corners, so the box is 2R and MotionFast's stops sit at 1/√2 of theirs)
            const glow = style === 'glow';
            const R1 = glow ? Math.max(b.pw, b.ph) * 0.9 : b.pw * 1.05;
            const Rof = (t) => {
              if (glow) return Math.max(1, R1 * grow(t));
              const wp = easeInOutCubic(clamp01(burstAt(t, i) / 0.42));
              return Math.max(1, b.ph * 0.35 + (b.pw * 1.05 - b.ph * 0.35) * wp);
            };
            const stop = (f) => `${r4((f / Math.SQRT2) * 100)}%`;
            const mid = glow ? 0.45 : 0.62;
            const circleFade = (t) => { const u = burstAt(t, i); return keep ? 1 : (u < 0.52 ? 1 : 1 - easeInOutCubic((u - 0.52) / 0.42)); };
            hl = {
              key: `${bk}.hl`, type: 'shape', name: `Highlight ${i + 1}`, ...child(hk), ...span, ...cut,
              shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(2 * R1 * s0), shapeHeightPx: r4(2 * R1 * s0), shapeFillColor: rgba(col, 0),
              shapeBackground: { type: 'gradient', solidColor: col, gradientCss: `radial-gradient(circle, ${rgba(col, 1)} 0%, ${rgba(col, 1)} ${stop(mid)}, rgba(0,0,0,0) ${stop(1)}, rgba(0,0,0,0) 100%)` },
              ...at(lx, ly),
              propertyKeyframes: {
                shapeWidthPx: track(Dh, shift(fit((t) => 2 * Rof(t) * s0, c0, hEnd, 0.2, [c0 + 0.3 * win, c0 + 0.42 * win]), H0)),
                shapeHeightPx: track(Dh, shift(fit((t) => 2 * Rof(t) * s0, c0, hEnd, 0.2, [c0 + 0.3 * win, c0 + 0.42 * win]), H0)),
                opacity: alpha((t) => (glow ? 0.85 * fade(t) : 0.95 * circleFade(t))),
              },
            };
            // (MotionFast's glow and circle are drawn even while their wash has faded: nothing else differs)
          }
        }
        layers.push(hl);
      }
      // the label: its left end where MotionFast's is, its 'middle' line at 2 % of the pill's height below the centre
      // (a centred line on its measured width: a wide text box would be held to the frame)
      const textX = -b.pw / 2 + padX + iconR * 2 + gap;
      const drop = b.m.middle - (b.m.ascent - b.m.descent) / 2;
      layers.push({
        key: `${bk}.label`, type: 'text', name: `Label ${i + 1}`, ...child(hk), ...startAt(e0),
        textContent: b.label, textColor: p.textColor, textFontFamily: family, textFontWeight: weight,
        textFontSizeUnit: 'px', textFontSize: r4(ts * s0), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
        ...at(textX + b.m.width / 2, b.ph * 0.02 + drop),
        ...(Object.keys(fadeIn).length ? { propertyKeyframes: fadeIn } : {}),
      });
      const icon = iconOf(-b.pw / 2 + padX + iconR);
      if (icon) {
        layers.push({
          key: `${bk}.icon`, type: 'image', name: `Icon ${i + 1}`, src: icon.src, zoom: r6(1 / SS), ...child(hk), ...startAt(e0),
          ...at(-b.pw / 2 + padX + iconR, 0),
          ...(Object.keys(fadeIn).length ? { propertyKeyframes: fadeIn } : {}),
        });
      }
    });

    if (estimated) warnings.push('No text metrics from the host: the pills are sized from an estimate (0.55 em a letter); a label may not fit its pill.');
    return { duration: D, layers, warnings };
  },
};
