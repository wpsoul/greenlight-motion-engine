// Notice Stack (MotionFast `notice-stack`): iOS-style notification banners on a liquid-glass plate arriving one after
// another (each pushes the stack, or piles up in a fan), each with an app badge, a title, a time and a message that
// reveal word by word; optionally each leaves again.
//
// Built from ordinary layers. Per notice:
//   Notice i       a null at the card's pinned edge: its place in the stack (MotionFast's own layout, every card's
//                  opening and closing slot summed, fitted as Custom cubic pieces within 0.05 px) and its entry / exit
//                  move (slide, scale, flip, drop)
//   Glass          the plate as one picture: the tinted fill with its soft shadow, the sheen, the inner bevel and the rim
//                  (MotionFast's gd_LiquidGlass recipe, drawn as SVG)
//   App icon       the app badge as a picture: the brand plate (gradient), its rim and shadow, the glyph REDRAWN AS SVG
//                  from MotionFast's own vector paths (the Gmail, Threads and X marks are their official paths, as in
//                  the original); a contact ('@app') is a tinted disc with the app's chip, its initials a text layer
//   Title / Time / Message line k / Unread    TEXT layers (truncated and wrapped where MotionFast's canvas cuts them),
//                  revealed word by word (Text Animators on MotionFast's curve), by a wipe (a matte), or a fade
// The card's opacity and entry blur are fitted keys on every layer of the card (opacity is not inherited).
//
// Text widths: the title is cut to its column with '…', the message wrapped to Max lines, the badge's pill fits its
// number, so the script asks the host to measure (measure(): each title, message, time and count at its font, with
// offsets) and build() reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/noticeStack.js).
const REF_H = 1080, REF_CARD_W = 1080 * 0.64;
const WORDS_IN_DUR = 0.20, LINE_IN_DUR = 0.75;
// MotionFast's CSS blur(px) → the layer's Blur, 1:1 (× 1.5 matched the soft edge but scored worse and showed the
// spiral's grain on the glyphs, as presets3 found for list-rotator)
const BLUR_K = 1;
const POP_A = [0.332, 0.823, 0.664, 1], POP_B = [0.334, 0.001, 0.666, 0.999];
const D0 = {
  script: ['messages | Lucas Morin | Did you get my message? | now | 3', '@phone | Olivia Hartman | Call me when you can | now', 'instagram | dario.arden | started following you | 1m',
    'paypal | PayPal | You received $240.00 | 2m', 'gmail | Gmail | Invoice #2481 has been paid | 3m', 'calendar | Calendar | Design review in 15 minutes | 4m'].join('\n'),
  cardWidth: 78, align: 'center', vAlign: 'center', gapY: 2.0, stack: 'up',
  padX: 26, padY: 24, corner: 46, iconSize: 88, iconCorner: 54, iconGap: 24, badge: true,
  glassColor: '#FFFFFF', glassOpacity: 62, strokeOpacity: 34, bevel: 62, bevelSize: 7, lightAngle: 90, glow: 0, shadow: 30, shadowOpacity: 26, sheen: 26,
  fontFamily: '-apple-system, "SF Pro Text", "Segoe UI", system-ui, sans-serif',
  titleWeight: 700, titleSize: 36, msgWeight: 400, msgSize: 33, timeSize: 27, maxLines: 2,
  titleColor: '#11131A', msgColor: '#2C3038', timeColor: '#8A8F99',
  startDelay: 0.25, stagger: 0.85, entry: 'rise', entryDur: 0.82, entryEase: 'aeIn', overshoot: 8, entryBlur: 14,
  textReveal: 'words', wordStagger: 0.035, exit: 'none', exitDur: 0.5, exitEase: 'aeSmooth', holdEnd: 1.4,
};
const EXIT_MODES = ['fade', 'blurOut', 'scaleOut', 'popOut', 'flip', 'slideUp', 'slideDown', 'slideLeft', 'slideRight', 'drop'];
const EASES = [['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'], ['expo', 'Expo'], ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'], ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out']].map(([value, label]) => ({ value, label }));
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const fields = [
  { type: 'group', key: 'gScript', label: 'Script' },
  { key: 'script', type: 'textarea', label: 'Notices', default: D0.script, rows: 7, placeholder: 'app | Title | Message | time | count' },
  { key: 'badge', type: 'switch', label: 'Unread badge', default: true },
  range('maxLines', 'Max lines', 1, 4, 1),
  { type: 'group', key: 'gLayout', label: 'Layout' },
  range('cardWidth', 'Card width %', 25, 100, 1),
  { key: 'align', type: 'select', label: 'Align', default: D0.align, options: opt([['center', 'Centre'], ['left', 'Left'], ['right', 'Right']]) },
  { key: 'vAlign', type: 'select', label: 'Vertical', default: D0.vAlign, options: opt([['center', 'Centre'], ['top', 'Top'], ['bottom', 'Bottom']]) },
  { key: 'stack', type: 'select', label: 'Stack', default: D0.stack, options: opt([['up', 'Grow up (newest below, older pushed up)'], ['down', 'Push down (newest on top, iOS)'], ['fan', 'Fan (iOS pile)']]) },
  range('gapY', 'Gap %', 0, 8, 0.1),
  range('padX', 'Pad X', 8, 60, 1),
  range('padY', 'Pad Y', 8, 60, 1),
  range('corner', 'Corner %', 0, 100, 1),
  range('iconSize', 'Icon size', 40, 160, 1),
  range('iconCorner', 'Icon corner %', 0, 100, 1),
  range('iconGap', 'Icon gap', 4, 60, 1),
  { type: 'group', key: 'gGlass', label: 'Liquid glass' },
  color('glassColor', 'Glass'),
  range('glassOpacity', 'Fill opacity', 0, 100, 1),
  range('strokeOpacity', 'Stroke', 0, 100, 1),
  range('bevel', 'Bevel', 0, 100, 1),
  range('bevelSize', 'Bevel size', 1, 24, 1),
  range('sheen', 'Sheen', 0, 100, 1),
  range('lightAngle', 'Light angle', 0, 360, 1),
  range('glow', 'Glow', 0, 60, 1),
  range('shadow', 'Shadow', 0, 90, 1),
  range('shadowOpacity', 'Shadow opacity', 0, 100, 1),
  { type: 'group', key: 'gType', label: 'Type' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  { key: 'titleWeight', type: 'select', label: 'Title weight', default: D0.titleWeight, options: opt([[500, '500 Medium'], [600, '600 Semibold'], [700, '700 Bold'], [800, '800 Extrabold']]) },
  range('titleSize', 'Title size', 16, 80, 1),
  { key: 'msgWeight', type: 'select', label: 'Body weight', default: D0.msgWeight, options: opt([[300, '300 Light'], [400, '400 Regular'], [500, '500 Medium']]) },
  range('msgSize', 'Body size', 14, 70, 1),
  range('timeSize', 'Time size', 10, 50, 1),
  color('titleColor', 'Title'),
  color('msgColor', 'Body'),
  color('timeColor', 'Time'),
  { type: 'group', key: 'gMotion', label: 'Motion' },
  range('startDelay', 'Start delay', 0, 3, 0.05),
  range('stagger', 'Stagger', 0.05, 3, 0.05),
  { key: 'entry', type: 'select', label: 'Entry', default: D0.entry, options: opt([['slideDown', 'Slide down'], ['pop', 'Pop'], ['rise', 'Rise'], ['slideLeft', 'Slide from left'], ['slideRight', 'Slide from right'], ['blurIn', 'Blur in'], ['flip', 'Flip'], ['fade', 'Fade']]) },
  range('entryDur', 'Entry dur', 0.15, 2, 0.02),
  { key: 'entryEase', type: 'select', label: 'Entry ease', default: D0.entryEase, options: EASES },
  range('overshoot', 'Overshoot %', 0, 40, 1, { showIf: { key: 'entry', equals: 'pop' } }),
  range('entryBlur', 'Entry blur', 0, 40, 1),
  { key: 'textReveal', type: 'select', label: 'Text reveal', default: D0.textReveal, options: opt([['words', 'Words in (AE)'], ['line', 'Line in (AE)'], ['fade', 'Fade'], ['none', 'None']]) },
  range('wordStagger', 'Word stagger', 0, 0.2, 0.005, { showIf: { key: 'textReveal', equals: 'words' } }),
  { type: 'group', key: 'gExit', label: 'Exit' },
  { key: 'exit', type: 'select', label: 'Exit', default: D0.exit, options: opt([['none', 'Stay'], ['fade', 'Fade'], ['blurOut', 'Blur out'], ['scaleOut', 'Scale out'], ['popOut', 'Pop out'], ['flip', 'Flip'], ['slideUp', 'Slide up'], ['slideDown', 'Slide down'], ['slideLeft', 'Slide left'], ['slideRight', 'Slide right'], ['drop', 'Drop']]) },
  range('exitDur', 'Exit dur', 0.1, 2, 0.02, { showIf: { key: 'exit', in: EXIT_MODES } }),
  { key: 'exitEase', type: 'select', label: 'Exit ease', default: D0.exitEase, options: EASES, showIf: { key: 'exit', in: EXIT_MODES } },
  range('holdEnd', 'Hold', 0, 8, 0.1),
];

// ── helpers (a built-in imports nothing) ─────────────────────────────────────────────────────────────────────────────
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v, d) => (typeof v === 'string' && v.length ? v : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fx = (code) => ({ type: 'custom', params: { code } });
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
const key = (t, D, value, easing = 'Linear', bezier = null) => {
  const k = { position: r4(Math.max(0, Math.min(100, (t / D) * 100))), value: typeof value === 'number' ? String(r4(value)) : String(value), easing };
  if (easing === 'Custom' && bezier) k.bezier = bezier.map((v) => r4(v));
  return k;
};
const track = (D, entries, f = 0) => {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t - f, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
};
const bezierFn = (b) => (u) => {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const cx = (q) => 3 * (1 - q) * (1 - q) * q * b[0] + 3 * (1 - q) * q * q * b[2] + q * q * q;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i += 1) { const m = (lo + hi) / 2; if (cx(m) < u) lo = m; else hi = m; }
  const q = (lo + hi) / 2;
  return 3 * (1 - q) * (1 - q) * q * b[1] + 3 * (1 - q) * q * q * b[3] + q * q * q;
};
const backOut = (t) => { t = clamp01(t); return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); };
const bounceOut = (t) => { t = clamp01(t); const n1 = 7.5625, d1 = 2.75; if (t < 1 / d1) return n1 * t * t; if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; } if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; } t -= 2.625 / d1; return n1 * t * t + 0.984375; };
const sampled = (src) => { const v = src.split(',').map(Number); return (t) => { t = clamp01(t); const x = t * 100, lo = Math.floor(x), hi = Math.min(100, lo + 1); return v[lo] + (v[hi] - v[lo]) * (x - lo); }; };
// MotionFast's getEase names as functions (every curve here is fitted from them, so no app curve stands in for one)
const EASE_FN = {
  smooth: bezierFn([0.5, 0, 0, 1]),
  power2: (t) => 1 - Math.pow(1 - clamp01(t), 3), power3: (t) => 1 - Math.pow(1 - clamp01(t), 4), power4: (t) => 1 - Math.pow(1 - clamp01(t), 5),
  back: backOut, bounce: bounceOut, expo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t))),
  natural: bezierFn([0.8, 0, 0.2, 1]), slowDown: bezierFn([0, 0, 0, 1]),
  elastic: sampled('0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1'),
  overshoot: sampled('0,.1739,.3067,.4183,.515,.6,.6755,.743,.8034,.8576,.9063,.95,.9891,1.0241,1.0551,1.0825,1.1066,1.1275,1.1455,1.1606,1.1731,1.183,1.1906,1.1959,1.199,1.2,1.1997,1.1988,1.1972,1.195,1.1921,1.1886,1.1846,1.18,1.1749,1.1695,1.1638,1.1579,1.1519,1.1458,1.1397,1.1337,1.1277,1.1219,1.1162,1.1107,1.1053,1.1002,1.0952,1.0904,1.0857,1.0813,1.077,1.0729,1.0689,1.0651,1.0615,1.058,1.0547,1.0515,1.0484,1.0455,1.0427,1.0401,1.0375,1.0351,1.0327,1.0305,1.0284,1.0264,1.0244,1.0226,1.0209,1.0192,1.0176,1.0162,1.0148,1.0134,1.0122,1.011,1.0099,1.0088,1.0079,1.007,1.0061,1.0053,1.0046,1.0039,1.0033,1.0028,1.0023,1.0018,1.0014,1.0011,1.0008,1.0005,1.0003,1.0002,1.0001,1,1'),
  impulse: sampled('0,-.0006,-.0023,-.005,-.0086,-.0131,-.0183,-.0243,-.0308,-.038,-.0456,-.0537,-.0622,-.071,-.0801,-.0894,-.0988,-.1084,-.1179,-.1275,-.1369,-.1461,-.1551,-.1636,-.1717,-.1791,-.1858,-.1915,-.1959,-.1989,-.2,-.1986,-.1944,-.187,-.1762,-.1616,-.1432,-.1206,-.0939,-.0632,-.0289,.0087,.0487,.0906,.1334,.1765,.2193,.2613,.3022,.3416,.3794,.4156,.4501,.483,.5142,.5438,.5719,.5986,.6239,.6478,.6705,.692,.7124,.7317,.75,.7673,.7837,.7993,.814,.8279,.841,.8535,.8652,.8763,.8868,.8967,.9059,.9147,.9229,.9305,.9377,.9444,.9507,.9565,.9619,.9669,.9714,.9756,.9794,.9829,.986,.9888,.9912,.9933,.9952,.9967,.9979,.9988,.9995,.9999,1'),
  swing: sampled('0,-.0013,-.0052,-.0115,-.0199,-.0302,-.0421,-.0554,-.0697,-.0847,-.1,-.1153,-.1303,-.1446,-.1579,-.1698,-.1801,-.1885,-.1948,-.1987,-.2,-.1986,-.1942,-.1863,-.1744,-.1578,-.136,-.1079,-.0725,-.0288,.0241,.087,.1594,.2396,.3241,.4088,.4899,.5651,.6332,.6941,.7482,.796,.8384,.8758,.9088,.9379,.9636,.9863,1.0061,1.0235,1.0386,1.0517,1.0628,1.0723,1.0801,1.0865,1.0916,1.0954,1.098,1.0995,1.1,1.0997,1.0987,1.097,1.0947,1.0919,1.0885,1.0847,1.0806,1.0762,1.0717,1.0671,1.0624,1.0578,1.0533,1.0489,1.0447,1.0406,1.0368,1.0332,1.0297,1.0265,1.0235,1.0207,1.0181,1.0157,1.0135,1.0115,1.0097,1.008,1.0065,1.0052,1.0041,1.0031,1.0022,1.0015,1.001,1.0005,1.0002,1.0001,1'),
  aeIn: bezierFn([0.3141666673, 0, 0.0875000209, 1]), aeSmooth: bezierFn([0.882083327, 0, 0.2445833683, 1]), aeOut: bezierFn([0.8699999754, 0, 0.6433336333, 1]),
};
const easeFn = (name) => EASE_FN[name] || EASE_FN.smooth;
// the app's key easing that plays MotionFast's ease exactly (Expo and Elastic have none: their moves are fitted)
const EASE_KEY = { smooth: ['Custom', [0.5, 0, 0, 1]], power2: ['Ease Out'], power3: ['Cubic Out'], power4: ['Power'], back: ['Back Out'], bounce: ['Bounce Out'],
  natural: ['Natural'], slowDown: ['Slow Down'], overshoot: ['Overshoot'], impulse: ['Impulse'], swing: ['Swing'], aeIn: ['AE In (arrive)'], aeSmooth: ['AE Smooth'], aeOut: ['AE Out (leave)'] };
const easeKey = (name) => EASE_KEY[name in EASE_FN ? name : 'smooth'] || null;
const AE_IN = EASE_FN.aeIn;
// any function of time as keys, cut at the kinks first. A piece that is ONE eased move (a driver: its span, its curve,
// the app's key easing for it) with the function affine in it is one key pair on that curve, exact; any other piece is
// Custom cubic pieces (Hermite: x handles ⅓ / ⅔, y from the slopes), split until within tol. A run of held values is
// one key pair.
function fitKeys(f, t0, t1, kinks, tol, drivers = []) {
  const cuts = [...new Set([t0, ...kinks.filter((k) => k > t0 + 1e-6 && k < t1 - 1e-6), t1].map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  const out = [];
  const piece = (a, b, depth) => {
    const va = f(a), vb = f(b), d = b - a, e = Math.min(1e-4, d / 50);
    const da = (f(a + e) - va) / e, db = (vb - f(b - e)) / e;
    const h = (u) => { const m = 1 - u; return m * m * m * va + 3 * m * m * u * (va + (da * d) / 3) + 3 * m * u * u * (vb - (db * d) / 3) + u * u * u * vb; };
    let ok = true;
    for (let i = 1; i < 8 && ok; i += 1) if (Math.abs(h(i / 8) - f(a + (d * i) / 8)) > tol) ok = false;
    const canSplit = depth < 10 && d > 1 / 480;
    if (!ok && canSplit) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
    const y1 = Math.abs(vb - va) < 1e-7 ? 0 : (da * d) / 3 / (vb - va), y2 = Math.abs(vb - va) < 1e-7 ? 0 : 1 - (db * d) / 3 / (vb - va);
    // (a turn inside the piece: its handles leave the curve's range; split it rather than key a straight line)
    if (Math.abs(vb - va) < 1e-7 || Math.abs(y1) > 3 || Math.abs(y2) > 3) {
      if (canSplit && (Math.abs(f((a + b) / 2) - va) > tol || Math.abs(vb - va) >= 1e-7)) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
      out.push([a, va, 'Linear']); return;
    }
    out.push([a, va, 'Custom', [1 / 3, y1, 2 / 3, y2]]);
  };
  const affine = (a, b) => {
    for (const dv of drivers) {
      if (Math.abs(dv.a - a) > 1e-5 || Math.abs(dv.b - b) > 1e-5 || !dv.key) continue;
      const va = f(a), vb = f(b);
      let ok = true;
      for (let i = 1; i < 12 && ok; i += 1) { const t = a + ((b - a) * i) / 12; if (Math.abs(va + (vb - va) * dv.fn((t - dv.a) / (dv.b - dv.a)) - f(t)) > tol) ok = false; }
      if (ok) return dv.key;
    }
    return null;
  };
  const flat = (a, b) => { const v = f(a); for (let i = 1; i <= 8; i += 1) if (Math.abs(f(a + ((b - a) * i) / 8) - v) > 1e-7) return false; return true; };
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i], b = cuts[i + 1];
    if (flat(a, b)) { out.push([a, f(a), 'Linear']); continue; }
    const k = affine(a, b);
    if (k) out.push([a, f(a), ...k]); else piece(a, b, 0);
  }
  out.push([t1, f(t1), 'Linear']);
  return out.filter((k, i) => !(i > 0 && i < out.length - 1 && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && Math.abs(k[1] - out[i - 1][1]) < 1e-7 && Math.abs(k[1] - out[i + 1][1]) < 1e-7));
}
const rr = (x, y, w, h, r) => {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const R = r4(r);
  return `M${r4(x + r)} ${r4(y)}H${r4(x + w - r)}A${R} ${R} 0 0 1 ${r4(x + w)} ${r4(y + r)}V${r4(y + h - r)}A${R} ${R} 0 0 1 ${r4(x + w - r)} ${r4(y + h)}H${r4(x + r)}A${R} ${R} 0 0 1 ${r4(x)} ${r4(y + h - r)}V${r4(y + r)}A${R} ${R} 0 0 1 ${r4(x + r)} ${r4(y)}Z`;
};
const hexRGB = (hex) => { const h = String(hex || '#ffffff').replace('#', ''); const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6); return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]; };
const rgba = (hex, a) => { const [r, g, b] = hexRGB(hex); return `rgba(${r},${g},${b},${r4(clamp01(a))})`; };

// ── the app badges: MotionFast's plates and its vector glyphs, as SVG ────────────────────────────────────────────────
const APPS = {
  messages: { label: 'Messages', bg: ['#5BF675', '#15C939'], fg: '#fff', glyph: 'message' }, whatsapp: { label: 'WhatsApp', bg: ['#5BF675', '#15C939'], fg: '#fff', glyph: 'whatsapp' },
  phone: { label: 'Phone', bg: ['#5BF675', '#15C939'], fg: '#fff', glyph: 'phone' }, facetime: { label: 'FaceTime', bg: ['#5BF675', '#15C939'], fg: '#fff', glyph: 'video' },
  mail: { label: 'Mail', bg: ['#41B9FF', '#0A7CF5'], fg: '#fff', glyph: 'mail' }, gmail: { label: 'Gmail', bg: ['#FFFFFF', '#FFFFFF'], fg: '#EA4335', glyph: 'gmail', glyphScale: 0.40 },
  instagram: { label: 'Instagram', bg: ['#F9CE34', '#EE2A7B', '#6228D7'], fg: '#fff', glyph: 'camera' }, x: { label: 'X', bg: ['#000000', '#000000'], fg: '#fff', glyph: 'x', glyphScale: 0.32 },
  threads: { label: 'Threads', bg: ['#000000', '#000000'], fg: '#fff', glyph: 'threads', glyphScale: 1 / 3 }, chatgpt: { label: 'ChatGPT', bg: ['#26262A', '#000000'], fg: '#fff', glyph: 'spark' },
  maps: { label: 'Maps', bg: ['#5BF675', '#15C939'], fg: '#fff', glyph: 'pin' }, findmy: { label: 'Find My', bg: ['#5AD0FF', '#0A84C7'], fg: '#fff', glyph: 'pin' },
  paypal: { label: 'PayPal', bg: ['#2F6FD0', '#003087'], fg: '#fff', glyph: 'dollar' }, calendar: { label: 'Calendar', bg: ['#FFFFFF', '#F2F2F5'], fg: '#FF3B30', glyph: 'calendar' },
  notes: { label: 'Notes', bg: ['#FFE066', '#FFC800'], fg: '#4A3B00', glyph: 'note' }, youtube: { label: 'YouTube', bg: ['#FF4B4B', '#E00000'], fg: '#fff', glyph: 'play' },
  music: { label: 'Music', bg: ['#FF5E7A', '#F02A4B'], fg: '#fff', glyph: 'note-music' }, wallet: { label: 'Wallet', bg: ['#3ED0FF', '#0A84FF'], fg: '#fff', glyph: 'cart' },
  alert: { label: 'Alert', bg: ['#FF6A5E', '#E02617'], fg: '#fff', glyph: 'alert' }, bell: { label: 'Reminder', bg: ['#FFC04D', '#F09000'], fg: '#fff', glyph: 'bell' },
  star: { label: 'Star', bg: ['#FFE066', '#FFB800'], fg: '#fff', glyph: 'star' }, heart: { label: 'Health', bg: ['#FF6B8B', '#F0234C'], fg: '#fff', glyph: 'heart' },
  lock: { label: 'Security', bg: ['#8E8CF0', '#4B48D6'], fg: '#fff', glyph: 'lock' }, check: { label: 'Done', bg: ['#5BF675', '#15C939'], fg: '#fff', glyph: 'check' },
};
// the official marks MotionFast embeds (Gmail, Threads, X): viewBox, offset, paths with their fills
const BRANDS = {
  gmail: { vb: [0, 0, 36, 36], off: [3, 6.409091], paths: [
    ['#c5221f', 'm0 3.23863636v2.72727273l3.12784091 3.02727273 3.69034091 2.08636368.68181818-4.59034095-.68181818-4.27329546-1.90909091-1.43181818c-2.02329546-1.51704546-4.90909091-.07329545-4.90909091 2.45454545'],
    ['#fbbc04', 'm23.1818182 2.21590909-.6818182 4.32954546.6818182 4.53409095 3.3494318-1.65852277 3.46875-3.45511364v-2.72727273c0-2.5278409-2.8857955-3.97159091-4.9090909-2.45454545z'],
    ['#4285f4', 'm2.04545455 22.6704545h4.77272727v-11.590909l-6.81818182-5.11363641v14.65909091c0 1.1301136.91534091 2.0454545 2.04545455 2.0454545'],
    ['#34a853', 'm23.1818182 22.6704545h4.7727273c1.1301136 0 2.0454545-.9153409 2.0454545-2.0454545v-14.65909091l-6.8181818 5.11363641z'],
    ['#ea4335', 'm15 8.35227273-8.18181818-6.13636364v8.86363641l8.18181818 6.1363636 8.1818182-6.1363636v-8.86363641z']] },
  threads: { vb: [0, 0, 976.98, 1082], off: [0, 0], paths: [['#fff', 'M770.35,500.35c-1.35-156.85-86.39-251.37-230.02-251.37-95.87,0-176.5,43.36-218.85,112.47l92.82,64.71c24.05-37.940,57.25-69.45,118.23-69.45,68.77,0,104.34,38.28,114.5,109.42-33.2-5.08-66.4-7.79-100.61-7.79-185.65,0-273.05,84.02-273.05,195.13s87.4,179.55,216.14,179.550c141.27,0,225.62-95.19,260.18-213.09,35.91,16.26,60.64,54.2,60.64,111.12,0,152.45-175.82,235.45-324.88,235.45-219.86,0-363.5-144.32-363.5-379.08,0-287.62,190.05-471.91,445.48-471.91,171.42,0,256.11,75.21,313.7,176.16l94.86-66.4C913.31,94.5,773.4,1,563.36,1,228.65,1,1,238.48,1,583.01c0,315.06,222.91,497.99,488.51,497.99,219.52,0,441.42-128.05,441.42-347.24,0-114.5-65.72-190.39-160.58-233.41h0ZM485.44,718.85c-48.44,0-91.13-23.04-91.13-65.38,0-66.74,81.98-87.06,162.27-87.06,30.49,0,60.3,2.03,86.72,7.79-18.97,86.72-75.21,144.66-157.87,144.66h0Z']] },
  x: { vb: [0, 0, 1200, 1227], off: [0, 0], paths: [['white', 'M714.163 519.284L1160.89 0H1055.03L667.137 450.887L357.328 0H0L468.492 681.821L0 1226.37H105.866L515.491 750.218L842.672 1226.37H1200L714.137 519.284H714.163ZM569.165 687.828L521.697 619.934L144.011 79.6944H306.615L611.412 515.685L658.88 583.579L1055.08 1150.3H892.476L569.165 687.854V687.828Z']] },
};
// MotionFast's glyphs (drawGlyph), drawn in a −u…u box around (0, 0) in colour fg
function glyphSvg(kind, u, fg, id) {
  const n = (v) => r4(v * u);
  const P = (x, y) => `${n(x)} ${n(y)}`;
  const fill = `fill="${esc(fg)}"`;
  const strokeA = (w, cap = 'butt', join = 'miter') => `fill="none" stroke="${esc(fg)}" stroke-width="${n(w)}" stroke-linecap="${cap}" stroke-linejoin="${join}"`;
  const handset = (U, cy) => {
    const Q = (x, y) => `${r4(x * U)} ${r4(y * U)}`;
    return `<path transform="translate(0 ${r4(cy)}) rotate(${r4((-0.28 * 180) / Math.PI)})" d="M${Q(-0.70, -0.78)}C${Q(-0.40, -0.94)} ${Q(-0.20, -0.72)} ${Q(-0.26, -0.44)}C${Q(-0.32, -0.20)} ${Q(-0.14, 0.14)} ${Q(0.16, 0.30)}C${Q(0.44, 0.24)} ${Q(0.70, 0.42)} ${Q(0.58, 0.72)}C${Q(0.42, 1.00)} ${Q(-0.14, 0.86)} ${Q(-0.50, 0.30)}C${Q(-0.88, -0.28)} ${Q(-0.88, -0.68)} ${Q(-0.70, -0.78)}Z"`;
  };
  const cut = (shape, holes) => `<mask id="${id}"><rect x="${n(-2)}" y="${n(-2)}" width="${n(4)}" height="${n(4)}" fill="#fff"/>${holes}</mask><g mask="url(#${id})">${shape}</g>`;
  if (BRANDS[kind]) {
    const b = BRANDS[kind];
    const sc = (u * 2) / Math.max(b.vb[2], b.vb[3]);
    return `<g transform="scale(${r6(sc)}) translate(${r6(-b.vb[0] - b.vb[2] / 2 + b.off[0])} ${r6(-b.vb[1] - b.vb[3] / 2 + b.off[1])})">${b.paths.map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('')}</g>`;
  }
  switch (kind) {
    case 'message': return `<path ${fill} d="M${P(-0.82, -0.06)}C${P(-0.82, -0.78)} ${P(-0.24, -0.96)} ${P(0.02, -0.96)}C${P(0.52, -0.96)} ${P(0.86, -0.60)} ${P(0.86, -0.06)}C${P(0.86, 0.44)} ${P(0.44, 0.72)} ${P(0.02, 0.72)}C${P(-0.16, 0.72)} ${P(-0.32, 0.68)} ${P(-0.44, 0.62)}L${P(-0.84, 0.92)}C${P(-0.72, 0.62)} ${P(-0.70, 0.46)} ${P(-0.66, 0.40)}C${P(-0.80, 0.22)} ${P(-0.82, 0.10)} ${P(-0.82, -0.06)}Z"/>`;
    case 'whatsapp': return cut(`<circle cx="0" cy="${n(-0.06)}" r="${n(0.84)}" ${fill}/><path ${fill} d="M${P(-0.74, 0.30)}L${P(-0.98, 0.98)}L${P(-0.24, 0.72)}Z"/>`, `${handset(u * 0.54, -u * 0.06)} fill="#000"/>`);
    case 'phone': return `${handset(u, 0)} ${fill}/>`;
    case 'video': return `<path ${fill} d="${rr(-u * 0.88, -u * 0.54, u * 1.22, u * 1.08, u * 0.24)}M${P(0.42, -0.10)}L${P(0.88, -0.48)}L${P(0.88, 0.48)}L${P(0.42, 0.10)}Z"/>`;
    case 'mail': return cut(`<path ${fill} d="${rr(-u * 0.90, -u * 0.62, u * 1.80, u * 1.24, u * 0.18)}"/>`, `<path d="M${P(-0.74, -0.42)}L${P(0, 0.16)}L${P(0.74, -0.42)}" fill="none" stroke="#000" stroke-width="${n(0.16)}" stroke-linejoin="round"/>`);
    case 'camera': return `<path ${strokeA(0.17, 'butt', 'round')} d="${rr(-u * 0.82, -u * 0.82, u * 1.64, u * 1.64, u * 0.48)}"/><circle cx="0" cy="0" r="${n(0.36)}" ${strokeA(0.17, 'butt', 'round')}/><circle cx="${n(0.5)}" cy="${n(-0.5)}" r="${n(0.11)}" ${fill}/>`;
    case 'spark': return [0, 1, 2, 3].map((i) => `<path transform="rotate(${45 * i})" ${fill} d="M0 ${n(-0.92)}Q${P(0.13, 0)} 0 ${n(0.92)}Q${P(-0.13, 0)} 0 ${n(-0.92)}Z"/>`).join('');
    case 'pin': return cut(`<path ${fill} d="M0 ${n(0.94)}C${P(-0.64, 0.12)} ${P(-0.74, -0.18)} ${P(-0.74, -0.34)}C${P(-0.74, -0.76)} ${P(-0.40, -0.96)} 0 ${n(-0.96)}C${P(0.40, -0.96)} ${P(0.74, -0.76)} ${P(0.74, -0.34)}C${P(0.74, -0.18)} ${P(0.64, 0.12)} 0 ${n(0.94)}Z"/>`, `<circle cx="0" cy="${n(-0.34)}" r="${n(0.26)}" fill="#000"/>`);
    case 'dollar': return `<text x="0" y="${n(0.03)}" text-anchor="middle" dominant-baseline="middle" font-family="-apple-system, 'SF Pro Text', system-ui, sans-serif" font-weight="700" font-size="${n(1.9)}" ${fill}>$</text>`;
    case 'calendar': return `<path ${strokeA(0.15)} d="${rr(-u * 0.82, -u * 0.70, u * 1.64, u * 1.52, u * 0.20)}M${P(-0.82, -0.24)}L${P(0.82, -0.24)}"/><path ${strokeA(0.15, 'round')} d="M${P(-0.42, -0.94)}L${P(-0.42, -0.52)}M${P(0.42, -0.94)}L${P(0.42, -0.52)}"/>`;
    case 'note': return `<path ${strokeA(0.16, 'round')} d="${[0, 1, 2].map((i) => `M${P(-0.72, -0.44 + i * 0.44)}L${P(i === 2 ? 0.16 : 0.72, -0.44 + i * 0.44)}`).join('')}"/>`;
    case 'note-music': return `<circle cx="${n(-0.38)}" cy="${n(0.54)}" r="${n(0.34)}" ${fill}/><circle cx="${n(0.44)}" cy="${n(0.30)}" r="${n(0.34)}" ${fill}/><path ${fill} d="M${P(-0.06, 0.54)}L${P(-0.06, -0.72)}L${P(0.78, -0.94)}L${P(0.78, 0.30)}L${P(0.52, 0.30)}L${P(0.52, -0.62)}L${P(0.20, -0.54)}L${P(0.20, 0.54)}Z"/>`;
    case 'play': return `<path ${fill} d="M${P(-0.52, -0.80)}L${P(0.80, 0)}L${P(-0.52, 0.80)}Z"/>`;
    case 'cart': return `<path ${strokeA(0.15, 'round', 'round')} d="M${P(-0.86, -0.66)}L${P(-0.52, -0.66)}L${P(-0.22, 0.36)}L${P(0.66, 0.36)}L${P(0.88, -0.30)}L${P(-0.40, -0.30)}"/><circle cx="${n(-0.14)}" cy="${n(0.74)}" r="${n(0.15)}" ${fill}/><circle cx="${n(0.56)}" cy="${n(0.74)}" r="${n(0.15)}" ${fill}/>`;
    case 'alert': return `<path ${fill} d="${rr(-u * 0.15, -u * 0.86, u * 0.30, u * 1.10, u * 0.15)}"/><circle cx="0" cy="${n(0.66)}" r="${n(0.19)}" ${fill}/>`;
    case 'bell': return `<path ${fill} d="M${P(-0.74, 0.40)}C${P(-0.44, 0.22)} ${P(-0.56, -0.16)} ${P(-0.52, -0.36)}C${P(-0.46, -0.78)} ${P(-0.22, -0.90)} 0 ${n(-0.90)}C${P(0.22, -0.90)} ${P(0.46, -0.78)} ${P(0.52, -0.36)}C${P(0.56, -0.16)} ${P(0.44, 0.22)} ${P(0.74, 0.40)}Z"/><path ${fill} d="M${P(0.22, 0.62)}A${n(0.22)} ${n(0.22)} 0 0 1 ${P(-0.22, 0.62)}Z"/>`;
    case 'star': return `<path ${fill} d="${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? 0.40 : 0.94; return `${i ? 'L' : 'M'}${P(Math.cos(a) * rad, Math.sin(a) * rad)}`; }).join('')}Z"/>`;
    case 'heart': return `<path ${fill} d="M0 ${n(0.88)}C${P(-1.42, -0.10)} ${P(-0.70, -1.16)} 0 ${n(-0.40)}C${P(0.70, -1.16)} ${P(1.42, -0.10)} 0 ${n(0.88)}Z"/>`;
    case 'lock': return `<path ${strokeA(0.16)} d="M${P(-0.44, -0.16)}L${P(-0.44, -0.50)}C${P(-0.44, -0.94)} ${P(0.44, -0.94)} ${P(0.44, -0.50)}L${P(0.44, -0.16)}"/><path ${fill} d="${rr(-u * 0.68, -u * 0.18, u * 1.36, u * 1.06, u * 0.18)}"/>`;
    default: return `<path ${strokeA(0.21, 'round', 'round')} d="M${P(-0.66, 0.04)}L${P(-0.16, 0.54)}L${P(0.70, -0.52)}"/>`;
  }
}
const nameTint = (s) => { let h = 0; for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0; const hue = h % 360; return [`hsl(${hue},62%,64%)`, `hsl(${(hue + 26) % 360},58%,44%)`]; };
const splitWords = (t) => String(t || '').trim().split(/\s+/).filter(Boolean);
const initialsOf = (s) => splitWords(s).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function parseScript(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split('|').map((v) => v.trim());
    let app = (parts[0] || 'messages').toLowerCase();
    const avatar = app.startsWith('@');
    if (avatar) app = app.slice(1);
    if (app === 'x.com' || app === 'twitter') app = 'x';
    if (!APPS[app]) app = 'messages';
    out.push({ app, avatar, title: parts[1] || APPS[app].label, msg: parts[2] || '', time: parts[3] || 'now', badge: parts[4] ? parseInt(parts[4], 10) || 0 : 0 });
  }
  return out;
}
// what measure() and build() both read: the cards, their fonts (frame px)
function inputs(settings, frame) {
  const p = { ...D0, ...settings };
  const items = parseScript(p.script);
  const cardW = frame.W * clamp01(num(p.cardWidth, 64) / 100);
  const s = Math.min(cardW / REF_CARD_W, frame.H / REF_H);
  const family = String(p.fontFamily || D0.fontFamily);
  const F = {
    title: { font: family, size: num(p.titleSize, 36) * s, weight: num(p.titleWeight, 700) },
    msg: { font: family, size: num(p.msgSize, 33) * s, weight: num(p.msgWeight, 400) },
    time: { font: family, size: num(p.timeSize, 27) * s, weight: 500 },
  };
  const iconSize = num(p.iconSize, 88) * s;
  F.badge = { font: family, size: iconSize * 0.40 * 0.62, weight: 700 };
  F.ini = { font: family, size: iconSize * 0.40, weight: 600 };
  return { p, items, cardW, s, family, F, iconSize };
}

export default {
  id: 'notice-stack',
  name: 'Notice Stack',
  category: 'Notifications',
  v: 1,
  fields,
  // titles and messages with their offsets (where MotionFast's cut and wrap fall), times, counts, initials, the '…'
  measure({ settings, frame }) {
    const I = inputs(settings, frame);
    const out = [];
    const seen = new Set();
    let chars = 0;
    const req = (k, text, f) => {
      const len = Array.from(text).length;
      if (!text || seen.has(k) || len > 256 || out.length >= 128 || chars + len > 4000) return;
      seen.add(k); chars += len;
      out.push({ key: k, text, font: f.font, size: f.size, weight: f.weight });
    };
    req('ell.t', '…', I.F.title); req('ell.m', '…', I.F.msg);
    I.items.forEach((it, i) => {
      req(`ti[${i}]`, it.title, I.F.title);
      req(`ms[${i}]`, splitWords(it.msg).join(' '), I.F.msg);
      req(`tm[${i}]`, it.time, I.F.time);
      if (it.badge > 0) req(`bd[${i}]`, String(it.badge), I.F.badge);
      if (it.avatar) req(`in[${i}]`, initialsOf(it.title), I.F.ini);
    });
    return out;
  },
  build({ settings, frame, metrics }) {
    const I = inputs(settings, frame);
    const { p, items, cardW, s, F, iconSize, family } = I;
    const { W, H } = frame;
    const M = metrics || {};
    const warnings = [];
    let estimated = 0;
    if (!items.length) return { duration: 1, layers: [{ key: 'empty', type: 'null', name: 'No notices' }], warnings: ['No notices in the script.'] };
    const n = items.length;
    const stagger = num(p.stagger, 0.85), entryDur = num(p.entryDur, 0.82), start = num(p.startDelay, 0.25);
    const exitMode = str(p.exit, 'none');
    const hold = num(p.holdEnd, 1.4);
    const D = r4(Math.max(1, start + stagger * (n - 1) + entryDur + hold + (exitMode !== 'none' ? num(p.exitDur, 0.5) : 0)));
    // ── the cards' layout (MotionFast stackLayout) ──
    const padX = num(p.padX, 26) * s, padY = num(p.padY, 24) * s, iconGap = num(p.iconGap, 24) * s;
    const titleSize = F.title.size, msgSize = F.msg.size, timeSize = F.time.size;
    const maxLines = Math.max(1, Math.round(num(p.maxLines, 2)));
    const textX = padX + iconSize + iconGap;
    const fullW = Math.max(20, cardW - textX - padX);
    const width = (k, text, f) => {
      const m = M[k];
      if (m && Number.isFinite(m.width)) return m.width;
      estimated += 1;
      return Array.from(text).length * 0.55 * f.size;
    };
    const ellT = width('ell.t', '…', F.title), ellM = width('ell.m', '…', F.msg);
    // a prefix of a measured string (offsets), else the estimate
    const prefixW = (k, text, len, f) => { const m = M[k]; return m && Array.isArray(m.offsets) ? m.offsets[Math.min(len, m.offsets.length - 1)] : len * 0.55 * f.size; };
    const boxOf = (k, f) => { const m = M[k]; return m && Number.isFinite(m.ascent) ? m : { ascent: f.size * 0.93, descent: f.size * 0.24, middle: f.size * 0.3 }; };
    items.forEach((it, i) => {
      it.timeW = it.time ? width(`tm[${i}]`, it.time, F.time) : 0;
      // truncate: cut a character at a time until "text…" fits the title column
      const maxT = Math.max(20, fullW - (it.timeW ? it.timeW + padX * 0.7 : 0));
      const chars = Array.from(it.title);
      if (!it.title || width(`ti[${i}]`, it.title, F.title) <= maxT) it.titleText = it.title;
      else {
        let len = chars.length;
        while (len > 1 && prefixW(`ti[${i}]`, it.title, len, F.title) + ellT > maxT) len -= 1;
        it.titleText = `${chars.slice(0, len).join('').trimEnd()}…`;
      }
      // wrap the message to the column, Max lines; '…' on the last line when words are left over
      const words = splitWords(it.msg);
      const mk = `ms[${i}]`;
      const starts = [];
      let c = 0;
      for (const w of words) { starts.push(c); c += Array.from(w).length + 1; }
      const runW = (a, b) => prefixW(mk, '', starts[b] + Array.from(words[b]).length, F.msg) - prefixW(mk, '', starts[a], F.msg);
      if (!M[mk] && words.length) estimated += 1;
      const lines = [];
      let a0 = -1, used = 0;
      for (let k = 0; k < words.length; k += 1) {
        if (a0 < 0) { a0 = k; continue; }
        if (runW(a0, k) > fullW) { lines.push([a0, k - 1]); a0 = k; if (lines.length >= maxLines) { a0 = -1; break; } }
      }
      if (lines.length < maxLines && a0 >= 0) lines.push([a0, words.length - 1]);
      it.lines = lines.map(([x, y]) => words.slice(x, y + 1).join(' '));
      used = lines.reduce((acc, [x, y]) => acc + (y - x + 1), 0);
      if (lines.length && used < words.length) {
        const [x] = lines[lines.length - 1];
        const lineChars = Array.from(it.lines[it.lines.length - 1]);
        let len = lineChars.length;
        const base = prefixW(mk, '', starts[x], F.msg);
        while (len > 1 && prefixW(mk, '', starts[x] + len, F.msg) - base + ellM > fullW) len -= 1;
        it.lines[it.lines.length - 1] = `${lineChars.slice(0, len).join('')}…`;
      }
      const textH = titleSize * 1.16 + (it.lines.length ? it.lines.length * msgSize * 1.3 + msgSize * 0.16 : 0);
      it.h = Math.max(iconSize + padY * 2, textH + padY * 2);
      it.w = cardW;
    });

    // ── MotionFast's draw(): every card's slot, entry / exit move, opacity and blur at a time ──
    const gapY = H * (num(p.gapY, 2.0) / 100);
    const ez = easeFn(p.entryEase), ezOut = easeFn(p.exitEase);
    const entry = str(p.entry, 'slideDown');
    const over = num(p.overshoot, 8) / 100;
    const popA = bezierFn(POP_A), popB = bezierFn(POP_B);
    const stackMode = p.stack === 'down' || p.stack === 'pushDown' ? 'down' : p.stack === 'fan' ? 'fan' : 'up';
    const growsDown = stackMode !== 'up';
    const seq = items.map((_, i) => i);
    if (growsDown) seq.reverse();
    const alignX = str(p.align, 'center');
    const x0 = alignX === 'left' ? W * 0.05 : alignX === 'right' ? W * 0.95 - cardW : (W - cardW) / 2;
    const vAlign = str(p.vAlign, 'center');
    const margin = H * 0.07;
    const blurAmt = num(p.entryBlur, 14);
    const poseAt = (time) => {
      const st = items.map((it, i) => {
        const t0 = start + stagger * i;
        const k = clamp01((time - t0) / Math.max(0.001, entryDur));
        const e = entry === 'pop' ? (k >= 1 ? 1 : (k < 0.58 ? (1 + over) * popA(k / 0.58) : (1 + over) + (1 - (1 + over)) * popB((k - 0.58) / 0.42))) : ez(k);
        let out = 0, exitK = 0;
        if (exitMode !== 'none') { const te = t0 + entryDur + hold; exitK = clamp01((time - te) / Math.max(0.001, num(p.exitDur, 0.5))); out = clamp01(ezOut(exitK)); }
        return { t0, k, e, out, exitK, open: AE_IN(k) * (1 - AE_IN(exitK)), appeared: time >= t0, textT: time - (t0 + entryDur * 0.35) };
      });
      const occ = items.map((it, i) => it.h * st[i].open);
      const gaps = new Array(n).fill(0), extents = [...occ], depths = new Array(n).fill(0);
      let after = 0;
      for (let q = seq.length - 1; q >= 0; q -= 1) { const i = seq[q], open = st[i].open; gaps[i] = gapY * open * after; after = open + (1 - open) * after; }
      if (stackMode === 'fan') {
        let covered = 0, depth = 0;
        for (const i of seq) { const open = st[i].open; const sliver = gapY * 0.5 + items[i].h * 0.16; extents[i] = open * lerp(items[i].h, sliver, covered); depths[i] = depth; covered = open + (1 - open) * covered; depth += open; }
      }
      const totalH = seq.reduce((sum, i) => sum + extents[i] + (stackMode === 'fan' ? 0 : gaps[i]), 0);
      const yTop = vAlign === 'top' ? margin : vAlign === 'bottom' ? H - margin - totalH : (H - totalH) / 2;
      const res = new Array(n);
      let y = yTop;
      seq.forEach((i) => {
        const it = items[i], a = st[i];
        const extent = extents[i];
        const slotY = growsDown ? y + extent - it.h : y;
        const slot = { x: x0, y: slotY, scale: 1, dim: null };
        if (stackMode === 'fan') { slot.scale = 1 - Math.min(0.14, depths[i] * 0.035); slot.dim = Math.max(0.35, 1 - depths[i] * 0.16); }
        y += stackMode === 'fan' ? extent : occ[i] + gaps[i];
        const w = it.w, h = it.h;
        let alpha = 1, sx = 1, sy = 1, tx = 0, ty = 0, blur = 0, rot = 0;
        const d = 1 - a.e;
        const fadeIn = AE_IN(clamp01(a.k / 0.55));
        if (entry === 'slideDown') { ty = -d * h * 0.5; alpha = fadeIn; sx = sy = lerp(0.94, 1, a.e); blur = d * blurAmt; } else if (entry === 'rise') { ty = d * h * 0.5; alpha = fadeIn; sx = sy = lerp(0.94, 1, a.e); blur = d * blurAmt; } else if (entry === 'slideLeft') { tx = -d * (slot.x + w * 1.15); alpha = fadeIn; blur = d * blurAmt; } else if (entry === 'slideRight') { tx = d * (W - slot.x + w * 0.15); alpha = fadeIn; blur = d * blurAmt; } else if (entry === 'pop') { sx = sy = a.e; alpha = fadeIn; } else if (entry === 'blurIn') { sx = sy = lerp(1.10, 1, a.e); alpha = a.e; blur = d * Math.max(6, blurAmt * 1.6); } else if (entry === 'flip') { sy = Math.max(0.02, Math.cos(d * Math.PI * 0.5)); alpha = fadeIn; } else { alpha = a.e; blur = d * blurAmt; }
        if (a.out > 0) {
          const o = a.out;
          if (exitMode === 'fade') alpha *= 1 - o;
          else if (exitMode === 'slideUp') { ty -= o * (slot.y + h * 1.2); alpha *= 1 - o * 0.4; } else if (exitMode === 'slideDown') { ty += o * (H - slot.y + h * 0.2); alpha *= 1 - o * 0.4; } else if (exitMode === 'slideLeft') { tx -= o * (slot.x + w * 1.15); alpha *= 1 - o * 0.4; } else if (exitMode === 'slideRight') { tx += o * (W - slot.x); alpha *= 1 - o * 0.4; } else if (exitMode === 'scaleOut') { const k2 = 1 - o; sx *= k2; sy *= k2; alpha *= k2; } else if (exitMode === 'blurOut') { const k2 = lerp(1, 1.10, o); sx *= k2; sy *= k2; alpha *= 1 - o; blur += o * Math.max(6, blurAmt * 1.6); } else if (exitMode === 'flip') { sy *= Math.max(0.02, Math.cos(o * Math.PI * 0.5)); alpha *= 1 - o * o; } else if (exitMode === 'popOut') { const k2 = o < 0.3 ? 1 + over * (o / 0.3) : (1 + over) * (1 - (o - 0.3) / 0.7); sx *= k2; sy *= k2; alpha *= 1 - clamp01((o - 0.3) / 0.7); } else if (exitMode === 'drop') { const fall = a.exitK * a.exitK; ty += fall * (H - slot.y + h * 1.5); rot = a.exitK * 0.14; alpha *= 1 - o * 0.35; }
        }
        if (slot.dim != null) alpha *= slot.dim;
        const shown = a.appeared && a.e > 0.0001 && a.out < 1 && alpha > 0.002;
        const oy = growsDown ? slot.y + h : slot.y;
        res[i] = { shown, alpha: shown ? alpha : 0, px: x0 + w / 2 + tx, py: oy + ty, sx: sx * slot.scale, sy: sy * slot.scale, rot, blur: blur * s, textT: a.textT, a };
      });
      return res;
    };
    // the kinks of every pose function: each card's start, its fade-in's end, its entry's end (and the pop's split), its exit
    // and the eased moves they are made of (each card's entry, its slot opening on AE In, its fade-in, its exit)
    const kinks = { pos: [], alpha: [] };
    const drivers = [];
    const AEK = ['AE In (arrive)'];
    for (let i = 0; i < n; i += 1) {
      const t0 = start + stagger * i;
      kinks.pos.push(t0, t0 + entryDur);
      kinks.alpha.push(t0, t0 + entryDur * 0.55, t0 + entryDur);
      if (entry === 'pop') { kinks.pos.push(t0 + entryDur * 0.58); kinks.alpha.push(t0 + entryDur * 0.58); drivers.push({ a: t0, b: t0 + entryDur * 0.58, fn: popA, key: ['Custom', POP_A] }, { a: t0 + entryDur * 0.58, b: t0 + entryDur, fn: popB, key: ['Custom', POP_B] }); } else drivers.push({ a: t0, b: t0 + entryDur, fn: ez, key: easeKey(p.entryEase) });
      drivers.push({ a: t0, b: t0 + entryDur, fn: AE_IN, key: AEK }, { a: t0, b: t0 + entryDur * 0.55, fn: AE_IN, key: AEK });
      if (exitMode !== 'none') {
        const te = t0 + entryDur + hold, ed = num(p.exitDur, 0.5);
        kinks.pos.push(te, te + ed); kinks.alpha.push(te, te + ed);
        if (exitMode === 'popOut') { kinks.pos.push(te + ed * 0.3); kinks.alpha.push(te + ed * 0.3); }
        drivers.push({ a: te, b: te + ed, fn: ezOut, key: easeKey(p.exitEase) }, { a: te, b: te + ed, fn: AE_IN, key: AEK });
      }
    }
    const cache = new Map();
    const pose = (t) => { const k = Math.round(t * 1e7); if (!cache.has(k)) { if (cache.size > 20000) cache.clear(); cache.set(k, poseAt(t)); } return cache.get(k); };
    // when each card shows (MotionFast skips it otherwise): its span
    const spans = items.map((_, i) => {
      let a = null, b = null;
      for (let q = 0; q <= Math.ceil(D * 240); q += 1) { const t = Math.min(D, q / 240); if (pose(t)[i].shown) { if (a === null) a = t; b = t; } }
      // (from the card's start: its whole entry is then one eased move on its layers)
      const t0 = start + stagger * i;
      return a === null ? null : { a: Math.max(0, Math.min(a - 1 / 240, t0)), b: Math.min(D, b + 1 / 240) };
    });

    // ── layers ──
    const layers = [];
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const span = (t0, t1) => {
      const a0 = Math.max(0, Math.min(D - 0.1, Math.floor(t0 * 1e4) / 1e4));
      const a1 = Math.min(D, Math.max(a0 + 0.1, Math.ceil(t1 * 1e4) / 1e4));
      return a1 >= D - 1e-9 ? { freeStart: a0 } : { freeStart: a0, trimEnd: r4(a1 - a0) };
    };
    const lenOf = (ly) => (ly.trimEnd !== undefined ? ly.trimEnd : D - (ly.freeStart || 0));
    const pctX = (v) => (v / W) * 100, pctY = (v) => (v / H) * 100;
    // a fitted track on a layer's own span; past ±1150 (a key's range ±1200) keys hold v / m and a ƒx gives v
    const fitTo = (ly, prop, f, tol, lo = -Infinity, extra = null) => {
      const a = ly.freeStart || 0, b = a + lenOf(ly);
      const kk = prop === 'opacity' ? kinks.alpha : kinks.pos;
      let keys = fitKeys(f, a, b, extra ? [...kk, ...extra.kinks] : kk, tol, extra ? [...drivers, ...extra.drivers] : drivers);
      const big = Math.max(...keys.map((k) => Math.abs(k[1])));
      const pk = ly.propertyKeyframes = ly.propertyKeyframes || {};
      if (prop === 'scaleX' || prop === 'scaleY') {
        // a scale key stops at 0.1: keys hold 1 + value and a ƒx takes the 1 off
        if (Math.min(...keys.map((k) => k[1])) < 0.1) { keys = keys.map(([t, v, ...r]) => [t, v + 1, ...r]); ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx('value-1') }; }
      } else if ((prop === 'translateX' || prop === 'translateY' || prop === 'blur') && big > (prop === 'blur' ? 39 : 1150)) {
        const m = Math.ceil(big / (prop === 'blur' ? 39 : 1150));
        keys = keys.map(([t, v, ...r]) => [t, v / m, ...r]);
        ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx(`value*${m}`) };
      }
      if (lo > -Infinity) keys = keys.map(([t, v, ...r]) => [t, Math.max(lo, v), ...r]);
      pk[prop] = track(lenOf(ly), keys, a);
    };
    const mode = str(p.textReveal, 'words');
    const tDur = mode === 'line' ? LINE_IN_DUR : WORDS_IN_DUR + num(p.wordStagger, 0.035) * 6;
    const wst = num(p.wordStagger, 0.035);
    const r = (w, h) => Math.min(w, h) * clamp01(num(p.corner, 46) / 100) / 2;
    // (the entries that blur: every one but Pop and Flip; Blur in at least 6; the Blur out exit)
    const anyBlur = (blurAmt > 0 && !['pop', 'flip'].includes(entry)) || entry === 'blurIn' || exitMode === 'blurOut';
    let budgetLeft = 396;
    let dropped = 0;

    items.forEach((it, i) => {
      const sp = spans[i];
      if (!sp) return;
      const def = APPS[it.app];
      const per = 6 + it.lines.length + (it.avatar ? 1 : 0) + (p.badge && it.badge > 0 && !it.avatar ? 2 : 0) + (mode === 'line' ? 1 + it.lines.length : 0);
      if (per > budgetLeft) { dropped += 1; return; }
      budgetLeft -= per;
      const w = it.w, h = it.h;
      const nk = `n[${i}]`;
      const top = growsDown ? -h : 0;   // the card's top edge from its pinned edge
      // ── the card's null: its place and its move ──
      const nul = { key: nk, type: 'null', name: `Notice ${i + 1}`, ...span(sp.a, sp.b) };
      fitTo(nul, 'translateX', (t) => pose(t)[i].px - W / 2, 0.08);
      fitTo(nul, 'translateY', (t) => pose(t)[i].py - H / 2, 0.08);
      {
        const sxs = [...Array(21).keys()].map((q) => pose(sp.a + ((sp.b - sp.a) * q) / 20)[i]);
        if (sxs.some((v) => Math.abs(v.sx - 1) > 1e-6) || entry === 'pop' || stackMode === 'fan' || ['scaleOut', 'blurOut', 'popOut', 'flip'].includes(exitMode)) fitTo(nul, 'scaleX', (t) => pose(t)[i].sx, 0.0005);
        if (sxs.some((v) => Math.abs(v.sy - 1) > 1e-6) || entry === 'pop' || entry === 'flip' || stackMode === 'fan' || ['scaleOut', 'blurOut', 'popOut', 'flip'].includes(exitMode)) fitTo(nul, 'scaleY', (t) => pose(t)[i].sy, 0.0005);
        if (exitMode === 'drop') fitTo(nul, 'rotate', (t) => (pose(t)[i].rot * 180) / Math.PI, 0.01);
      }
      layers.push(nul);
      // every layer of the card: its opacity (the card's × its own), the card's blur
      const cardLayer = (ly, own = null, extra = null) => {
        Object.assign(ly, span(sp.a, sp.b), child(nk));
        fitTo(ly, 'opacity', (t) => { const q = pose(t)[i]; return q.alpha * (own ? own(t, q) : 1); }, 0.005, 0, extra);
        if (anyBlur) fitTo(ly, 'blur', (t) => pose(t)[i].blur * BLUR_K, 0.05, 0);
        layers.push(ly);
        return ly;
      };
      // ── the glass plate ──
      const pad = Math.ceil(Math.max(num(p.shadow, 30), num(p.glow, 0)) * s * 2 + 4);
      const R = r(w, h);
      const fillA = num(p.glassOpacity, 62) / 100, sh = num(p.shadow, 30) * s, glow = num(p.glow, 0) * s;
      const ang = (num(p.lightAngle, 90) * Math.PI) / 180, dx = Math.cos(ang), dy = -Math.sin(ang), cx = w / 2, cy = h / 2, rad = Math.max(w, h) / 2;
      const line = `x1="${r4(cx - dx * rad)}" y1="${r4(cy - dy * rad)}" x2="${r4(cx + dx * rad)}" y2="${r4(cy + dy * rad)}" gradientUnits="userSpaceOnUse"`;
      const sheen = num(p.sheen, 26) / 100, bevel = num(p.bevel, 62) / 100, bw = num(p.bevelSize, 5) * s, strokeA = num(p.strokeOpacity, 34) / 100;
      const stop = (o, c) => `<stop offset="${o}" stop-color="${c}"/>`;
      const defs = `${sh > 0 ? `<filter id="sh" x="-30%" y="-60%" width="160%" height="220%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="${r4(sh * 0.36)}" stdDeviation="${r4(sh / 2)}" flood-color="#000" flood-opacity="${r4(clamp01(num(p.shadowOpacity, 26) / 100))}"/></filter>` : ''}`
        + `${glow > 0 ? `<filter id="gl" x="-30%" y="-60%" width="160%" height="220%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="0" stdDeviation="${r4(glow / 2)}" flood-color="${esc(rgba(p.glassColor, 0.75))}"/></filter>` : ''}`
        + `<clipPath id="pc"><path d="${rr(0, 0, w, h, R)}"/></clipPath>`
        + `<linearGradient id="sg" ${line}>${stop(0, rgba('#ffffff', 0.5 * sheen))}${stop(0.26, rgba('#ffffff', 0.07 * sheen))}${stop(0.7, rgba('#000000', 0.03 * sheen))}${stop(1, rgba('#000000', 0.11 * sheen))}</linearGradient>`
        + `<linearGradient id="bg" ${line}>${stop(0, rgba('#ffffff', bevel))}${stop(0.12, rgba('#ffffff', 0.44 * bevel))}${stop(0.38, rgba('#ffffff', 0.05 * bevel))}${stop(0.66, rgba('#000000', 0.05 * bevel))}${stop(0.9, rgba('#ffffff', 0.22 * bevel))}${stop(1, rgba('#ffffff', 0.62 * bevel))}</linearGradient>`;
      const body = `<path d="${rr(0, 0, w, h, R)}" fill="${esc(rgba(p.glassColor, fillA))}"${sh > 0 ? ' filter="url(#sh)"' : ''}/>`
        + (glow > 0 ? `<path d="${rr(0, 0, w, h, R)}" fill="${esc(rgba(p.glassColor, 0.01))}" filter="url(#gl)"/>` : '')
        + (sheen > 0 ? `<rect x="0" y="0" width="${r4(w)}" height="${r4(h)}" fill="url(#sg)" clip-path="url(#pc)"/>` : '')
        + (bevel > 0 ? `<path d="${rr(0, 0, w, h, R)}" fill="none" stroke="url(#bg)" stroke-width="${r4(bw * 2)}" clip-path="url(#pc)"/>` : '')
        + (strokeA > 0 ? `<path d="${rr(0, 0, w, h, R)}" fill="none" stroke="${esc(rgba('#ffffff', strokeA))}" stroke-width="${r4(Math.max(1, 1.6 * s))}"/>` : '');
      cardLayer({ key: `glass[${i}]`, type: 'image', name: 'Glass', src: svgUrl(w + 2 * pad, h + 2 * pad, `${-pad} ${-pad} ${r4(w + 2 * pad)} ${r4(h + 2 * pad)}`, body, defs),
        panX: r6(pctX(0)), panY: r6(pctY(top + h / 2)) });
      // ── the app icon ──
      const ix = padX, iy = (h - iconSize) / 2;
      const size = iconSize;
      const gs = def.glyphScale ?? 0.30;
      const ip = Math.ceil(size * 0.4);
      const grad = (id, stops, x, y, sz) => `<linearGradient id="${id}" x1="0" y1="${r4(y)}" x2="0" y2="${r4(y + sz)}" gradientUnits="userSpaceOnUse">${stops.map((c, k) => stop(r4(k / Math.max(1, stops.length - 1)), c)).join('')}</linearGradient>`;
      const ir = it.avatar ? size / 2 : size * clamp01(num(p.iconCorner, 54) / 100) / 2;
      let idefs = `<filter id="is" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="${r4(size * 0.05)}" stdDeviation="${r4(size * 0.08)}" flood-color="#000" flood-opacity="0.22"/></filter>`;
      let ibody;
      if (it.avatar) {
        const [c1, c2] = nameTint(it.title);
        idefs += grad('ia', [c1, c2], 0, 0, size);
        const cs = size * 0.42, ccx = size - cs * 0.78, ccy = size - cs * 0.78;
        idefs += grad('ic', def.bg, ccx, ccy, cs);
        ibody = `<path d="${rr(0, 0, size, size, ir)}" fill="url(#ia)" filter="url(#is)"/><path d="${rr(0, 0, size, size, ir)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="${r4(Math.max(1, s * 1.2))}"/>`
          + `<circle cx="${r4(ccx + cs / 2)}" cy="${r4(ccy + cs / 2)}" r="${r4(cs / 2 + s * 2.4)}" fill="${esc(rgba(p.glassColor, 0.92))}"/><path d="${rr(ccx, ccy, cs, cs, cs / 2)}" fill="url(#ic)"/>`
          + `<g transform="translate(${r4(ccx + cs / 2)} ${r4(ccy + cs / 2)})">${glyphSvg(def.glyph, cs * gs, def.fg, `m${i}c`)}</g>`;
      } else {
        idefs += grad('ia', def.bg, 0, 0, size);
        ibody = `<path d="${rr(0, 0, size, size, ir)}" fill="url(#ia)" filter="url(#is)"/><path d="${rr(0, 0, size, size, ir)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="${r4(Math.max(1, s * 1.2))}"/>`
          + `<g transform="translate(${r4(size / 2)} ${r4(size / 2)})">${glyphSvg(def.glyph, size * gs, def.fg, `m${i}`)}</g>`;
      }
      const SS = 2;
      cardLayer({ key: `icon[${i}]`, type: 'image', name: `${def.label} icon`, zoom: r6(1 / SS),
        src: svgUrl((size + 2 * ip) * SS, (size + 2 * ip) * SS, `${-ip} ${-ip} ${r4(size + 2 * ip)} ${r4(size + 2 * ip)}`, ibody, idefs),
        panX: r6(pctX(-w / 2 + ix + size / 2)), panY: r6(pctY(top + iy + size / 2)) });
      // ── texts ──
      const blockH = titleSize * 1.16 + (it.lines.length ? it.lines.length * msgSize * 1.3 + msgSize * 0.16 : 0);
      const tY0 = (h - blockH) / 2 + titleSize * 0.92;
      const titleBox = boxOf(`ti[${i}]`, F.title), msgBox = boxOf(`ms[${i}]`, F.msg), timeBox = boxOf(`tm[${i}]`, F.time);
      // MotionFast's quirk: the unread badge's draw leaves the canvas on the 'middle' baseline, so on a card with a
      // badge the title, time and message are drawn with their middle line where their baseline should be
      const midShift = p.badge && it.badge > 0 && !it.avatar;
      const baseOf = (y, box) => (midShift ? y + box.middle : y);
      // a left-aligned single line (px box wider than it, so it never wraps) whose left end and baseline are MotionFast's
      const lineLayer = (k2, name, text, f, color, baseline, box, delay) => {
        const boxW = fullW + f.size * 4;
        const ly = { key: k2, name, type: 'text', textContent: text, textColor: color, textFontFamily: family, textFontWeight: f.weight, textFontSizeUnit: 'px', textFontSize: r4(f.size),
          textAlign: 'left', textWidthUnit: 'px', textWidthPx: r4(boxW), textLineHeight: 1,
          panX: r6(pctX(-w / 2 + textX + boxW / 2)), panY: r6(pctY(top + baseOf(baseline, box) - (box.ascent - box.descent) / 2)) };
        const nWords = splitWords(text).length;
        if (mode === 'words') {
          // AE Words_In: each word over tDur / span, the next stagger / 0.2 of that later, on AE In; up from 10 px
          const spanW = Math.max(0.0001, 1 + (wst * Math.max(0, nWords - 1)) / WORDS_IN_DUR);
          const dur = tDur / spanW;
          ly.textAnimators = [{ aid: 'a1', name: 'Words in', enabled: true,
            range: { drive: 'time', animate: 'in', basedOn: 'words', order: 'forward', delay: r4(delay - sp.a), stagger: r4((wst / WORDS_IN_DUR) * dur), duration: r4(dur), curve: 'AE In (arrive)' },
            effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }, { pid: 'p2', type: 'position', enabled: true, x: 0, y: r4(10 * s), z: 0 }] }];
        }
        return ly;
      };
      const reveal = (delay) => (mode === 'fade' ? (t) => clamp01((t - delay) / Math.max(0.001, tDur)) : null);
      const t0 = start + stagger * i;
      const textStart = t0 + entryDur * 0.35;
      // the wipe of Line In: a matte rectangle growing from the line's left end (its rise on the text layer)
      const wipe = (ly, k2, text, f, baseline, delay) => {
        if (mode !== 'line') return;
        const mw = Math.max(1, width(k2 === 'title' ? `ti[${i}]` : `ms[${i}]`, text, f));
        const lineW = text === it.titleText && k2 === 'title' ? (it.titleText === it.title ? mw : prefixW(`ti[${i}]`, it.title, Array.from(it.titleText).length - 1, F.title) + ellT) : null;
        const ww = lineW ?? mw;
        const mk2 = `wipe[${i}].${k2}`;
        const mat = { key: mk2, type: 'shape', name: 'Line wipe', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(ww + 4 * s), shapeHeightPx: r4(400 * s), shapeFillColor: '#ffffff',
          panX: r6(pctX(-w / 2 + textX - 2 * s + (ww + 4 * s) / 2)), panY: r6(pctY(top + baseline)) };
        Object.assign(mat, span(sp.a, sp.b), child(nk));
        const wOf = (t) => Math.max(0.05, ww * clamp01((t - delay) / LINE_IN_DUR) + 4 * s);
        fitTo(mat, 'shapeWidthPx', wOf, 0.02, -Infinity, ramp(delay, delay + LINE_IN_DUR));
        fitTo(mat, 'translateX', (t) => (wOf(t) - (ww + 4 * s)) / 2, 0.01, -Infinity, ramp(delay, delay + LINE_IN_DUR));
        layers.push(mat);
        ly.trackMatte = { sourceId: mk2, mode: 'alpha' };
        ly.propertyKeyframes = ly.propertyKeyframes || {};
      };
      const riseOf = (delay) => (t) => (1 - clamp01((t - delay) / LINE_IN_DUR)) * 6 * s;
      // a straight ramp over [a, b]: its kinks and its exact key pair
      const ramp = (a, b) => ({ kinks: [a, b], drivers: [{ a, b, fn: (u) => clamp01(u), key: ['Linear'] }] });
      const title = lineLayer(`title[${i}]`, 'Title', it.titleText, F.title, str(p.titleColor, '#11131A'), tY0, titleBox, textStart);
      wipe(title, 'title', it.titleText, F.title, tY0, textStart);
      cardLayer(title, reveal(textStart) ? (t) => reveal(textStart)(t) : null, ramp(textStart, textStart + tDur));
      if (mode === 'line') fitTo(title, 'translateY', riseOf(textStart), 0.01, -Infinity, ramp(textStart, textStart + LINE_IN_DUR));
      if (it.time) {
        const tl = { key: `time[${i}]`, name: 'Time', type: 'text', textContent: it.time, textColor: str(p.timeColor, '#8A8F99'), textFontFamily: family, textFontWeight: 500, textFontSizeUnit: 'px', textFontSize: r4(timeSize),
          textAlign: 'center', textNoWrap: true, textLineHeight: 1,
          panX: r6(pctX(w / 2 - padX - it.timeW / 2)), panY: r6(pctY(top + baseOf(tY0 - titleSize * 0.04, timeBox) - (timeBox.ascent - timeBox.descent) / 2)) };
        cardLayer(tl, mode === 'none' ? null : (t) => clamp01(clamp01((t - textStart) / Math.max(0.001, tDur)) * 1.4), ramp(textStart, textStart + tDur / 1.4));
      }
      it.lines.forEach((ln, k) => {
        const base = tY0 + (k + 1) * msgSize * 1.3;
        const delay = textStart + 0.06 + k * 0.05;
        const ly = lineLayer(`line[${i}][${k}]`, it.lines.length > 1 ? `Message line ${k + 1}` : 'Message', ln, F.msg, str(p.msgColor, '#2C3038'), base, msgBox, delay);
        if (mode === 'line') {
          const words = splitWords(it.msg);
          // the line's width from the message's offsets (MotionFast measures the drawn line)
          let startIdx = 0;
          for (let q = 0; q < k; q += 1) startIdx += splitWords(it.lines[q]).length;
          const st0 = words.slice(0, startIdx).reduce((acc, w2) => acc + Array.from(w2).length + 1, 0);
          const lw = prefixW(`ms[${i}]`, '', st0 + Array.from(ln.replace(/…$/, '')).length, F.msg) - prefixW(`ms[${i}]`, '', st0, F.msg) + (/…$/.test(ln) ? ellM : 0);
          const mk2 = `wipe[${i}].line${k}`;
          const mat = { key: mk2, type: 'shape', name: 'Line wipe', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(lw + 4 * s), shapeHeightPx: r4(400 * s), shapeFillColor: '#ffffff',
            panX: r6(pctX(-w / 2 + textX - 2 * s + (lw + 4 * s) / 2)), panY: r6(pctY(top + base)) };
          Object.assign(mat, span(sp.a, sp.b), child(nk));
          const wOf = (t) => Math.max(0.05, lw * clamp01((t - delay) / LINE_IN_DUR) + 4 * s);
          fitTo(mat, 'shapeWidthPx', wOf, 0.02, -Infinity, ramp(delay, delay + LINE_IN_DUR));
          fitTo(mat, 'translateX', (t) => (wOf(t) - (lw + 4 * s)) / 2, 0.01, -Infinity, ramp(delay, delay + LINE_IN_DUR));
          layers.push(mat);
          ly.trackMatte = { sourceId: mk2, mode: 'alpha' };
        }
        cardLayer(ly, reveal(delay), ramp(delay, delay + tDur));
        if (mode === 'line') fitTo(ly, 'translateY', riseOf(delay), 0.01, -Infinity, ramp(delay, delay + LINE_IN_DUR));
      });
      // ── the contact's initials, the unread badge ──
      if (it.avatar) {
        const ib = boxOf(`in[${i}]`, F.ini);
        cardLayer({ key: `ini[${i}]`, name: 'Initials', type: 'text', textContent: initialsOf(it.title), textColor: 'rgba(255,255,255,0.95)', textFontFamily: family, textFontWeight: 600,
          textFontSizeUnit: 'px', textFontSize: r4(F.ini.size), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
          panX: r6(pctX(-w / 2 + ix + size / 2)), panY: r6(pctY(top + iy + size / 2 + size * 0.02 + ib.middle - (ib.ascent - ib.descent) / 2)) });
      } else if (p.badge && it.badge > 0) {
        const bs = size * 0.40;
        const bx = ix + size - bs * 0.52, by = iy - bs * 0.30;
        const label = String(it.badge);
        const wNeeded = Math.max(bs, width(`bd[${i}]`, label, F.badge) + bs * 0.55);
        cardLayer({ key: `pill[${i}]`, type: 'shape', name: 'Unread', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(wNeeded), shapeHeightPx: r4(bs), borderRadius: r4(bs / 2),
          shapeFillColor: '#FF3B30', shadows: [{ x: 0, y: 0, blur: r4(bs * 0.3), spread: 0, color: 'rgba(0,0,0,0.2)', inset: false }],
          panX: r6(pctX(-w / 2 + bx + bs / 2)), panY: r6(pctY(top + by + bs / 2)) });
        const bb = boxOf(`bd[${i}]`, F.badge);
        cardLayer({ key: `count[${i}]`, name: 'Unread count', type: 'text', textContent: label, textColor: '#ffffff', textFontFamily: family, textFontWeight: 700,
          textFontSizeUnit: 'px', textFontSize: r4(F.badge.size), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
          panX: r6(pctX(-w / 2 + bx + bs / 2)), panY: r6(pctY(top + by + bs / 2 + bs * 0.02 + bb.middle - (bb.ascent - bb.descent) / 2)) });
      }
    });
    if (estimated) warnings.push('No text metrics from the host: the notices are laid out from an estimate (0.55 em a letter); lines may break elsewhere.');
    if (dropped) warnings.push(`Too many notices: ${dropped} of them are left out (400 layers at most).`);
    return { duration: D, layers, warnings };
  },
};
