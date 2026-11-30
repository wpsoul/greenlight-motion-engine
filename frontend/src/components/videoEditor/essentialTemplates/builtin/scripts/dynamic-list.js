// Dynamic List (MotionFast `dynamic-list`): a vertical list scrolls one row per item so the active line sits in a fixed
// band; the active line owns ONE media plate on the left margin. On every change the plate flashes to a light plate,
// the list moves one row, the plate scales open and the photo + the line wipe in left → right; two hairline rails ride
// the plate's edges, a soft beam lights the band, and the whole scene settles out of a slow drift zoom.
//
// Built from ordinary layers, every item a TEXT layer:
//   Drift            a null at MotionFast's drift pivot: the slow settle (scale) of everything.
//   Guide / Rails    the guide column and the two rails (+ the flash running along each rail), the beam (Add).
//   List             a null that scrolls the rows (−offset × row height).
//   Row j            per item: Ghost (the idle line: idle ink, opacity, distance fade, idle blur), Lit (the active ink,
//                    revealed through its wipe matte: a gradient shape whose stops are MotionFast's coverage), Shine
//                    (the glow run: Add, through a moving band matte). "Words" / "Chars" reveal: a text layer per word /
//                    letter for the lit line (each its own stagger, slide, rise and blur).
//   Plate i          per item: a null at the plate's scale origin (its open / close scale, its handoff), the bloom (Add),
//                    the light plate (gradient), the photo (media, cover-fitted, its soft wipe as a matte), the specular
//                    sweep (Add, cut to the plate), the flash veil and the hairline.
// Every value is MotionFast's own function of time, keyed as fitted cubic pieces (exact eases, jumps as Hold keys).
//
// Text widths: the plate and the reveal follow each line's width, so the script asks the host to measure every item
// (measure()) and build() reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/dynamicList.js).
const D0 = {
  items: 'Landing pages\nSaaS products\nInternal tools\nAI apps\nMarketplaces\nAutomations',
  changeStyle: 'flash', hold: 1.1, scrollDur: 0.5, scrollEase: 'aeSmooth', openDur: 0.75, openEase: 'power3', plateMin: 0.68,
  closeLead: 0.26, closeEase: 'aeIn', intro: true,
  handoff: 'scaleFade', handoffOutEase: 'aeIn', handoffInEase: 'aeOut', handoffOverlap: 0.35, handoffSpan: 1, handoffMin: 0.5,
  plateOrigin: 'center', textFollowsPlate: false,
  textMode: 'wipe', textDelay: 0.08, textDur: 1, textEase: 'power2', textSoft: 0.26, textStagger: 0.1, textSlide: 70, textRise: 0, shine: 0.32,
  textOutMode: 'fade', textOutDur: 0.45, textOutEase: 'aeIn', hideActiveIdle: true,
  flashColor: '#eaf4ff', flashStrength: 0.15, flashDur: 0.4, imgDur: 0.46, imgSoft: 0.34, bloom: 0.55, beam: 0.62, beamColor: '#8ec8ff', spec: 0.45,
  rowH: 24.8, activeY: 50, marginX: 9.2, idleIndent: 4.5, gap: 4.5, thumbAspect: 1.7778, thumbFill: 1, thumbRadius: 6, plateSide: 'left',
  layout: 'auto', stackSplit: 60,
  fontFamily: '-apple-system, "Helvetica Neue", Inter, sans-serif', fontWeight: 300, fontSize: 60, tracking: 0,
  ink: '#f2f7ff', idleInk: '#d8e8ff', idleAlpha: 0.24, idleBlur: 3, distFade: 0.34,
  bandLines: true, guideCol: true, lineColor: '#bcd8ff', lineAlpha: 0.5, drift: 2,
};
const TAIL = 0.45;
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const EASING_OPTIONS = opt([['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'], ['expo', 'Expo'],
  ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'], ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out']]);
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const select = (key, label, options, extra = {}) => ({ key, type: 'select', label, default: D0[key], options, ...extra });
const ease = (key, label, extra = {}) => select(key, label, EASING_OPTIONS, extra);
const sw = (key, label, extra = {}) => ({ key, type: 'switch', label, default: D0[key], ...extra });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const fields = [
  { type: 'group', key: 'gContent', label: 'Content' },
  { key: 'items', type: 'textarea', label: 'List items (one per line)', default: D0.items, rows: 6 },
  { key: 'media', type: 'media', label: 'Media, one per item (fewer cycle; none = the light plate)', slots: { from: 'media', max: 32 }, accept: 'media', ifFewer: 'reuse' },
  { type: 'group', key: 'gMotion', label: 'Motion' },
  select('changeStyle', 'Change Style', opt([['flash', 'Flash cut'], ['scroll', 'Scroll (eased slide)'], ['push', 'Push (overshoot)']])),
  range('hold', 'Hold / Item', 0.3, 4, 0.05, { suffix: 's' }),
  range('scrollDur', 'Scroll Duration', 0.02, 1.2, 0.01, { suffix: 's' }),
  ease('scrollEase', 'Scroll Ease'),
  range('openDur', 'Plate Open', 0.05, 1.6, 0.01, { suffix: 's' }),
  ease('openEase', 'Plate Ease'),
  range('plateMin', 'Plate Min Scale', 0.2, 1, 0.01),
  range('closeLead', 'Close Lead', 0.02, 1, 0.01, { suffix: 's' }),
  ease('closeEase', 'Close Ease'),
  sw('intro', 'Intro From Below'),
  { type: 'group', key: 'gHandoff', label: 'Handoff (Scroll & Push)' },
  select('handoff', 'Handoff', opt([['scaleFade', 'Scale + fade'], ['scale', 'Scale only'], ['crossfade', 'Crossfade only'], ['hard', 'Off — plate pops at plate min']])),
  range('handoffMin', 'Handoff Min Scale', 0, 0.9, 0.01),
  ease('handoffOutEase', 'Out Ease'),
  ease('handoffInEase', 'In Ease'),
  range('handoffOverlap', 'Overlap', 0, 1, 0.02),
  range('handoffSpan', 'Span', 0.4, 2.5, 0.05, { suffix: '×' }),
  select('plateOrigin', 'Scale Origin', opt([['center', 'Centre'], ['left', 'Left edge (pinned)'], ['bottomLeft', 'Bottom-left']])),
  sw('textFollowsPlate', 'Text Rides The Plate'),
  { type: 'group', key: 'gTextIn', label: 'Text Reveal' },
  select('textMode', 'Mode', opt([['wipe', 'Soft wipe + glow run'], ['words', 'Words stagger'], ['chars', 'Chars stagger'], ['fade', 'Fade only']])),
  range('textDelay', 'Delay', 0, 0.8, 0.01, { suffix: 's' }),
  range('textDur', 'Duration', 0.06, 1.8, 0.01, { suffix: 's' }),
  ease('textEase', 'Ease'),
  range('textSoft', 'Wipe Softness', 0.02, 0.7, 0.01, { showIf: { key: 'textMode', equals: 'wipe' } }),
  range('shine', 'Glow Run', 0, 1, 0.02, { showIf: { key: 'textMode', equals: 'wipe' } }),
  range('textStagger', 'Stagger', 0, 0.5, 0.005, { suffix: 's' }),
  range('textSlide', 'Slide', 0, 260, 2, { suffix: 'px' }),
  range('textRise', 'Rise', -120, 120, 2, { suffix: 'px' }),
  { type: 'group', key: 'gTextOut', label: 'Text Out' },
  select('textOutMode', 'Out Mode', opt([['fade', 'Fade back to idle'], ['wipe', 'Wipe out'], ['slide', 'Slide out'], ['off', 'Off — stays lit to the cut']])),
  range('textOutDur', 'Out Duration', 0.05, 1.5, 0.01, { suffix: 's' }),
  ease('textOutEase', 'Out Ease'),
  sw('hideActiveIdle', 'Hide Idle State On Active Line'),
  { type: 'group', key: 'gHighlight', label: 'Highlight On Change' },
  color('flashColor', 'Flash Color'),
  range('flashStrength', 'Flash Strength', 0, 1, 0.02),
  range('flashDur', 'Flash Decay', 0.04, 1.4, 0.01, { suffix: 's' }),
  range('imgDur', 'Photo Wipe-In', 0.02, 1.6, 0.01, { suffix: 's' }),
  range('imgSoft', 'Photo Wipe Soft', 0.02, 0.8, 0.01),
  range('bloom', 'Plate Bloom', 0, 1, 0.02),
  range('beam', 'Beam Strength', 0, 1, 0.02),
  color('beamColor', 'Beam Color'),
  range('spec', 'Specular Sweep', 0, 1, 0.02),
  { type: 'group', key: 'gLayout', label: 'Layout' },
  range('rowH', 'Row Height', 12, 42, 0.5, { suffix: '%' }),
  range('activeY', 'Active Y', 20, 80, 1, { suffix: '%' }),
  range('marginX', 'Left Margin', 0, 30, 0.5, { suffix: '%' }),
  range('idleIndent', 'Idle Indent', 0, 20, 0.5, { suffix: '%' }),
  range('gap', 'Text Gap', 0, 14, 0.2, { suffix: '%' }),
  select('thumbAspect', 'Plate Aspect', opt([[1.7778, '16 : 9'], [1.5, '3 : 2'], [1.3333, '4 : 3'], [1, '1 : 1'], [0.75, '3 : 4'], [0.5625, '9 : 16']])),
  range('thumbFill', 'Plate Fill', 0.4, 1.15, 0.01),
  range('thumbRadius', 'Plate Radius', 0, 48, 1, { suffix: 'px' }),
  select('plateSide', 'Plate Side', opt([['left', 'Left of text'], ['right', 'Right of text']])),
  select('layout', 'Layout', opt([['auto', 'Auto (stack when tall)'], ['row', 'Row — plate beside text'], ['stacked', 'Stacked — plate above text']])),
  range('stackSplit', 'Stack Split', 35, 85, 1, { suffix: '%' }),
  { type: 'group', key: 'gType', label: 'Type & Colors' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  select('fontWeight', 'Weight', opt([[200, 'Extra Light'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold']])),
  range('fontSize', 'Text Size', 25, 110, 1, { suffix: '%' }),
  range('tracking', 'Tracking', -6, 12, 0.2, { suffix: '%' }),
  color('ink', 'Active Ink'),
  color('idleInk', 'Idle Ink'),
  range('idleAlpha', 'Idle Opacity', 0, 0.7, 0.01),
  range('idleBlur', 'Idle Blur', 0, 18, 0.5, { suffix: 'px' }),
  range('distFade', 'Distance Fade', 0, 1, 0.02),
  { type: 'group', key: 'gGuides', label: 'Guides' },
  sw('bandLines', 'Plate Rails'),
  sw('guideCol', 'Guide Column'),
  color('lineColor', 'Line Color'),
  range('lineAlpha', 'Line Opacity', 0, 1, 0.02),
  range('drift', 'Drift Zoom', 0, 12, 0.2, { suffix: '%' }),
];

const DEG = 180 / Math.PI;
const MAX_LAYERS = 398;
const TOL_PX = 0.15, TOL_A = 0.003;   // fitted keys: px, opacity
const REQ_MAX = 128, REQ_TEXT = 256, REQ_CHARS = 4096;
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const splitLines = (t) => String(t || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const rgbOf = (hex) => { const n = parseInt(String(hex || '#ffffff').slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${r4(clamp01(a))})`;
const hexA = (hex, a) => rgba(rgbOf(hex), a);
const mixRgb = (a, b, k) => { const pa = rgbOf(a), pb = rgbOf(b); return [0, 1, 2].map((i) => Math.round(lerp(pa[i], pb[i], k))); };
const colOf = (v) => `#${v.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('')}`;
const svgUrl = (body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}`;

// ── MotionFast's eases (mtl.js getEase), the beziers solved exactly ──────────────────────────────────────────────────
function bezierEase(p1x, p1y, p2x, p2y) {
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => { x = clamp01(x); let lo = 0, hi = 1; for (let i = 0; i < 48; i += 1) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; } return by((lo + hi) / 2); };
}
const table = (s) => s.split(',').map(Number);
const ELASTIC = table('0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1');
const OVERSHOOT = table('0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1');
const IMPULSE = table('0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1');
const SWING = table('0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1');
const sampled = (vals) => (t) => { t = clamp01(t); const i = t * (vals.length - 1); const lo = Math.floor(i); const hi = Math.min(vals.length - 1, lo + 1); return lerp(vals[lo], vals[hi], i - lo); };
const powerOut = (k) => (t) => 1 - Math.pow(1 - clamp01(t), k);
const backOut = (t) => { t = clamp01(t); const c1 = 1.70158; return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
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
const EASES = {
  smooth: () => bezierEase(0.5, 0, 0, 1), power2: () => powerOut(3), power3: () => powerOut(4), power4: () => powerOut(5),
  back: () => backOut, bounce: () => bounceOut, expo: () => (t) => (clamp01(t) === 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t))),
  natural: () => bezierEase(0.8, 0, 0.2, 1), slowDown: () => bezierEase(0, 0, 0, 1),
  elastic: () => sampled(ELASTIC), overshoot: () => sampled(OVERSHOOT), impulse: () => sampled(IMPULSE), swing: () => sampled(SWING),
  aeIn: () => bezierEase(...AE.aeIn), aeSmooth: () => bezierEase(...AE.aeSmooth), aeOut: () => bezierEase(...AE.aeOut),
  aeLate: () => bezierEase(...AE.aeOut), aeSnappy: () => bezierEase(...AE.aeIn),
};
const easeMemo = new Map();
const getEase = (name) => { const k = EASES[name] ? name : 'smooth'; if (!easeMemo.has(k)) easeMemo.set(k, EASES[k]()); return easeMemo.get(k); };
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInCubic = (t) => clamp01(t) ** 3;

// ── keys: any function of time as fitted cubic pieces ─────────────────────────────────────────────────────────────
// F(t) → number[] (components in units where `tol[c]` is the allowed error). One piece = one Custom bezier with x
// handles at ⅓ / ⅔ (a cubic in time) shared by every component (each must be affine in it, else the piece splits); a
// jump (found by scanning, located by bisection) is a Hold key 1 ms before it and the new value ½ ms before it.
function fitVec(F, t0, t1, tol, breaks = []) {
  const dim = F(t0).length;
  const tl = Array.isArray(tol) ? tol : new Array(dim).fill(tol);
  const err = (a, b) => { let m = 0; for (let c = 0; c < dim; c += 1) m = Math.max(m, Math.abs(a[c] - b[c]) / tl[c]); return m; };
  // jumps
  const jumps = [];
  const step = 1 / 480;
  const ts = [];
  for (let t = t0; t < t1 - 1e-9; t += step) ts.push(t);
  ts.push(t1);
  const vs = ts.map(F);
  const dv = ts.slice(1).map((_, i) => err(vs[i], vs[i + 1]));
  for (let i = 0; i < dv.length; i += 1) {
    if (!(dv[i] > 1)) continue;
    const nb = Math.max(i > 0 ? dv[i - 1] : 0, i + 1 < dv.length ? dv[i + 1] : 0);
    if (dv[i] < 4 * nb) continue;                  // a fast move, not a jump
    let a = ts[i], b = ts[i + 1], fa = vs[i];
    for (let k = 0; k < 40 && b - a > 2e-7; k += 1) { const m = (a + b) / 2, fm = F(m); if (err(fa, fm) > 0.5) b = m; else { a = m; fa = fm; } }
    if (err(F(a), F(b)) > 0.5 && b - t0 > 0.002 && t1 - b > 0.002) jumps.push(b);
  }
  const cuts = [...new Set([t0, ...breaks.filter((b) => b > t0 + 1e-6 && b < t1 - 1e-6), ...jumps, t1].map((v) => Math.round(v * 1e7) / 1e7))].sort((a, b) => a - b);
  const isJump = new Set(jumps.map((v) => Math.round(v * 1e7) / 1e7));
  const out = [];
  const piece = (a, b, G, depth) => {
    const h = b - a, fa = G(a), fb = G(b);
    const e = Math.min(1e-4, h / 8);
    const da = G(a + e), db = G(b - e);
    // the dominant component sets the handles
    let dom = 0, big = -1;
    for (let c = 0; c < dim; c += 1) { const s = Math.abs(fb[c] - fa[c]) / tl[c]; if (s > big) { big = s; dom = c; } }
    const flat = big <= 1e-3;
    let ok = true, n1 = 0, n2 = 0;
    if (flat) { for (let i = 1; i < 16 && ok; i += 1) if (err(G(a + (i / 16) * h), fa) > 1) ok = false; }
    else {
      const dy = fb[dom] - fa[dom];
      n1 = ((((da[dom] - fa[dom]) / e) * h) / 3) / dy; n2 = 1 - ((((fb[dom] - db[dom]) / e) * h) / 3) / dy;
      ok = n1 >= -3 && n1 <= 4 && n2 >= -3 && n2 <= 4;
      for (let i = 1; i < 16 && ok; i += 1) {
        const u = i / 16, m = 1 - u, B = 3 * m * m * u * n1 + 3 * m * u * u * n2 + u * u * u;
        const v = G(a + u * h);
        for (let c = 0; c < dim; c += 1) if (Math.abs(fa[c] + (fb[c] - fa[c]) * B - v[c]) > tl[c]) { ok = false; break; }
      }
    }
    if (!ok && depth < 16 && h > 1e-3) { piece(a, a + h / 2, G, depth + 1); piece(a + h / 2, b, G, depth + 1); return; }
    if (flat || !ok) out.push([a, fa, 'Linear']); else out.push([a, fa, 'Custom', [1 / 3, n1, 2 / 3, n2]]);
  };
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i], b = cuts[i + 1];
    const jumpEnd = isJump.has(b);
    const bEnd = jumpEnd ? b - 0.001 : b;
    const start = i > 0 && isJump.has(a) ? a - 0.0005 : a;
    // a segment after a jump starts ½ ms early with the new value
    const G = (t) => F(Math.max(a, Math.min(t, jumpEnd ? b - 1e-6 : b)));
    const first = out.length;
    if (bEnd > start + 1e-6) piece(start, bEnd, G, 0);
    if (jumpEnd) out.push([bEnd, G(bEnd), 'Hold']);
    if (out.length === first) out.push([start, G(start), 'Linear']);
  }
  out.push([t1, F(t1), 'Linear']);
  // drop Linear keys inside a flat run
  return out.filter((k, i) => !(i > 0 && i + 1 < out.length && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && err(k[1], out[i - 1][1]) < 1e-6 && err(out[i + 1][1], k[1]) < 1e-6));
}
// entries → a track for a layer starting at t0, L seconds long (positions in % of its span)
function trackOf(t0, L, entries, fmt = (v) => v) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) {
    const position = r4(Math.min(100, Math.max(0, ((t - t0) / L) * 100)));
    const val = fmt(v);
    const k = { position, value: typeof val === 'number' ? String(r6(val)) : String(val), easing: e || 'Linear' };
    if (e === 'Custom' && Array.isArray(b)) k.bezier = b.map((x) => r4(x));
    byPos.set(position, k);
  }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}
const isConst = (entries, tol = 1e-9) => entries.every((k) => k[1].every((v, c) => Math.abs(v - entries[0][1][c]) <= tol));

const itemsOf = (p) => { const rows = splitLines(p.items); return rows.length ? rows : ['—']; };
function measureKeys(items) {
  const keyOf = new Map(), reqs = [];
  let chars = 0;
  for (const it of items) {
    if (keyOf.has(it)) continue;
    const len = Array.from(it).length;
    const ok = reqs.length < REQ_MAX && len <= REQ_TEXT && chars + len <= REQ_CHARS;
    keyOf.set(it, ok ? `item[${reqs.length}]` : null);
    if (ok) { reqs.push({ key: `item[${reqs.length}]`, text: it }); chars += len; }
  }
  return { keyOf, reqs };
}
// the layout every part reads (MotionFast's draw(), its constants per frame)
function layoutOf(p, W, H) {
  const stacked = p.layout === 'stacked' || (p.layout === 'auto' && W / H < 1.2);
  const split = stacked ? num(p.stackSplit, 60) / 100 : 0;
  const rowH = H * (num(p.rowH, 24.8) / 100) * (stacked ? 1.5 : 1);
  const mx = W * (num(p.marginX, 9.2) / 100);
  const pctFont = num(p.fontSize, 60) / 100;
  const fs = stacked ? rowH * (1 - split) * 0.68 * (pctFont / 0.6) : rowH * pctFont;
  return {
    stacked, split, rowH, mx, fs,
    cy: H * (num(p.activeY, 50) / 100),
    idleX: mx + W * (stacked ? (num(p.idleIndent, 4.5) / 100) * 0.35 : num(p.idleIndent, 4.5) / 100),
    gap: W * (num(p.gap, 4.5) / 100),
    track: fs * (num(p.tracking, 0) / 100),
    textDY: stacked ? (rowH * split) / 2 : 0,
  };
}

export default {
  id: 'dynamic-list',
  name: 'Dynamic List',
  category: 'UI Animation',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && d.type !== 'media' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    const raw = Array.isArray(params.images) ? params.images : [];
    return { settings, media: raw.filter((u) => typeof u === 'string' && u).map((url) => ({ url })) };
  },
  // every item at the rows' font (its tracking included)
  measure({ settings, frame }) {
    const p = { ...D0, ...settings };
    const L = layoutOf(p, frame.W, frame.H);
    return measureKeys(itemsOf(p)).reqs.map((r) => ({ key: r.key, text: r.text, font: String(p.fontFamily || D0.fontFamily), size: r4(L.fs), weight: num(p.fontWeight, 300), ...(L.track ? { letterSpacing: r4(L.track) } : {}) }));
  },
  build({ settings, media, frame, metrics }) {
    const p = { ...D0, ...settings };
    const { W, H } = frame;
    const s = H / 1080;
    const warnings = [];
    const M = metrics || {};
    const items = itemsOf(p);
    const n = items.length;
    const hold = Math.max(0.05, num(p.hold, 1.1));
    const D = r6(Math.max(0.4, n * hold + TAIL));
    const L = layoutOf(p, W, H);
    const { stacked, split, rowH, mx, fs, cy, idleX, gap, textDY } = L;
    const family = String(p.fontFamily || D0.fontFamily);
    const weight = num(p.fontWeight, 300);
    const pctTracking = num(p.tracking, 0) / 100;
    const { keyOf } = measureKeys(items);
    let estimated = 0;
    const metricOf = (txt) => {
      const m = keyOf.get(txt) && M[keyOf.get(txt)];
      if (m && Number.isFinite(m.width)) {
        const offs = Array.isArray(m.offsets) && m.offsets.length === Array.from(txt).length + 1 ? m.offsets : null;
        return { width: m.width, ascent: num(m.ascent, fs * 0.95), descent: num(m.descent, fs * 0.25), middle: num(m.middle, fs * 0.35), offsets: offs };
      }
      estimated += 1;
      const chars = Array.from(txt);
      return { width: chars.length * 0.55 * fs + Math.max(0, chars.length - 1) * L.track, ascent: fs * 0.95, descent: fs * 0.25, middle: fs * 0.35, offsets: null };
    };
    const mets = items.map(metricOf);
    const offsetsOf = (j) => mets[j].offsets || Array.from(items[j]).reduce((a, ch, i) => { a.push(a[i] + 0.55 * fs + (i ? L.track : 0)); return a; }, [0]);

    const eScroll = p.changeStyle === 'push' ? backOut : getEase(p.scrollEase);
    const eOpen = getEase(p.openEase), eClose = getEase(p.closeEase), eText = getEase(p.textEase), eOut = getEase(p.textOutEase);
    const eHOut = getEase(p.handoffOutEase), eHIn = getEase(p.handoffInEase);
    const scrollDur = Math.max(0.01, num(p.scrollDur, 0.5));
    const closeLead = num(p.closeLead, 0.26);
    const plateMin = num(p.plateMin, 0.68);
    const smooth = (p.changeStyle === 'scroll' || p.changeStyle === 'push') && p.handoff !== 'hard';
    const hDur = Math.max(0.02, num(p.scrollDur, 0.5) * num(p.handoffSpan, 1));
    const ov = clamp01(num(p.handoffOverlap, 0.35));
    const outEnd = 0.5 + ov / 2, inStart = 0.5 - ov / 2;
    const fades = p.handoff === 'crossfade' || p.handoff === 'scaleFade';
    const textDelay = num(p.textDelay, 0.08), textDur = Math.max(0.01, num(p.textDur, 1));
    const soft = Math.max(0.01, num(p.textSoft, 0.26));
    const outDur = Math.max(0.01, num(p.textOutDur, 0.45));
    const rtl = p.plateSide === 'right' && !stacked;
    const flashStrength = num(p.flashStrength, 0.15), flashDur = Math.max(0.01, num(p.flashDur, 0.4));
    const thumbAspect = num(p.thumbAspect, 1.7778);
    const idleBlur = num(p.idleBlur, 3), idleAlpha = num(p.idleAlpha, 0.24), distFade = num(p.distFade, 0.34);
    const words = p.textMode === 'words' || p.textMode === 'chars';

    // ── MotionFast's state at t ──
    const at0 = (t) => {
      const idx = Math.min(n - 1, Math.max(0, Math.floor(t / hold + 1e-9)));
      const tau = t - idx * hold;
      const isLast = idx >= n - 1;
      const sp = eScroll(clamp01(tau / scrollDur));
      let offset = idx - 1 + sp;
      if (idx === 0) offset = p.intro !== false ? -1 + sp : 0;
      const q = clamp01(tau / hDur);
      const hIn = eHIn(clamp01((q - inStart) / Math.max(0.001, 1 - inStart)));
      const hOut = 1 - eHOut(clamp01(q / Math.max(0.001, outEnd)));
      let plateScale;
      if (smooth) plateScale = p.handoff === 'crossfade' ? 1 : lerp(num(p.handoffMin, 0.5), 1, hIn);
      else {
        const entry = lerp(plateMin, 1, eOpen(clamp01(tau / Math.max(0.01, num(p.openDur, 0.75)))));
        let exit = 1;
        if (!isLast) exit = lerp(1, plateMin, eClose(clamp01((tau - (hold - closeLead)) / Math.max(0.01, closeLead))));
        plateScale = Math.min(entry, exit);
      }
      let veil = 1 - easeOutCubic(clamp01(tau / flashDur));
      if (!isLast) veil = Math.max(veil, easeInCubic(clamp01((tau - (hold - closeLead)) / Math.max(0.01, closeLead))));
      veil *= flashStrength;
      if (p.changeStyle === 'scroll') veil *= 0.35;
      return { idx, tau, isLast, sp, offset, hIn, hOut, plateScale, plateAlpha: smooth && fades ? hIn : 1, veil };
    };
    const stCache = new Map();
    const st = (t) => { const k = Math.round(t * 1e7); let v = stCache.get(k); if (!v) { v = at0(t); if (stCache.size > 200000) stCache.clear(); stCache.set(k, v); } return v; };

    // plate geometry (MotionFast's plateBox) at a row centre and scale
    const plateBox = (rowCy, sc) => {
      let w, h;
      if (stacked) { w = W - 2 * mx; h = w / thumbAspect; const maxH = rowH * split * 0.92; if (h > maxH) { h = maxH; w = h * thumbAspect; } }
      else { h = rowH * num(p.thumbFill, 1); w = h * thumbAspect; }
      const fullW = w, fullH = h;
      w *= sc; h *= sc;
      const baseX = (p.plateSide === 'left' || stacked) ? mx : W - mx - fullW;
      const x = p.plateOrigin === 'center' ? baseX + (fullW - w) / 2 : baseX;
      const bandTop = stacked ? rowCy - rowH / 2 + (rowH * split - fullH) / 2 : rowCy - fullH / 2;
      const y = p.plateOrigin === 'bottomLeft' ? bandTop + (fullH - h) : bandTop + (fullH - h) / 2;
      return { x, y, w, h, fullW, fullH, baseX, bandTop };
    };
    const plateCyAt = (g) => cy + (p.changeStyle === 'flash' ? 0 : (g.idx - g.offset) * rowH);
    const curBox = (t) => { const g = st(t); return plateBox(plateCyAt(g), g.plateScale); };
    const full = plateBox(cy, 1);

    // ── layers ──
    const layers = [];
    const P = { x: W * (num(p.marginX, 9.2) / 100) * 0.35, y: cy };   // the drift pivot
    const pan = (x, y) => ({ panX: r6(((x - P.x) / W) * 100), panY: r6(((y - P.y) / H) * 100) });
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const span = (t0, t1) => {
      const a = Math.max(0, Math.min(Math.floor(t0 * 1e4) / 1e4, D - 0.1));
      let b = Math.min(D, Math.ceil(t1 * 1e4) / 1e4);
      if (b - a < 0.1) b = Math.min(D, a + 0.1);
      return { t0: a, t1: b, fields: b >= D - 1e-9 ? (a > 0 ? { freeStart: r4(a) } : {}) : { ...(a > 0 ? { freeStart: r4(a) } : {}), trimEnd: r4(b - a) } };
    };
    // keys of a scalar f over a layer's span (null when constant: the value goes into `base`)
    const keysOf = (sp, f, tol, breaks) => {
      const e = fitVec((t) => [f(t)], sp.t0, sp.t1, tol, breaks);
      if (isConst(e, tol * 1e-3)) return { value: e[0][1][0] };
      return { keys: trackOf(sp.t0, sp.t1 - sp.t0, e, (v) => v[0]) };
    };
    const itemBreaks = Array.from({ length: n + 1 }, (_, i) => i * hold).filter((b) => b > 0 && b < D);
    const blurOf = (sigma) => r6(((Math.sqrt(1 + 4 * sigma * sigma) - 1) / 2) * (1080 / H));
    const fastBlur = (sp, sigmaAt) => {
      const k = keysOf(sp, (t) => blurOf(sigmaAt(t)), 0.03, itemBreaks);
      return {
        effects: [{ id: 'fastBlur', eid: 'blur', enabled: true, mix: 100, params: { blurriness: r6(k.keys ? Number(k.keys[0].value) : k.value), iterations: 3, dimensions: 0, repeatEdges: 0 } }],
        kf: k.keys ? { 'fx:blur:blurriness': k.keys } : {},
      };
    };
    // apply scalar tracks: { prop: [f, tol] } → propertyKeyframes, constants folded into base via `fold`
    const tracksOf = (sp, spec, breaks = itemBreaks) => {
      const kf = {}, consts = {};
      for (const [prop, [f, tol]] of Object.entries(spec)) {
        const k = keysOf(sp, f, tol, breaks);
        if (k.keys) kf[prop] = k.keys; else consts[prop] = k.value;
      }
      return { kf, consts };
    };
    const NEUTRAL = { opacity: 1, scale: 1, scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 };
    const constProps = (consts, base) => {
      const out = {}, kf = {};
      for (const [pr, v] of Object.entries(consts)) {
        if (pr === 'translateX' || pr === 'translateY') {
          if (Math.abs(v) > 1e-9) out[pr === 'translateX' ? 'panX' : 'panY'] = r6(base[pr === 'translateX' ? 'panX' : 'panY'] + (v / (pr === 'translateX' ? W : H)) * 100);
        } else if (pr === 'scale') { if (Math.abs(v - 1) > 1e-9) out.zoom = r6(v); }
        else if (!(pr in NEUTRAL) || Math.abs(v - NEUTRAL[pr]) > 1e-9) kf[pr] = trackOf(0, 1, [[0, [v], 'Linear']], (x) => x[0]);
      }
      if (Object.keys(kf).length) out.propertyKeyframes = kf;
      return out;
    };
    const assemble = (layer, sp, spec, extraKf = {}, breaks) => {
      const { kf, consts } = tracksOf(sp, spec, breaks);
      const base = { panX: layer.panX || 0, panY: layer.panY || 0 };
      const c = constProps(consts, base);
      const pk = { ...(c.propertyKeyframes || {}), ...kf, ...extraKf };
      const extra = { ...c };
      delete extra.propertyKeyframes;
      return { ...layer, ...sp.fields, ...extra, ...(Object.keys(pk).length ? { propertyKeyframes: pk } : {}) };
    };
    const ALL = span(0, D);

    // the drift: 1 + drift × (1 − easeOutCubic(t / D)) about the pivot
    const drift = num(p.drift, 2) / 100;
    layers.push(assemble({ key: 'drift', type: 'null', name: 'Drift', panX: r6(((P.x - W / 2) / W) * 100), panY: r6(((P.y - H / 2) / H) * 100) }, ALL,
      { scale: [(t) => 1 + drift * (1 - easeOutCubic(t / D)), 1e-5] }, {}, []));
    const inDrift = child('drift');

    // ── guides ──
    const lw = Math.max(1, 1.4 * s);
    const lineColor = p.lineColor || D0.lineColor, lineAlpha = num(p.lineAlpha, 0.5);
    const flash = p.flashColor || D0.flashColor, beamColor = p.beamColor || D0.beamColor;
    if (p.guideCol !== false && lineAlpha > 0) {
      layers.push({ key: 'guide', type: 'shape', name: 'Guide column', ...inDrift, ...pan(mx, H / 2), shapeType: 'rectangle', shapeSizeUnit: 'px',
        shapeWidthPx: r4(lw), shapeHeightPx: r4(3 * H), shapeFillColor: hexA(lineColor, 1), propertyKeyframes: { opacity: trackOf(0, 1, [[0, [lineAlpha * 0.42], 'Linear']], (v) => v[0]) } });
    }
    if (p.bandLines !== false) {
      const railY = (t, which) => {
        const g = st(t);
        const b = plateBox(plateCyAt(g), p.textFollowsPlate ? g.plateScale : 1);
        return which ? b.y + b.h : b.y;
      };
      const lw2 = Math.max(1, 2.2 * s);
      for (const which of [0, 1]) {
        const y0 = railY(0, which);
        layers.push(assemble({ key: `rail[${which}]`, type: 'shape', name: which ? 'Rail bottom' : 'Rail top', ...inDrift, ...pan(W / 2, y0), shapeType: 'rectangle', shapeSizeUnit: 'px',
          shapeWidthPx: r4(3 * W), shapeHeightPx: r4(lw), shapeFillColor: hexA(lineColor, 1) }, ALL, {
          translateY: [(t) => railY(t, which) - y0, TOL_PX],
          opacity: [(t) => lineAlpha * (0.55 + 0.45 * st(t).veil), TOL_A],
        }));
        // the flash along the rail (lighter): flashColor 0 → veil at 18 % → 0 over 0.75 W from the plate's left edge
        if (flashStrength > 0) {
          const x0 = curBox(0).x;
          layers.push(assemble({ key: `railFlash[${which}]`, type: 'shape', name: which ? 'Rail flash bottom' : 'Rail flash top', ...inDrift, ...pan(x0 + 0.375 * W, y0), blendMode: 'add',
            shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(0.75 * W), shapeHeightPx: r4(lw2), shapeFillColor: hexA(flash, 0),
            shapeBackground: { type: 'gradient', solidColor: flash, gradientCss: `linear-gradient(90deg, ${hexA(flash, 0)} 0%, ${hexA(flash, 1)} 18%, ${hexA(flash, 0)} 100%)` } }, ALL, {
            translateX: [(t) => curBox(t).x - x0, TOL_PX],
            translateY: [(t) => railY(t, which) - y0, TOL_PX],
            opacity: [(t) => (st(t).veil > 0.01 ? st(t).veil : 0), TOL_A],
          }));
        }
      }
    }
    // an elliptical soft glow (MotionFast's ellipseGlow): a square of radius R with the radial stops at 1/√2 (the app's
    // radial reaches the box's corners), stretched to rx × ry by Scale X / Y
    const glowCss = (c) => `radial-gradient(circle, ${hexA(c, 1)} 0%, ${hexA(c, 0.35)} ${r4(45 / Math.SQRT2)}%, ${hexA(c, 0)} ${r4(100 / Math.SQRT2)}%, ${hexA(c, 0)} 100%)`;
    const glow = (key, name, c, R) => ({ key, type: 'shape', name, blendMode: 'add', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(2 * R), shapeHeightPx: r4(2 * R),   // (R: the smaller radius)
      shapeFillColor: hexA(c, 0), shapeBackground: { type: 'gradient', solidColor: c, gradientCss: glowCss(c) } });
    const beam = num(p.beam, 0.62);
    if (beam > 0.001) {
      const kx = stacked ? 0.72 : 0.55;
      const RX = W * kx, RY = rowH * 0.62, R = Math.min(RX, RY);
      const bx = (t) => (stacked ? W * 0.5 : curBox(t).x + curBox(t).w * 0.55 + W * 0.2);
      const spread = (t) => 0.85 + 0.5 * st(t).veil;
      const x0 = bx(0);
      layers.push(assemble({ ...glow('beam', 'Beam', beamColor, R), ...inDrift, ...pan(x0, cy) }, ALL, {
        translateX: [(t) => bx(t) - x0, TOL_PX],
        scaleX: [(t) => (RX * spread(t)) / R, 3e-4],
        scaleY: [(t) => (RY * spread(t)) / R, 3e-4],
        opacity: [(t) => beam * (0.16 + 0.5 * st(t).veil), TOL_A],
      }));
    }

    // ── the rows ──
    // the list scrolls: −offset × row height (the rows sit at their own row centre in it)
    layers.push(assemble({ key: 'list', type: 'null', name: 'List', ...inDrift, ...pan(P.x, P.y) }, ALL, { translateY: [(t) => -st(t).offset * rowH, TOL_PX] }));
    const inList = child('list');
    // a row's state (MotionFast's row loop and drawActiveText)
    const rowAt = (j, t) => {
      const g = st(t);
      const d = j - g.offset, ad = Math.abs(d);
      const act = j === g.idx ? g.sp : (j === g.idx - 1 ? 1 - g.sp : 0);
      const idleA = idleAlpha * Math.max(0, 1 - Math.max(0, ad - 1) * distFade);
      const anchorW = p.textFollowsPlate ? curBox(t).w : full.fullW;
      const activeTextX = stacked ? mx : (p.plateSide === 'left' ? mx + anchorW + gap : idleX);
      const x = lerp(idleX, activeTextX, act);
      const maxW = W - x - W * 0.035;
      const w0 = mets[j].width;
      const k = w0 > maxW && w0 > 0 ? Math.max(8, (fs * maxW) / w0) / fs : 1;
      const phase = j === g.idx ? 'active' : (j === g.idx - 1 && p.textOutMode !== 'off' ? 'leaving' : 'idle');
      const tIn = phase === 'leaving' ? textDelay + textDur + 1 : g.tau;
      const rp = eText(clamp01((tIn - textDelay) / textDur));
      const op = phase === 'leaving' ? eOut(clamp01(g.tau / outDur)) : 0;
      const fadesOut = p.textOutMode === 'fade' || p.textOutMode === 'slide';
      const baseA = phase === 'leaving' ? 1 : act;
      const outA = baseA * (fadesOut ? 1 - op : 1);
      const ghostA = p.hideActiveIdle !== false ? idleA * (1 - act) : idleA;
      return { g, d, ad, act, visible: ad <= 3.2, idleA, ghostA, x, k, w: w0 * k, phase, tIn, rp, op, outA, blur: idleBlur * s * (1 - act) };
    };
    // wipe coverage (MotionFast's `cover`) as six stops [offset, coverage] over [x, x + w]
    const coverStops = (lead, trail) => {
      const c = clamp01;
      const pts = trail > 0
        ? [[0, 0], [c(trail - soft), 0], [c(trail), 1], [c(Math.max(trail, lead - soft)), 1], [c(Math.max(trail + 0.001, lead)), 0], [1, 0]]
        : [[0, 1], [0, 1], [0, 1], [c(Math.max(0, lead - soft)), 1], [c(Math.max(0.001, lead)), 0], [1, 0]];
      for (let i = 1; i < pts.length; i += 1) pts[i][0] = Math.max(pts[i][0], pts[i - 1][0]);
      return rtl ? pts.map(([o, kk]) => [1 - o, kk]).reverse() : pts;
    };
    const MARGIN = 0.25;   // a matte's box reaches 0.25 em past each end of the line (MotionFast pads with its end stops)
    const matteCss = (stops, w0) => {
      const B = w0 + 2 * MARGIN * fs;
      return `linear-gradient(90deg, ${stops.map(([o, a]) => `rgba(255,255,255,${r4(clamp01(a))}) ${r4(((MARGIN * fs + o * w0) / B) * 100)}%`).join(', ')})`;
    };
    const slideSign = rtl ? -1 : 1;
    const textSlide = num(p.textSlide, 70) * s, textRise = num(p.textRise, 0) * s;
    const shine = p.textMode === 'wipe' ? num(p.shine, 0.32) : 0;
    const stagger = Math.max(0, num(p.textStagger, 0.1));
    // the words / letters get what the rest leaves of the 400 layers (globals, per row a null + ghost + matte, per
    // item a plate of up to 10 parts)
    let unitsLeft = MAX_LAYERS - 12 - n * 3 - n * (Array.isArray(media) && media.length ? 10 : 8);
    const rowLayers = [], ghostLayers = [];
    for (let j = 0; j < n; j += 1) {
      const txt = items[j], m = mets[j];
      const rowY = cy + j * rowH + textDY;
      // the row's span: while |d| ≤ 3.2 (the list moves one way)
      let first = null, last = null;
      for (let i = 0; i <= Math.ceil(D * 120); i += 1) { const t = Math.min(D, i / 120); if (rowAt(j, t).visible) { if (first === null) first = t; last = t; } }
      if (first === null) continue;
      const sp = span(Math.max(0, first - 1 / 120), Math.min(D, last + 1 / 120));
      const out0 = [];
      const drop = m.middle - (m.ascent - m.descent) / 2;
      const x0 = idleX;
      // the Row null: at the line's centre on its 'middle'-based place; its move (idle ↔ active x) and its shrink (a
      // scale about the centre that keeps MotionFast's 'middle' line) carry every part of the row
      const rk = `row[${j}]`;
      const cx = (t) => { const r = rowAt(j, t); return r.x + (m.width * r.k) / 2 - (x0 + m.width / 2); };
      out0.push(assemble({ key: rk, type: 'null', name: `Row ${j + 1}`, ...inList, ...pan(x0 + m.width / 2, rowY + drop) }, sp, {
        translateX: [cx, TOL_PX], translateY: [(t) => drop * (rowAt(j, t).k - 1), TOL_PX], scale: [(t) => rowAt(j, t).k, 2e-4],
      }));
      const inRow = child(rk);
      const local = (x, y) => ({ panX: r6((x / W) * 100), panY: r6((y / H) * 100) });
      const baseText = {
        type: 'text', textContent: txt, textFontFamily: family, textFontWeight: weight, textFontSizeUnit: 'px', textFontSize: r4(fs),
        textAlign: 'center', textNoWrap: true, textLineHeight: 1, ...(L.track ? { textLetterSpacing: r4(Math.max(-20, Math.min(80, L.track))) } : {}),
        // (its box is the line + a margin, not 86 % of the frame: a smaller plate a layer)
        textWidthPx: r4(m.width * 1.15 + fs * 1.5),
        ...inRow, ...local(0, 0),
      };
      // (the idle blur is ONE adjustment layer over every ghost, not a blur per line: a Fast Blur on a text layer costs
      // ~5 ms a frame. The lit line, its glow run and the words / letters are drawn sharp: MotionFast fades their blur
      // out over the scroll while they are faint.)
      const withBlur = (layer) => layer;
      const out = out0;
      const ghostVisible = (r) => {
        if (!r.visible) return 0;
        if (r.phase === 'active' && p.textMode !== 'wipe') return 0;        // fade / words: the active draw carries it
        return r.ghostA > 0.002 ? r.ghostA : 0;
      };
      const ghostKey = `${rk}.ghost`;
      const wipe = p.textMode === 'wipe';
      // a matte box: the line ± 0.25 em, 2.6 em tall, centred on the 'middle' line
      const matteBox = (w, css) => ({ type: 'shape', ...inRow, ...local(0, -drop), shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(Math.max(1, w)), shapeHeightPx: r4(2.6 * fs),
        shapeFillColor: '#ffffff', shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: css } });
      // where a row is before its turn and after it, the reveal's state holds (its consumers are hidden then)
      const phaseAt = (t) => { const r = rowAt(j, t); return r.phase !== 'idle' ? r : (j > r.g.idx ? 'before' : 'after'); };
      const stopsAt = (t) => {
        const r = phaseAt(t);
        if (r === 'before') return coverStops(0, 0);
        if (r === 'after') return coverStops(1 + soft, p.textOutMode === 'wipe' ? 1 + soft : 0);
        return coverStops(r.rp * (1 + soft), p.textOutMode === 'wipe' && r.phase === 'leaving' ? r.op * (1 + soft) : 0);
      };
      const vecOf = (t) => { const st6 = stopsAt(t); return [...st6.map((q) => q[0] * m.width), ...st6.map((q) => q[1])]; };
      const cssOf = (v) => matteCss(v.slice(0, 6).map((o, i) => [o / m.width, v[6 + i]]), m.width);
      const gradientTrack = () => {
        const ge = fitVec(vecOf, sp.t0, sp.t1, [...new Array(6).fill(0.2), ...new Array(6).fill(0.004)], itemBreaks);
        return { first: cssOf(ge[0][1]), kf: isConst(ge, 1e-6) ? {} : { shapeFill: trackOf(sp.t0, sp.t1 - sp.t0, ge, cssOf) } };
      };
      if (wipe) {
        // the ghost under the active line is punched by coverage × act: an inverted matte of the same gradient
        const g = gradientTrack();
        ghostLayers.push(assemble({ ...matteBox(m.width + 2 * MARGIN * fs, g.first), key: `${ghostKey}.matte`, name: `Ghost matte ${j + 1}` }, sp, {
          opacity: [(t) => { const r = rowAt(j, t); return r.phase === 'active' ? r.outA : 0; }, TOL_A],
        }, g.kf));
      }
      ghostLayers.push(withBlur(assemble({ ...baseText, key: ghostKey, name: `${txt} (idle)`, textColor: p.idleInk || D0.idleInk,
        ...(wipe ? { trackMatte: { sourceId: `${ghostKey}.matte`, mode: 'alphaInverted' } } : {}) }, sp, {
        opacity: [(t) => ghostVisible(rowAt(j, t)), TOL_A],
      }), (t) => rowAt(j, t).blur));
      if (wipe) {
        // the lit line through its coverage (MotionFast's gradient fill)
        const litKey = `${rk}.lit`;
        const lit = (r) => (r.visible && (r.phase === 'active' || r.phase === 'leaving') && r.outA > 0.002 && r.rp > 0.001);
        const slideOut = (t) => { const r = rowAt(j, t); return p.textOutMode === 'slide' && r.phase === 'leaving' ? (slideSign * num(p.textSlide, 70) * s * r.op * 1.6) / r.k : 0; };
        const g = gradientTrack();
        out.push(assemble({ ...matteBox(m.width + 2 * MARGIN * fs, g.first), key: `${litKey}.matte`, name: `Wipe matte ${j + 1}` }, sp, {
          translateX: [slideOut, TOL_PX],
        }, g.kf));
        out.push(withBlur(assemble({ ...baseText, key: litKey, name: txt, textColor: p.ink || D0.ink, trackMatte: { sourceId: `${litKey}.matte`, mode: 'alpha' } }, sp, {
          translateX: [slideOut, TOL_PX],
          opacity: [(t) => { const r = rowAt(j, t); return lit(r) ? r.outA : 0; }, TOL_A],
        }), (t) => rowAt(j, t).blur));
        if (shine > 0.001) {
          // the glow run: a band of 0.56 w (0 → peak → 0) whose centre moves from x − 0.4 w to x + 1.4 w over 0.9 hold (Add)
          const shineKey = `${rk}.shine`;
          const skOf = (r) => clamp01((r.tIn - textDelay) / Math.max(0.15, hold * 0.9));
          const bandAt = (t) => {
            const r = phaseAt(t);
            const sk = r === 'before' ? 0 : r === 'after' ? 1 : skOf(r);
            return (rtl ? 0.9 - 1.8 * sk : 1.8 * sk - 0.9) * m.width;     // its centre from the line's centre (unshrunk)
          };
          out.push(assemble({ ...matteBox(0.56 * m.width, 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,1) 50%, rgba(255,255,255,0) 100%)'),
            key: `${shineKey}.matte`, name: `Glow run matte ${j + 1}` }, sp, { translateX: [bandAt, TOL_PX] }));
          out.push(withBlur(assemble({ ...baseText, key: shineKey, name: `${txt} (glow run)`, textColor: p.ink || D0.ink, blendMode: 'add', trackMatte: { sourceId: `${shineKey}.matte`, mode: 'alpha' } }, sp, {
            translateX: [slideOut, TOL_PX],
            opacity: [(t) => { const r = rowAt(j, t); return lit(r) && r.rp > 0.4 ? shine * 0.55 * (1 - skOf(r)) * r.outA : 0; }, TOL_A],
          }), (t) => rowAt(j, t).blur));
        }
      } else if (p.textMode === 'fade') {
        // one draw: max(ghost, lerp(ghost, lit, rp)), its ink mixed from idle to active
        const gI = rgbOf(p.idleInk || D0.idleInk), aI = rgbOf(p.ink || D0.ink);
        const ce = fitVec((t) => { const r = phaseAt(t); const k = r === 'before' ? 0 : r === 'after' ? 1 : (r.phase === 'active' ? r.rp : 1); return [0, 1, 2].map((c) => lerp(gI[c], aI[c], k)); }, sp.t0, sp.t1, 0.6, itemBreaks);
        out.push(withBlur(assemble({ ...baseText, key: `${rk}.lit`, name: txt, textColor: colOf(ce[0][1]) }, sp, {
          opacity: [(t) => {
            const r = rowAt(j, t);
            if (!r.visible || r.phase === 'idle') return 0;
            const gA = r.phase === 'active' ? r.ghostA : 0;
            const a = Math.max(gA, lerp(gA, (r.phase === 'leaving' ? 1 : r.act) * (1 - r.op), r.rp));
            return a > 0.002 ? a : 0;
          }, TOL_A],
        }, isConst(ce, 1e-6) ? {} : { textColor: trackOf(sp.t0, sp.t1 - sp.t0, ce, colOf) }), (t) => rowAt(j, t).blur));
      } else {
        // words / chars: each unit its own text layer, drawn once (its ghost included), slid, risen and blurred in
        const chars = Array.from(txt), offs = offsetsOf(j);
        const units = [];
        if (p.textMode === 'chars') chars.forEach((ch, i) => { if (ch.trim()) units.push({ t: ch, a: i, b: i + 1 }); });
        else { let i = 0; for (const part of txt.split(/(\s+)/)) { const len = Array.from(part).length; if (part.trim()) units.push({ t: part, a: i, b: i + len }); i += len; } }
        const nU = units.length || 1;
        const orderOf = (i) => (rtl ? nU - 1 - i : i);
        const gI = rgbOf(p.idleInk || D0.idleInk), aI = rgbOf(p.ink || D0.ink);
        const unitDur = Math.max(0.02, textDur);
        units.forEach((u, i) => {
          if (unitsLeft <= 0) return;
          const o = orderOf(i);
          const uState = (t) => {
            const r = rowAt(j, t);
            const ph = phaseAt(t);
            if (ph === 'before' || ph === 'after' || !r.visible) return { a: 0, mix: ph === 'after' ? 1 : 0, dx: ph === 'after' ? 0 : (rtl ? 1 : -1) * textSlide, dy: ph === 'after' ? 0 : textRise, bl: 0, r };
            const up = eText(clamp01((r.tIn - (textDelay + o * stagger)) / unitDur));
            const uo = r.phase === 'leaving' ? eOut(clamp01((r.g.tau - o * stagger) / outDur)) : 0;
            const baseA = r.phase === 'leaving' ? 1 : r.act;
            const gA = r.phase === 'active' ? r.ghostA : 0;
            const a = Math.max(gA, lerp(gA, baseA * (1 - uo), up));
            const outDx = p.textOutMode === 'slide' ? slideSign * textSlide * uo * 1.6 : 0;
            return { a: a > 0.002 ? a : 0, mix: up * (1 - uo), dx: (rtl ? 1 : -1) * textSlide * (1 - up) + outDx, dy: textRise * (1 - up), bl: r.blur + 6 * s * (1 - up), r };
          };
          const ux0 = offs[u.a], uw = offs[u.b] - offs[u.a] - (u.b < chars.length ? L.track : 0);
          const ce = fitVec((t) => { const q = uState(t); return [0, 1, 2].map((c) => lerp(gI[c], aI[c], q.mix)); }, sp.t0, sp.t1, 0.6, itemBreaks);
          // its place in the row (shrunk with the row by the Row null); MotionFast's slide / rise are not shrunk
          const layer = assemble({ ...baseText, key: `${rk}.u[${i}]`, name: `${u.t} (${txt})`, textContent: u.t, textColor: colOf(ce[0][1]), ...local(ux0 + uw / 2 - m.width / 2, 0) }, sp, {
            translateX: [(t) => { const q = uState(t); return q.dx / q.r.k; }, TOL_PX], translateY: [(t) => { const q = uState(t); return q.dy / q.r.k; }, TOL_PX],
            opacity: [(t) => uState(t).a, TOL_A],
          }, isConst(ce, 1e-6) ? {} : { textColor: trackOf(sp.t0, sp.t1 - sp.t0, ce, colOf) });
          out.push(layer);
          unitsLeft -= 1;
        });
      }
      rowLayers.push(...out);
    }

    // ── the plates ──
    const urls = Array.isArray(media) ? media : [];
    const bloom = num(p.bloom, 0.55), spec = num(p.spec, 0.45);
    const radius = num(p.thumbRadius, 6) * s;
    const fillCss = (w, h) => `linear-gradient(${r4(90 + Math.atan2(h, w) * DEG)}deg, ${rgba(mixRgb(flash, beamColor, 0.15), 0.95)} 0%, ${rgba(mixRgb(beamColor, '#1533a0', 0.55), 0.95)} 100%)`;
    const veilCss = (w, h) => `linear-gradient(${r4(90 + Math.atan2(h, w) * DEG)}deg, ${hexA(flash, 1)} 0%, ${rgba(mixRgb(flash, beamColor, 0.6), 0.9)} 100%)`;
    const plateLayers = [];
    for (let i = 0; i < n; i += 1) {
      // when plate i shows and as what: arriving (its own item) or leaving (the next item's handoff)
      const role = (t) => {
        const g = st(t);
        if (g.idx === i) return { g, scale: g.plateScale, alpha: g.plateAlpha, itemTau: g.tau, wipedIn: false };
        if (smooth && g.idx === i + 1 && g.hOut > 0.002) return { g, scale: p.handoff === 'crossfade' ? 1 : lerp(num(p.handoffMin, 0.5), 1, g.hOut), alpha: fades ? g.hOut : 1, itemTau: hold, wipedIn: true };
        return null;
      };
      let t1 = Math.min(D, (i + 1) * hold);
      if (i === n - 1) t1 = D;
      else if (smooth) { for (let k = 0; k <= 240; k += 1) { const t = (i + 1) * hold + (k / 240) * hold; if (t > D) break; if (role(t)) t1 = Math.min(D, t + 1 / 240); } }
      const sp = span(i * hold, t1);
      const show = (t) => !!role(t) && (role(t).alpha > 0.004);
      // the null at the scale origin: its row rides the list in scroll / push, it stays on the band in flash
      const orig = (rowCy) => {
        const b = plateBox(rowCy, 1);
        const ox = p.plateOrigin === 'center' ? b.baseX + b.fullW / 2 : b.baseX;
        const oy = p.plateOrigin === 'bottomLeft' ? b.bandTop + b.fullH : b.bandTop + b.fullH / 2;
        return { ox, oy, rx: b.baseX - ox, ry: b.bandTop - oy, fullW: b.fullW, fullH: b.fullH };
      };
      const flashMode = p.changeStyle === 'flash';
      const O = orig(flashMode ? cy : cy + i * rowH);
      const pk = `plate[${i}]`;
      plateLayers.push(assemble({ key: pk, type: 'null', name: `Plate ${i + 1}`, ...(flashMode ? inDrift : inList), ...pan(O.ox, O.oy) }, sp, {
        scale: [(t) => { const r = role(t); return r ? Math.max(1e-3, r.scale) : 1; }, 2e-4],
      }));
      const inPlate = child(pk);
      const fw = O.fullW, fh = O.fullH;
      const local = (x, y) => ({ panX: r6((x / W) * 100), panY: r6((y / H) * 100) });   // relative to the plate's origin
      const pcx = O.rx + fw / 2, pcy = O.ry + fh / 2;
      const alphaOf = (t) => { const r = role(t); return r ? r.alpha : 0; };
      const veilOf = (t) => st(t).veil;
      if (bloom > 0.001) {
        const RX = 0.95 * fw, RY = 1.15 * fh, R = Math.min(RX, RY);
        plateLayers.push(assemble({ ...glow(`${pk}.bloom`, `Plate bloom ${i + 1}`, flash, R), ...inPlate, ...local(pcx, pcy) }, sp, {
          scaleX: [() => RX / R, 1e-5], scaleY: [() => RY / R, 1e-5],
          opacity: [(t) => (show(t) ? bloom * (0.1 + 0.65 * veilOf(t)) * alphaOf(t) : 0), TOL_A],
        }));
      }
      const rect = (w, h, r) => ({ shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(w), shapeHeightPx: r4(h), borderRadius: r4(Math.max(0, Math.min(r, w / 2, h / 2))) });
      plateLayers.push(assemble({ key: `${pk}.fill`, type: 'shape', name: `Light plate ${i + 1}`, ...inPlate, ...local(pcx, pcy), ...rect(fw, fh, radius),
        shapeFillColor: rgba(mixRgb(flash, beamColor, 0.15), 0.95), shapeBackground: { type: 'gradient', solidColor: flash, gradientCss: fillCss(fw, fh) } }, sp, {
        opacity: [(t) => (show(t) ? alphaOf(t) : 0), TOL_A],
      }));
      if (urls.length) {
        const mi = i % urls.length, md = urls[mi] || {};
        const imgSoft = Math.max(0.01, num(p.imgSoft, 0.34)), imgDur = Math.max(0.01, num(p.imgDur, 0.46));
        const ipOf = (r) => (r.wipedIn ? 1 : eText(clamp01((r.itemTau - textDelay * 0.5) / imgDur)));
        const outPOf = (r) => ((smooth || r.g.isLast) ? 0 : easeInCubic(clamp01((r.itemTau - (hold - closeLead)) / Math.max(0.01, closeLead))));
        const wipeVec = (t) => {
          const r = role(t);
          const ip = r ? ipOf(r) : 0;
          const edge = ip * (1 + imgSoft);
          const a1 = Math.min(1, Math.max(0.002, edge)), a0 = Math.max(0, Math.min(a1 - 0.001, edge - imgSoft));
          return [a0 * fw, a1 * fw];
        };
        const ge = fitVec(wipeVec, sp.t0, sp.t1, 0.1, itemBreaks);
        const cssOf = (v) => `linear-gradient(90deg, rgba(255,255,255,1) 0%, rgba(255,255,255,1) ${r4((v[0] / fw) * 100)}%, rgba(255,255,255,0) ${r4((v[1] / fw) * 100)}%, rgba(255,255,255,0) 100%)`;
        plateLayers.push(assemble({ key: `${pk}.wipe`, type: 'shape', name: `Photo wipe ${i + 1}`, ...inPlate, ...local(pcx, pcy), ...rect(fw, fh, 0), shapeFillColor: '#ffffff',
          shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: cssOf(ge[0][1]) } }, sp, {}, isConst(ge, 1e-6) ? {} : { shapeFill: trackOf(sp.t0, sp.t1 - sp.t0, ge, cssOf) }));
        plateLayers.push(assemble({ key: `${pk}.photo`, type: md.type === 'video' ? 'video' : 'image', name: `Photo ${i + 1}`, media: mi, photoSlot: { note: `Item ${mi + 1}` },
          box: { w: r4(fw), h: r4(fh), fit: 'cover', radius: r4(radius) }, ...inPlate, ...local(pcx, pcy), trackMatte: { sourceId: `${pk}.wipe`, mode: 'alpha' } }, sp, {
          opacity: [(t) => { const r = role(t); if (!r || !show(t)) return 0; const ip = ipOf(r), outP = outPOf(r); return ip > 0.001 && outP < 0.999 ? r.alpha * (1 - outP) : 0; }, TOL_A],
        }));
      }
      if (spec > 0.001) {
        const skOf = (r) => clamp01((r.itemTau - textDelay) / Math.max(0.12, hold * 0.75));
        // MotionFast's band: a gradient from (px − 0.35 w, top) to (px + 0.35 w, bottom), unbounded sideways: a box 3 w
        // wide on the same line (the CSS angle of that direction; the stops pulled in by the box's longer gradient line)
        const BW = 3 * fw, ang = Math.atan2(fh, 0.7 * fw);
        const fLine = Math.hypot(0.7 * fw, fh) / (BW * Math.cos(ang) + fh * Math.sin(ang));
        plateLayers.push({ key: `${pk}.cut`, type: 'shape', name: `Plate cut ${i + 1}`, ...inPlate, ...local(pcx, pcy), ...sp.fields, ...rect(fw, fh, radius), shapeFillColor: '#ffffff' });
        const sx0 = O.rx - 0.6 * fw;
        plateLayers.push(assemble({ key: `${pk}.spec`, type: 'shape', name: `Specular sweep ${i + 1}`, blendMode: 'add', ...inPlate, ...local(sx0, pcy),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(BW), shapeHeightPx: r4(fh), shapeFillColor: hexA(flash, 0),
          shapeBackground: { type: 'gradient', solidColor: flash, gradientCss: `linear-gradient(${r4(90 + ang * DEG)}deg, ${hexA(flash, 0)} 0%, ${hexA(flash, 0)} ${r4(50 - 50 * fLine)}%, ${hexA(flash, spec * 0.42)} 50%, ${hexA(flash, 0)} ${r4(50 + 50 * fLine)}%, ${hexA(flash, 0)} 100%)` },
          trackMatte: { sourceId: `${pk}.cut`, mode: 'alpha' } }, sp, {
          translateX: [(t) => { const r = role(t); return r ? skOf(r) * 2.2 * fw : 0; }, TOL_PX],
          opacity: [(t) => { const r = role(t); return r && show(t) ? (1 - skOf(r) * 0.7) * r.alpha : 0; }, TOL_A],
        }));
      }
      if (flashStrength > 0) {
        plateLayers.push(assemble({ key: `${pk}.veil`, type: 'shape', name: `Flash veil ${i + 1}`, ...inPlate, ...local(pcx, pcy), ...rect(fw, fh, radius),
          shapeFillColor: hexA(flash, 1), shapeBackground: { type: 'gradient', solidColor: flash, gradientCss: veilCss(fw, fh) } }, sp, {
          opacity: [(t) => (show(t) && veilOf(t) > 0.002 ? veilOf(t) * alphaOf(t) : 0), TOL_A],
        }));
      }
      // the hairline: 1.2 px whatever the plate's scale (its width keyed against the scale)
      const hl = Math.max(1, 1.2 * s);
      plateLayers.push(assemble({ key: `${pk}.edge`, type: 'shape', name: `Plate edge ${i + 1}`, ...inPlate, ...local(pcx, pcy), ...rect(fw - 1, fh - 1, radius),
        shapeFillColor: 'rgba(0,0,0,0)', borderWidth: r4(hl), borderColor: hexA(flash, 1) }, sp, {
        opacity: [(t) => (show(t) ? (0.1 + 0.35 * veilOf(t)) * alphaOf(t) : 0), TOL_A],
        borderWidth: [(t) => { const r = role(t); return hl / Math.max(0.05, r ? r.scale : 1); }, 0.01],
      }));
    }
    const bottom = [...ghostLayers];
    if (idleBlur > 0 && ghostLayers.length) {
      bottom.push({ key: 'idleBlur', type: 'adjustment', name: 'Idle blur',
        effects: [{ id: 'fastBlur', eid: 'blur', enabled: true, mix: 100, params: { blurriness: blurOf(idleBlur * s), iterations: 3, dimensions: 0, repeatEdges: 0 } }] });
    }
    // (the ghosts sit under the guides here: MotionFast paints the guides first; they meet only at the rails, faintly)
    layers.splice(1, 0, ...bottom);
    layers.push(...rowLayers, ...plateLayers);
    if (unitsLeft <= 0) warnings.push('Too many words / letters: the last ones are left out (400 layers at most).');
    if (layers.length > 400) { warnings.push(`Too many layers (${layers.length}): the list is cut at 400.`); layers.length = 400; }
    if (estimated) warnings.push('No text metrics from the host: the lines are placed from an estimate (0.55 em a letter).');
    return { duration: D, layers, warnings };
  },
};
