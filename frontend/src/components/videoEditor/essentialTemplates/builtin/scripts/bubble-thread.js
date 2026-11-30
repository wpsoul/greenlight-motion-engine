// Bubble Thread (MotionFast `bubble-thread`): an iMessage-style conversation that builds itself. Incoming messages
// arrive as a typing pill (three pulsing dots) that grows into the finished bubble; the column is anchored at the
// bottom, so every new bubble pushes the thread up; tapbacks pop onto bubbles; a receipt sits under the last outgoing
// message; bubbles fade out at the top edge.
//
// Built from ordinary layers. Every message is a TEXT layer (one per message, broken into lines where MotionFast's
// wrap breaks them), dividers and the receipt too. The scroll is a CHAIN of nulls: the thread's place is the sum of
// every later item's animated height (bubble + gap + tapback room), so item j's null moves by its own item's height
// (Position Y, exact keys on MotionFast's curves) and the gap and tapback room that open with it (Y %, the same curve
// clamped at 1 as MotionFast clamps them), and every earlier item hangs off it. Per bubble:
//   Bubble i       a null at the bubble's tail corner (where it grows from): the pop (Scale), the slide entries
//   Plate / Tail   the rounded plate (its size keyed while the typing pill grows into the bubble) and the tail
//                  (a small picture), MotionFast's soft shadow on both
//   Message        the text layer (cut to the growing plate by a matte copy of it while it expands)
//   Dot 1–3        the typing dots, their pulse a ƒx of time
//   Tapback        a picture popping onto the top corner
// Opacity (the entry fade, the text fade, the top-edge fade, which follows where the scroll puts the bubble) is fitted
// keys per layer; a layer ends once it has left through the top fade.
//
// Text widths: bubbles fit their messages, so the script asks the host to measure (measure(): each message at the
// message font, with the characters' offsets, so the lines break where MotionFast's canvas breaks them; the dividers
// and the receipt) and build() reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a
// warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/bubbleThread.js, read off iMessage.json).
const REF_H = 1080;
const POP_SPLIT = 0.58, TYPE_POP = 0.30, TYPE_FADEIN = 0.20, TYPE_OUT_AT = 1.20, TYPE_OUT = 0.20, EXPAND_AT = 1.30, EXPAND_DUR = 0.50;
const DOT_CYCLE = 0.80, DOT_STAGGER = 0.10;
const POP_A = [0.332, 0.823, 0.664, 1], POP_B = [0.334, 0.001, 0.666, 0.999];
const C_OUT = '#0078FF', C_IN = '#E9E9EB', C_DOT = '#909093', C_META = '#8F8F94';
const D0 = {
  script: ['< Hey! Did you get my message?', '> Just saw it now', '> Sending the files over ::like', '< Perfect — thank you! ::love', '< Are we still on for 5?', '> Yep, see you then'].join('\n'),
  threadWidth: 76, bubbleMax: 72, align: 'center', anchor: 'bottom',
  marginBottom: 9, gapY: 2.2, padX: 30, padY: 20, radius: 26, tail: true, tailSize: 19,
  fontFamily: '-apple-system, "SF Pro Text", "Segoe UI", system-ui, sans-serif',
  fontWeight: 400, fontSize: 38, lineHeight: 1.3,
  outColor: C_OUT, outColor2: '#38A1FF', outGradient: false, outText: '#FFFFFF',
  inColor: C_IN, inText: '#000000', dotColor: C_DOT, metaColor: C_META,
  startDelay: 0.3, messageGap: 2.1, readTime: 0.5, typing: true, typingOutgoing: false,
  entry: 'pop', popDur: 0.6, entryEase: 'aeSmooth', overshoot: 10, shiftEase: 'aeSmooth',
  textFade: 0.22, reactions: true, reactionDelay: 0.55,
  divider: true, dividerSize: 24, receipt: 'Delivered', receiptSize: 22,
  topFade: 12, shadow: 14, holdEnd: 1.2,
};
const EASES = [['smooth', 'Smooth'], ['power2', 'Power 2'], ['power3', 'Power 3'], ['power4', 'Power 4'], ['back', 'Back'], ['bounce', 'Bounce'], ['expo', 'Expo'], ['natural', 'Natural'], ['slowDown', 'Slow Down'], ['elastic', 'Elastic'], ['overshoot', 'Overshoot'], ['impulse', 'Impulse'], ['swing', 'Swing'], ['aeIn', 'AE In'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out']].map(([value, label]) => ({ value, label }));
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const color = (key, label, extra = {}) => ({ key, type: 'color', label, default: D0[key], ...extra });
const sw = (key, label, extra = {}) => ({ key, type: 'switch', label, default: D0[key], ...extra });
const fields = [
  { type: 'group', key: 'gScript', label: 'Script' },
  { key: 'script', type: 'textarea', label: 'Messages', default: D0.script, rows: 7, placeholder: '< incoming\n> outgoing ::like\n-- Today' },
  sw('reactions', 'Tapbacks'),
  sw('divider', 'Dividers'),
  { key: 'receipt', type: 'text', label: 'Receipt', default: D0.receipt },
  { type: 'group', key: 'gLayout', label: 'Layout' },
  range('threadWidth', 'Thread width %', 30, 100, 1),
  range('bubbleMax', 'Bubble max %', 30, 100, 1),
  { key: 'align', type: 'select', label: 'Align', default: D0.align, options: opt([['center', 'Centre'], ['left', 'Left'], ['right', 'Right']]) },
  { key: 'anchor', type: 'select', label: 'Anchor', default: D0.anchor, options: opt([['bottom', 'Bottom (scrolls)'], ['center', 'Centre'], ['top', 'Top (fixed, as the Lottie)']]) },
  range('marginBottom', 'Margin %', 0, 40, 0.5),
  range('gapY', 'Gap %', 0.4, 8, 0.1),
  range('padX', 'Pad X', 8, 70, 1),
  range('padY', 'Pad Y', 6, 60, 1),
  range('radius', 'Radius', 0, 60, 1),
  sw('tail', 'Tail'),
  range('tailSize', 'Tail size', 4, 34, 1, { showIf: { key: 'tail', truthy: true } }),
  { type: 'group', key: 'gType', label: 'Type' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  { key: 'fontWeight', type: 'select', label: 'Weight', default: D0.fontWeight, options: opt([[300, '300 Light'], [400, '400 Regular'], [500, '500 Medium'], [600, '600 Semibold']]) },
  range('fontSize', 'Size', 18, 80, 1),
  range('lineHeight', 'Line height', 1, 2, 0.05),
  range('dividerSize', 'Divider size', 12, 48, 1, { showIf: { key: 'divider', truthy: true } }),
  range('receiptSize', 'Receipt size', 12, 48, 1),
  { type: 'group', key: 'gColour', label: 'Colour' },
  color('outColor', 'Outgoing'),
  sw('outGradient', 'Out gradient'),
  color('outColor2', 'Out top', { showIf: { key: 'outGradient', truthy: true } }),
  color('outText', 'Out text'),
  color('inColor', 'Incoming'),
  color('inText', 'In text'),
  color('dotColor', 'Dots'),
  color('metaColor', 'Meta'),
  range('shadow', 'Shadow', 0, 60, 1),
  range('topFade', 'Top fade %', 0, 40, 1),
  { type: 'group', key: 'gTiming', label: 'Timing' },
  range('startDelay', 'Start delay', 0, 3, 0.05),
  range('messageGap', 'Message gap', 0.4, 6, 0.05),
  range('readTime', 'Read time', 0, 2, 0.05),
  range('holdEnd', 'Hold at end', 0, 5, 0.1),
  { type: 'group', key: 'gMotion', label: 'Motion' },
  sw('typing', 'Typing phase'),
  sw('typingOutgoing', '…on outgoing', { showIf: { key: 'typing', truthy: true } }),
  { key: 'entry', type: 'select', label: 'Entry', default: D0.entry, options: opt([['pop', 'Pop (Lottie)'], ['rise', 'Rise'], ['slide', 'Slide in'], ['fade', 'Fade'], ['grow', 'Grow (no overshoot)'], ['drop', 'Drop']]) },
  range('popDur', 'Entry dur', 0.15, 1.6, 0.02),
  { key: 'entryEase', type: 'select', label: 'Entry ease', default: D0.entryEase, options: EASES, showIf: { key: 'entry', in: ['rise', 'slide', 'fade', 'grow', 'drop'] } },
  range('overshoot', 'Overshoot %', 0, 40, 1, { showIf: { key: 'entry', equals: 'pop' } }),
  { key: 'shiftEase', type: 'select', label: 'Expand ease', default: D0.shiftEase, options: EASES },
  range('textFade', 'Text fade', 0, 1, 0.02),
  range('reactionDelay', 'Tapback delay', 0, 2, 0.05, { showIf: { key: 'reactions', truthy: true } }),
];

// ── helpers (a built-in imports nothing) ─────────────────────────────────────────────────────────────────────────────
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v, d) => (typeof v === 'string' && v.length ? v : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fx = (code) => ({ type: 'custom', params: { code } });
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
// a key at t seconds on a layer `D` seconds long; a track from [t, value, easing?, bezier?] (a later key at the same
// place replaces an earlier one)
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
// cubic-bezier timing curves (MotionFast's bezierEase: x solved for t), for the script's own sums
const bezierFn = (b) => (u) => {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const cx = (q) => 3 * (1 - q) * (1 - q) * q * b[0] + 3 * (1 - q) * q * q * b[2] + q * q * q;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i += 1) { const m = (lo + hi) / 2; if (cx(m) < u) lo = m; else hi = m; }
  const q = (lo + hi) / 2;
  return 3 * (1 - q) * (1 - q) * q * b[1] + 3 * (1 - q) * q * q * b[3] + q * q * q;
};
const popA = bezierFn(POP_A), popB = bezierFn(POP_B);
const backOut = (t) => { t = clamp01(t); return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); };
const bounceOut = (t) => { t = clamp01(t); const n1 = 7.5625, d1 = 2.75; if (t < 1 / d1) return n1 * t * t; if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; } if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; } t -= 2.625 / d1; return n1 * t * t + 0.984375; };
// MotionFast's ease names: the app's key easing (exact, or the nearest the app names) and a function for the sums
const EASE = {
  smooth: { key: ['Custom', [0.5, 0, 0, 1]], fn: bezierFn([0.5, 0, 0, 1]) },
  power2: { key: ['Ease Out'], fn: (t) => 1 - Math.pow(1 - clamp01(t), 3) },
  power3: { key: ['Cubic Out'], fn: (t) => 1 - Math.pow(1 - clamp01(t), 4) },
  power4: { key: ['Power'], fn: (t) => 1 - Math.pow(1 - clamp01(t), 5) },
  back: { key: ['Back Out'], fn: backOut },
  bounce: { key: ['Bounce Out'], fn: bounceOut },
  // (the app's Expo Out is GSAP's, up to 0.8 % off MotionFast's 1 − 2^(−10t); its Elastic is not MotionFast's sampled
  // one: these two are fitted from MotionFast's own curve)
  expo: { fit: true, fn: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t))) },
  natural: { key: ['Natural'], fn: bezierFn([0.8, 0, 0.2, 1]) },
  slowDown: { key: ['Slow Down'], fn: bezierFn([0, 0, 0, 1]) },
  elastic: { fit: true, fn: (t) => { const v = ELASTIC; t = clamp01(t); const x = t * 100, lo = Math.floor(x), hi = Math.min(100, lo + 1); return v[lo] + (v[hi] - v[lo]) * (x - lo); } },
  overshoot: { key: ['Overshoot'], fn: (t) => backOut(t) },
  impulse: { key: ['Impulse'], fn: (t) => clamp01(t) },
  swing: { key: ['Swing'], fn: (t) => clamp01(t) },
  aeIn: { key: ['AE In (arrive)'], fn: bezierFn([0.3141666673, 0, 0.0875000209, 1]) },
  aeSmooth: { key: ['AE Smooth'], fn: bezierFn([0.882083327, 0, 0.2445833683, 1]) },
  aeOut: { key: ['AE Out (leave)'], fn: bezierFn([0.8699999754, 0, 0.6433336333, 1]) },
};
const easeOf = (name) => EASE[name] || EASE.smooth;
// MotionFast's sampled Elastic (mtl.js LEGACY_SAMPLED_EASES.elastic), 101 points
const ELASTIC = '0,.0221,.0739,.1485,.2394,.3402,.4458,.5517,.6541,.7502,.8375,.9149,.9813,1.0364,1.0803,1.1136,1.1369,1.1513,1.1579,1.1578,1.1522,1.1424,1.1294,1.1142,1.0978,1.081,1.0643,1.0485,1.0338,1.0205,1.009,.9992,.9912,.9849,.9803,.9772,.9754,.9748,.9752,.9764,.9782,.9804,.9829,.9856,.9882,.9908,.9933,.9955,.9975,.9992,1.0007,1.0018,1.0027,1.0034,1.0038,1.004,1.004,1.0039,1.0036,1.0033,1.0029,1.0025,1.0021,1.0017,1.0013,1.0009,1.0006,1.0003,1,.9998,.9996,.9995,.9994,.9994,.9994,.9994,.9994,.9994,.9995,.9996,.9996,.9997,.9998,.9998,.9999,.9999,1,1,1,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1.0001,1'.split(',').map(Number);
// the part of a bezier timing curve between progress ya and yb (de Casteljau): the times it passes them, its bezier
function subCurve(bez, ya, yb) {
  const P = [[0, 0], [bez[0], bez[1]], [bez[2], bez[3]], [1, 1]];
  const at = (Q, u) => [0, 1].map((i) => { const m = 1 - u; return m * m * m * Q[0][i] + 3 * m * m * u * Q[1][i] + 3 * m * u * u * Q[2][i] + u * u * u * Q[3][i]; });
  const uAt = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (at(P, m)[1] < y) lo = m; else hi = m; } return (lo + hi) / 2; };
  const lp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const split = (Q, u) => { const a = lp(Q[0], Q[1], u), b = lp(Q[1], Q[2], u), c = lp(Q[2], Q[3], u), d = lp(a, b, u), e = lp(b, c, u), f = lp(d, e, u); return [[Q[0], a, d, f], [f, e, c, Q[3]]]; };
  const ua = ya <= 0 ? 0 : uAt(ya), ub = yb >= 1 ? 1 : uAt(yb);
  const Q = split(split(P, ua)[1], ua >= 1 ? 0 : (ub - ua) / (1 - ua))[0];
  const dx = Math.max(1e-9, Q[3][0] - Q[0][0]), dy = Math.max(1e-9, Q[3][1] - Q[0][1]);
  const nn = (p) => [Math.max(0, Math.min(1, (p[0] - Q[0][0]) / dx)), (p[1] - Q[0][1]) / dy];
  return { xa: Q[0][0], xb: Q[3][0], bezier: [...nn(Q[1]), ...nn(Q[2])] };
}
// Any smooth function of time as keys: Custom cubic pieces (x handles at ⅓ / ⅔, y from the slopes), split until
// within `tol` (the KPT trackOf idea), cut at the given kinks first.
function fitKeys(f, t0, t1, kinks, tol) {
  const cuts = [...new Set([t0, ...kinks.filter((k) => k > t0 + 1e-6 && k < t1 - 1e-6), t1].map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  const out = [];
  const piece = (a, b, depth) => {
    const va = f(a), vb = f(b), d = b - a, e = Math.min(1e-4, d / 50);
    const da = (f(a + e) - va) / e, db = (vb - f(b - e)) / e;
    const h = (u) => { const m = 1 - u; return m * m * m * va + 3 * m * m * u * (va + (da * d) / 3) + 3 * m * u * u * (vb - (db * d) / 3) + u * u * u * vb; };
    let ok = true;
    for (let i = 1; i < 8 && ok; i += 1) if (Math.abs(h(i / 8) - f(a + (d * i) / 8)) > tol) ok = false;
    const canSplit = depth < 9 && d > 1 / 240;
    if (!ok && canSplit) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
    const y1 = Math.abs(vb - va) < 1e-7 ? 0 : (da * d) / 3 / (vb - va), y2 = Math.abs(vb - va) < 1e-7 ? 0 : 1 - (db * d) / 3 / (vb - va);
    // (a turn inside the piece: its handles leave the curve's range; split it rather than key a straight line)
    if (Math.abs(vb - va) < 1e-7 || Math.abs(y1) > 3 || Math.abs(y2) > 3) {
      if (canSplit && (Math.abs(f((a + b) / 2) - va) > tol || Math.abs(vb - va) >= 1e-7)) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
      out.push([a, va, 'Linear']); return;
    }
    out.push([a, va, 'Custom', [1 / 3, y1, 2 / 3, y2]]);
  };
  for (let i = 0; i + 1 < cuts.length; i += 1) piece(cuts[i], cuts[i + 1], 0);
  out.push([t1, f(t1), 'Linear']);
  // a run of held values is one key pair
  return out.filter((k, i) => !(i > 0 && i < out.length - 1 && k[2] === 'Linear' && out[i - 1][2] === 'Linear'
    && Math.abs(k[1] - out[i - 1][1]) < 1e-7 && Math.abs(k[1] - out[i + 1][1]) < 1e-7));
}

// ── MotionFast's script and schedule ─────────────────────────────────────────────────────────────────────────────
function parseScript(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    let line = raw.trim();
    if (!line) continue;
    if (line.startsWith('--')) { out.push({ divider: true, text: line.slice(2).trim() }); continue; }
    let force = null;
    if (line[0] === '~') { force = true; line = line.slice(1).trim(); } else if (line[0] === '!') { force = false; line = line.slice(1).trim(); }
    let side = 'in';
    if (line[0] === '>') { side = 'out'; line = line.slice(1); } else if (line[0] === '<') { side = 'in'; line = line.slice(1); }
    line = line.trim();
    let react = null;
    const m = line.match(/\s*::(love|like|dislike|!!|\?)\s*$/);
    if (m) { react = m[1]; line = line.slice(0, m.index).trim(); }
    if (!line) continue;
    out.push({ divider: false, side, text: line, react, force });
  }
  return out;
}
function schedule(p) {
  const items = parseScript(p.script);
  const gap = num(p.messageGap, 2.1), read = num(p.readTime, 0.5), popDur = num(p.popDur, 0.6);
  let cur = num(p.startDelay, 0.3), last = 0;
  for (const it of items) {
    it.t0 = cur;
    if (it.divider) { it.settle = cur + 0.4; cur += 0.55; last = Math.max(last, it.settle); continue; }
    it.typing = !!(it.force != null ? it.force : (p.typing && (it.side === 'in' || p.typingOutgoing)));
    it.settle = cur + (it.typing ? EXPAND_AT + EXPAND_DUR : popDur);
    it.reactAt = it.settle + num(p.reactionDelay, 0.55);
    last = Math.max(last, it.react && p.reactions ? it.reactAt + 0.45 : it.settle);
    const words = it.text.split(/\s+/).length;
    cur = it.t0 + Math.max(gap, it.settle - it.t0 + 0.25) + read * Math.min(2.4, words / 6);
  }
  return { items, end: last };
}
// (the divider's text is shown only when dividers are on: MotionFast draws a '--' line either way)
const normal = (s) => String(s).split(/\s+/).filter(Boolean).join(' ');
function inputs(settings, frame) {
  const p = { ...D0, ...settings };
  p.receipt = String(p.receipt || '').replace(/[\r\n]+/g, ' ').trim();
  const s = frame.H / REF_H;
  const sched = schedule(p);
  return { p, s, sched, family: String(p.fontFamily || D0.fontFamily), fs: num(p.fontSize, 38) * s };
}

export default {
  id: 'bubble-thread',
  name: 'Bubble Thread',
  category: 'Messaging',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    if (typeof settings.receipt === 'string' && !settings.receipt.trim()) settings.receipt = ' ';
    return { settings, media: [] };
  },
  // each message (its offsets give where MotionFast's lines break), each divider, the receipt
  measure({ settings, frame }) {
    const I = inputs(settings, frame);
    const { p, s, family, fs } = I;
    const out = [];
    let chars = 0;
    I.sched.items.forEach((it, i) => {
      const text = normal(it.text);
      const len = Array.from(text).length;
      if (!text || len > 256 || out.length >= 126 || chars + len > 4000) return;
      chars += len;
      out.push(it.divider ? { key: `d[${i}]`, text, font: family, size: num(p.dividerSize, 24) * s, weight: 500 }
        : { key: `m[${i}]`, text, font: family, size: fs, weight: num(p.fontWeight, 400) });
    });
    if (p.receipt) out.push({ key: 'receipt', text: p.receipt, font: family, size: num(p.receiptSize, 22) * s, weight: 500 });
    return out;
  },
  build({ settings, frame, metrics }) {
    const I = inputs(settings, frame);
    const { p, s, family, fs } = I;
    const { W, H } = frame;
    const items = I.sched.items;
    const warnings = [];
    const M = metrics || {};
    let estimated = 0;
    const D = r4(Math.max(1, I.sched.end + num(p.holdEnd, 1.2)));

    // ── MotionFast's layout (threadLayout): lines, bubble sizes ──
    const lh = fs * num(p.lineHeight, 1.3);
    const padX = num(p.padX, 30) * s, padY = num(p.padY, 20) * s;
    const threadW = W * clamp01(num(p.threadWidth, 76) / 100);
    const maxBubble = threadW * clamp01(num(p.bubbleMax, 72) / 100);
    const textMaxW = maxBubble - padX * 2;
    const fontBox = { ascent: fs * 0.93, descent: fs * 0.24, middle: fs * 0.3 };
    items.forEach((it, i) => {
      if (it.divider) { it.h = num(p.dividerSize, 24) * s * 2.1; it.w = threadW; it.m = M[`d[${i}]`]; return; }
      const words = it.text.split(/\s+/).filter(Boolean);
      const m = M[`m[${i}]`];
      // a run's width: from the measured offsets of the whole message (words joined by one space), else an estimate
      const starts = [];
      let c = 0;
      for (const w of words) { starts.push(c); c += Array.from(w).length + 1; }
      const widthOf = (a, b) => {
        if (m && Array.isArray(m.offsets)) return m.offsets[starts[b] + Array.from(words[b]).length] - m.offsets[starts[a]];
        return (starts[b] + Array.from(words[b]).length - starts[a]) * 0.55 * fs;
      };
      if (!(m && Array.isArray(m.offsets))) estimated += 1; else Object.assign(fontBox, { ascent: num(m.ascent, fontBox.ascent), descent: num(m.descent, fontBox.descent), middle: num(m.middle, fontBox.middle) });
      // wrapText: a word joins the line unless the trial line is wider than the text width
      const lines = [];
      let a = -1;
      words.forEach((w, k) => {
        if (a < 0) { a = k; return; }
        if (widthOf(a, k) > textMaxW) { lines.push([a, k - 1]); a = k; }
      });
      if (a >= 0) lines.push([a, words.length - 1]);
      it.lines = lines.length ? lines.map(([x, y]) => words.slice(x, y + 1).join(' ')) : [''];
      it.textW = lines.length ? Math.max(...lines.map(([x, y]) => widthOf(x, y))) : 0;
      it.w = Math.min(maxBubble, it.textW + padX * 2);
      it.h = it.lines.length * lh + padY * 2;
    });
    const typeH = fs * 1.5 + padY * 0.5, typeW = typeH * 1.88;
    const gapY = H * (num(p.gapY, 2.2) / 100);
    const radius = num(p.radius, 26) * s;
    const tailS = p.tail ? num(p.tailSize, 15) * s : 0;
    const reactR = fs * 0.46;
    const over = num(p.overshoot, 10) / 100, peak = 1 + over;
    const entry = str(p.entry, 'pop');
    const ez = easeOf(p.entryEase), shift = easeOf(p.shiftEase);
    const popDur = num(p.popDur, 0.6);
    const anchor = str(p.anchor, 'bottom');
    const fixed = anchor === 'top';
    const receipt = p.receipt;
    let lastOut = -1;
    for (let i = items.length - 1; i >= 0; i -= 1) if (!items[i].divider && items[i].side === 'out') { lastOut = i; break; }
    const receiptH = receipt && lastOut >= 0 ? num(p.receiptSize, 22) * s * 1.9 : 0;
    const alignX = str(p.align, 'center');
    const threadX = alignX === 'left' ? 0 : alignX === 'right' ? W - threadW : (W - threadW) / 2;
    const mb = H * (num(p.marginBottom, 9) / 100);
    const fadePx = H * (num(p.topFade, 12) / 100);
    const popScale = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k < POP_SPLIT ? peak * popA(k / POP_SPLIT) : peak + (1 - peak) * popB((k - POP_SPLIT) / (1 - POP_SPLIT)));

    // ── MotionFast's state of an item at a time (itemState), and the thread's layout then (draw's first pass) ──
    const state = (it, time) => {
      const st = { vis: false, sx: 0, grow: 0, scaled: false, alpha: 0, w: it.w, h: it.h, dots: 0, textA: 0, slide: null };
      const dt = time - it.t0;
      if (dt < 0) return st;
      st.vis = true;
      if (it.divider) { const k = clamp01(dt / 0.4); st.alpha = ez.fn(k); st.sx = 1; st.textA = st.alpha; st.grow = ez.fn(k); return st; }
      if (it.typing) {
        const k = clamp01(dt / TYPE_POP);
        st.sx = entry === 'pop' ? popScale(k) : ez.fn(k);
        st.alpha = clamp01(dt / TYPE_FADEIN);
        const ee = shift.fn(clamp01((dt - EXPAND_AT) / EXPAND_DUR));
        st.w = lerp(typeW, it.w, ee); st.h = lerp(typeH, it.h, ee);
        st.dots = clamp01(dt / TYPE_FADEIN) * (1 - clamp01((dt - TYPE_OUT_AT) / TYPE_OUT));
        st.textA = clamp01((dt - EXPAND_AT) / Math.max(0.001, num(p.textFade, 0.22) + 0.001));
        st.scaled = true; st.grow = st.sx;
      } else {
        const k = clamp01(dt / popDur);
        if (entry === 'pop') { st.sx = popScale(k); st.alpha = clamp01(dt / 0.2); } else if (entry === 'grow') { st.sx = ez.fn(k); st.alpha = clamp01(dt / 0.2); } else if (entry === 'fade') { st.sx = 1; st.alpha = ez.fn(k); } else { st.sx = 1; st.alpha = clamp01(dt / Math.max(0.001, popDur * 0.5)); st.slide = ez.fn(k); }
        st.textA = clamp01((dt - popDur * 0.25) / Math.max(0.001, num(p.textFade, 0.22) + 0.001));
        st.scaled = entry === 'pop' || entry === 'grow';
        st.grow = st.scaled ? st.sx : ez.fn(k);
      }
      return st;
    };
    // → per item the slot's bottom (y + h) and the top-edge fade at that time
    const layoutAt = (time) => {
      const sts = items.map((it) => state(it, time));
      const heights = items.map((it, i) => { const st = sts[i]; if (!st.vis) return 0; if (it.divider) return it.h * (fixed ? 1 : st.alpha); return st.h * (fixed ? 1 : Math.max(0, st.grow)); });
      const openF = (i) => (fixed ? 1 : clamp01(sts[i].grow));
      const pads = items.map((it, i) => (sts[i].vis && !it.divider && it.react && p.reactions ? reactR * 0.95 * openF(i) : 0));
      const gaps = items.map((it, i) => (sts[i].vis ? gapY * openF(i) : 0));
      let stackH = 0;
      for (let i = 0; i < items.length; i += 1) if (heights[i] > 0.0001) stackH += pads[i] + heights[i] + gaps[i];
      if (stackH > 0) stackH -= gaps[items.length - 1] || 0;
      const rOn = receipt && lastOut >= 0 && sts[lastOut].vis ? clamp01((time - items[lastOut].settle - 0.15) / 0.3) : 0;
      const totalH = stackH + receiptH * rOn;
      let y = anchor === 'bottom' ? H - mb - totalH : anchor === 'center' ? (H - totalH) / 2 : mb;
      const out = items.map(() => ({ bottom: 0, topA: 0 }));
      for (let i = 0; i < items.length; i += 1) {
        if (!sts[i].vis || heights[i] <= 0.0001) continue;
        y += pads[i];
        out[i] = { bottom: y + heights[i], topA: fadePx > 0 ? clamp01((y + heights[i]) / fadePx) : 1 };
        y += heights[i] + gaps[i] + (i === lastOut ? receiptH * rOn : 0);
      }
      return out;
    };
    // where each item leaves through the top fade for good (MotionFast skips it at topA ≤ 0.002), and its fade's kinks
    const STEP = 1 / 60;
    const topSamples = [];
    for (let t = 0; t <= D + 1e-9; t += STEP) topSamples.push({ t, L: layoutAt(t) });
    const fadeOf = items.map((it, i) => {
      const kinks = [];
      let prevA = null, fades = false, end = it.t0;
      for (const { t, L } of topSamples) {
        if (t < it.t0) continue;
        const a = L[i].topA;
        if (a < 1) fades = true;
        if (a > 0.002) end = Math.min(D, t + STEP);
        if (prevA !== null && ((prevA >= 1) !== (a >= 1) || (prevA <= 0.002) !== (a <= 0.002))) kinks.push(t);
        prevA = a;
      }
      return { end: Math.max(end, it.t0 + 0.1), kinks, fades };
    });
    const topA = (i, t) => (fadePx > 0 ? layoutAt(t)[i].topA : 1);
    // where the scroll's pieces start and end (every item's moves): the top fade is smooth between them
    const moveKinks = [];
    for (const it of items) {
      const t0 = it.t0;
      if (it.divider) { moveKinks.push(t0, t0 + 0.4); continue; }
      const d = it.typing ? TYPE_POP : popDur;
      moveKinks.push(t0, t0 + d * POP_SPLIT, t0 + d);
      if (it.typing) moveKinks.push(t0 + EXPAND_AT, t0 + EXPAND_AT + EXPAND_DUR);
    }
    if (lastOut >= 0) moveKinks.push(items[lastOut].settle + 0.15, items[lastOut].settle + 0.45);

    // ── layers ──
    const layers = [];
    const pct = (v) => (v / H) * 100;
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const span = (t0, t1) => {
      const a0 = Math.max(0, Math.min(D - 0.1, Math.floor(t0 * 1e4) / 1e4));
      const a1 = Math.min(D, Math.max(a0 + 0.1, Math.ceil(t1 * 1e4) / 1e4));
      return a1 >= D - 1e-9 ? { freeStart: a0 } : { freeStart: a0, trimEnd: r4(a1 - a0) };
    };
    const lenOf = (ly) => (ly.trimEnd !== undefined ? ly.trimEnd : D - (ly.freeStart || 0));
    // an item's grow as keys of `K × grow` (MotionFast's pop: two Custom pieces; or the entry ease) from t0 over d
    const growKeys = (t0, d, K, base = 0, kind = 'pop') => (kind === 'pop'
      ? [[0, base], [t0, base, 'Custom', POP_A], [t0 + d * POP_SPLIT, base + K * peak, 'Custom', POP_B], [t0 + d, base + K]]
      : [[0, base], ...easeSeg(p.entryEase, t0, d, base, base + K)]);
    // the same, clamped at 1 (MotionFast's openF: the gap and the tapback room never overshoot)
    const growClampedKeys = (t0, d, K, kind = 'pop') => {
      if (kind !== 'pop') {
        // an ease that overshoots: its clamped copy fitted, cut where it crosses 1
        const fnE = ez.fn;
        const cross = [];
        for (let k = 1; k <= 400; k += 1) if ((fnE((k - 1) / 400) >= 1) !== (fnE(k / 400) >= 1)) cross.push(t0 + (d * k) / 400);
        if (!cross.length) return growKeys(t0, d, K, 0, kind);
        return [[0, 0], ...fitKeys((x) => K * clamp01(fnE((x - t0) / d)), t0, t0 + d, cross, Math.max(1e-6, K * 1e-4))];
      }
      if (over <= 0) return [[0, 0], [t0, 0, 'Custom', POP_A], [t0 + d * POP_SPLIT, K]];
      const c = subCurve(POP_A, 0, 1 / peak);
      return [[0, 0], [t0, 0, 'Custom', c.bezier], [t0 + d * POP_SPLIT * c.xb, K]];
    };
    const ezKey = (name) => { const e = easeOf(name).key; return e[0] === 'Custom' ? ['Custom', e[1]] : [e[0]]; };
    // v0 → v1 over [t, t + d] on MotionFast's ease `name`: one key pair on the app's curve, or fitted pieces
    const easeSeg = (name, t, d, v0, v1) => {
      const e = easeOf(name);
      if (!e.fit) return [[t, v0, ...ezKey(name)], [t + d, v1]];
      return fitKeys((x) => v0 + (v1 - v0) * e.fn((x - t) / d), t, t + d, [], Math.max(1e-6, Math.abs(v1 - v0) * 1e-4));
    };
    // a (non-divider) item's animated height, pads + gap: [heights keys (px), open keys (px)], their sum is its slot + gap
    const itemTracks = (it) => {
      const pad = !it.divider && it.react && p.reactions ? reactR * 0.95 : 0;
      if (fixed) {
        const hk = it.typing ? [[0, 0, 'Hold'], [it.t0, typeH], ...easeSeg(p.shiftEase, it.t0 + EXPAND_AT, EXPAND_DUR, typeH, it.h)] : [[0, 0, 'Hold'], [it.t0, it.h]];
        return { h: hk, open: [[0, 0, 'Hold'], [it.t0, pad + gapY]] };
      }
      if (it.divider) return { h: [[0, 0], ...easeSeg(p.entryEase, it.t0, 0.4, 0, it.h)], open: growClampedKeys(it.t0, 0.4, gapY, 'ease') };
      if (it.typing) {
        const kind = entry === 'pop' ? 'pop' : 'ease';
        const hk = growKeys(it.t0, TYPE_POP, typeH, 0, kind);
        hk.push(...easeSeg(p.shiftEase, it.t0 + EXPAND_AT, EXPAND_DUR, typeH, it.h));
        return { h: hk, open: growClampedKeys(it.t0, TYPE_POP, pad + gapY, kind) };
      }
      const kind = entry === 'pop' ? 'pop' : 'ease';
      return { h: growKeys(it.t0, popDur, it.h, 0, kind), open: growClampedKeys(it.t0, popDur, pad + gapY, kind) };
    };
    const neg = (keys) => keys.map(([t, v, ...r]) => [t, -v, ...r]);
    const half = (keys) => keys.map(([t, v, ...r]) => [t, v / 2, ...r]);
    const toPct = (keys) => keys.map(([t, v, ...r]) => [t, pct(v), ...r]);
    // a track of px values that may pass the ±1200 px a position key holds: keys of v / m and a ƒx `value*m`
    // (tracks are kept in the template's time in `raw` and keyed on each layer's own span at the end)
    const setRaw = (ly, prop, keys) => { ly.raw = ly.raw || {}; ly.raw[prop] = keys; };
    const posTrack = (ly, prop, keys) => {
      const big = Math.max(0, ...keys.map((k) => Math.abs(k[1])));
      if (big <= 1150) { setRaw(ly, prop, keys); return; }
      const m = Math.ceil(big / 1150);
      setRaw(ly, prop, keys.map(([t, v, ...r]) => [t, v / m, ...r]));
      ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx(`value*${m}`) };
    };
    const nullLayer = (k, name, parent, panY, ty, yp) => {
      const ly = { key: k, type: 'null', name, ...(parent ? child(parent) : {}), ...(panY !== null ? { panY: r6(pct(panY)) } : {}) };
      if (ty) posTrack(ly, 'translateY', ty);
      if (yp) setRaw(ly, 'yPercent', toPct(yp));
      return ly;
    };
    const rOnKeys = () => (lastOut >= 0 ? [[0, 0], [items[lastOut].settle + 0.15, 0], [items[lastOut].settle + 0.45, receiptH]] : [[0, 0]]);
    const N = items.length;
    const trk = items.map(itemTracks);
    // the chain: parentOf[i] = the node whose place + item i's own offsets = item i's slot
    const parentOf = [];
    const chain = [];
    if (anchor === 'bottom') {
      // slot bottom i = H − mb + gap(last) − Σ_{j>i} (height + open)_j − open_i − receipt (if i ≤ the last outgoing)
      const lastIt = items[N - 1];
      chain.push(nullLayer('root', 'Thread', null, H - mb - H / 2, null, N ? (itemTracks(lastIt).open.map(([t, v, ...r]) => [t, (v / ((!lastIt.divider && lastIt.react && p.reactions ? reactR * 0.95 : 0) + gapY)) * gapY, ...r])) : null));
      let up = 'root';
      for (let j = N - 1; j >= 0; j -= 1) {
        if (j === lastOut && receiptH) { chain.push(nullLayer('receiptShift', 'Receipt room', up, null, neg(rOnKeys()), null)); up = 'receiptShift'; }
        parentOf[j] = up;
        if (j > 0) { chain.push(nullLayer(`c[${j}]`, `Above ${j + 1}`, up, null, neg(trk[j].h), neg(trk[j].open))); up = `c[${j}]`; }
      }
    } else {
      // slot top i = top + Σ_{j<i} (height + open)_j (+ the receipt after the last outgoing); centre: top = H/2 − ½ total
      let base;
      if (anchor === 'center') {
        const lastIt = items[N - 1];
        const lastOpen = N ? itemTracks(lastIt).open.map(([t, v, ...r]) => [t, (v / ((!lastIt.divider && lastIt.react && p.reactions ? reactR * 0.95 : 0) + gapY)) * gapY, ...r]) : null;
        chain.push(nullLayer('root', 'Thread', null, 0, null, lastOpen ? half(lastOpen) : null));
        let h = 'root';
        for (let j = 0; j < N; j += 1) { chain.push(nullLayer(`h[${j}]`, `Half ${j + 1}`, h, null, half(neg(trk[j].h)), half(neg(trk[j].open)))); h = `h[${j}]`; }
        if (receiptH) { chain.push(nullLayer('hReceipt', 'Half receipt', h, null, half(neg(rOnKeys())), null)); h = 'hReceipt'; }
        base = h;
      } else {
        chain.push(nullLayer('root', 'Thread', null, mb - H / 2, null, null));
        base = 'root';
      }
      let down = base;
      for (let i = 0; i < N; i += 1) {
        parentOf[i] = down;
        if (i < N - 1) {
          chain.push(nullLayer(`c[${i}]`, `Below ${i + 1}`, down, null, trk[i].h, trk[i].open));
          down = `c[${i}]`;
          if (i === lastOut && receiptH) { chain.push(nullLayer('receiptShift', 'Receipt room', down, null, rOnKeys(), null)); down = 'receiptShift'; }
        }
      }
    }
    layers.push(...chain);

    // opacity of a layer of item i: f(t) × the top fade, fitted; its span ends where the item has left
    const alphaLayer = (ly, i, f, t0, kinksOwn, endAt = null, noFade = false) => {
      const fo = fadeOf[i];
      const end = Math.min(endAt !== null ? endAt : D, fo.end);
      Object.assign(ly, span(t0, end));
      const a = ly.freeStart, b = a + lenOf(ly);
      const g = (t) => Math.min(1, f(t)) * (fo.fades && !noFade ? topA(i, t) : 1);
      setRaw(ly, 'opacity', fitKeys(g, a, b, [...kinksOwn, ...fo.kinks, ...(fo.fades && !noFade ? moveKinks : [])], 0.005));
      layers.push(ly);
      return ly;
    };

    const hasStrokeShadow = num(p.shadow, 14) > 0;
    const sh = num(p.shadow, 14) * s;
    const shadowOf = () => (hasStrokeShadow ? { shadows: [{ x: 0, y: r4(sh * 0.34), blur: r4(sh), spread: 0, color: 'rgba(0,0,0,0.2)', inset: false }] } : {});
    const SS = 2;
    let dropped = 0;
    const budget = 396;
    // the earliest items leave first: if the thread is over the layer cap, they are the ones left out
    const perItem = items.map((it) => (it.divider ? 1 : 4 + (it.typing ? 4 : 0) + (it.react && p.reactions ? 1 : 0)));
    let total = layers.length + (receipt && lastOut >= 0 ? 1 : 0);
    const keep = items.map(() => true);
    for (let i = N - 1; i >= 0; i -= 1) { if (total + perItem[i] > budget) { keep[i] = false; dropped += 1; } else total += perItem[i]; }

    items.forEach((it, i) => {
      if (!keep[i]) return;
      const t0 = it.t0;
      // the slot's bottom from the parent: bottom anchor = −open_i; top / centre = + (pad_i) + height_i
      const pad = !it.divider && it.react && p.reactions ? reactR * 0.95 : 0;
      const padKeys = () => (fixed ? [[0, 0, 'Hold'], [t0, pad]] : (it.typing ? growClampedKeys(t0, TYPE_POP, pad, entry === 'pop' ? 'pop' : 'ease') : growClampedKeys(t0, popDur, pad, entry === 'pop' ? 'pop' : 'ease')));
      if (it.divider) {
        if (!it.text) return;   // (MotionFast draws a divider whatever the Dividers switch says)
        // the divider's middle: the slot's bottom − its animated height / 2
        const dm = it.m && Number.isFinite(it.m.ascent) ? it.m : { ascent: num(p.dividerSize, 24) * s * 0.93, descent: num(p.dividerSize, 24) * s * 0.24, middle: num(p.dividerSize, 24) * s * 0.3 };
        const ly = { key: `div[${i}]`, name: 'Divider', type: 'text', textContent: it.text, textColor: str(p.metaColor, C_META), textFontFamily: family, textFontWeight: 500,
          textFontSizeUnit: 'px', textFontSize: r4(num(p.dividerSize, 24) * s), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
          ...child(parentOf[i]), panX: r6(((threadX + threadW / 2 - W / 2) / W) * 100) };
        const hk = trk[i].h;
        if (anchor === 'bottom') { posTrack(ly, 'translateY', hk.map(([t, v, ...r]) => [t, -v / 2 + dm.middle - (dm.ascent - dm.descent) / 2, ...r])); setRaw(ly, 'yPercent', toPct(neg(trk[i].open))); } else posTrack(ly, 'translateY', hk.map(([t, v, ...r]) => [t, v / 2 + dm.middle - (dm.ascent - dm.descent) / 2, ...r]));
        alphaLayer(ly, i, (t) => ez.fn(clamp01((t - t0) / 0.4)), t0, [t0 + 0.4]);
        return;
      }
      const isOut = it.side === 'out';
      const dir = isOut ? 1 : -1;
      const scaled = it.typing || entry === 'pop' || entry === 'grow';
      // ── the bubble's corner null: its slot, the pop, the slide entries ──
      const bk = `b[${i}]`;
      const corner = { key: bk, type: 'null', name: `Bubble ${i + 1}`, ...child(parentOf[i]), panX: r6((((isOut ? threadX + threadW : threadX) - W / 2) / W) * 100), propertyKeyframeFx: {} };
      const kind = entry === 'pop' ? 'pop' : 'ease';
      if (anchor === 'bottom') {
        setRaw(corner, 'yPercent', toPct(neg(trk[i].open.map(([t, v, ...r]) => [t, (v / (pad + gapY)) * gapY, ...r]))));
      } else {
        setRaw(corner, 'yPercent', toPct(padKeys()));
      }
      // Y px: top / centre add the slot's height (scaled entries: the animated height; others: the plate's), bottom
      // anchors a full-size plate at the top of its opening slot: + h (1 − grow); the rise / drop slides on top
      const slideY = entry === 'rise' ? 0.9 : entry === 'drop' ? -1.4 : 0;
      if (scaled) {
        if (anchor !== 'bottom') posTrack(corner, 'translateY', trk[i].h);
      } else {
        const base = anchor === 'bottom' ? 0 : it.h;
        const k0 = (anchor === 'bottom' ? it.h : 0) + slideY * it.h;
        posTrack(corner, 'translateY', [[0, base + k0], ...easeSeg(p.entryEase, t0, popDur, base + k0, base)]);
        if (entry === 'slide') posTrack(corner, 'translateX', [[0, dir * it.w * 1.1], ...easeSeg(p.entryEase, t0, popDur, dir * it.w * 1.1, 0)]);
      }
      if (scaled) {
        // the pop about the tail corner (keys hold 1 + scale: a scale key stops at 0.1)
        const d = it.typing ? TYPE_POP : popDur;
        setRaw(corner, 'scale', growKeys(t0, d, 1, 1, kind));
        corner.propertyKeyframeFx.scale = fx('value-1');
      }
      if (!Object.keys(corner.propertyKeyframeFx).length) delete corner.propertyKeyframeFx;
      layers.push(corner);
      const stAlpha = (t) => state(it, t).alpha;
      const alphaKinks = [t0 + 0.2, t0 + popDur * 0.5, t0 + popDur, t0 + TYPE_FADEIN];
      // ── plate (and its matte copy while the typing pill grows into the bubble) ──
      const sizeKeys = (final, from) => (it.typing ? [[0, from], ...easeSeg(p.shiftEase, t0 + EXPAND_AT, EXPAND_DUR, from, final)] : [[0, final]]);
      const wK = sizeKeys(it.w, typeW), hK = sizeKeys(it.h, typeH);
      const fill = isOut ? (p.outGradient
        ? { shapeFillColor: str(p.outColor, C_OUT), shapeBackground: { type: 'gradient', solidColor: str(p.outColor, C_OUT), gradientCss: `linear-gradient(180deg, ${str(p.outColor2, '#38A1FF')} 0%, ${str(p.outColor, C_OUT)} 100%)` } }
        : { shapeFillColor: str(p.outColor, C_OUT) }) : { shapeFillColor: str(p.inColor, C_IN) };
      const plateOf = (k, name, extra) => {
        const ly = { key: k, type: 'shape', name, ...child(bk), shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(it.typing ? typeW : it.w), shapeHeightPx: r4(it.typing ? typeH : it.h),
          borderRadius: r4(Math.min(radius, it.h / 2)), ...extra };
        if (it.typing) {
          setRaw(ly, 'shapeWidthPx', wK); setRaw(ly, 'shapeHeightPx', hK);
          // (MotionFast rounds min(radius, h / 2) of the plate as it grows: the app's corner clamps to half the shorter side)
          ly.borderRadius = r4(radius);
          posTrack(ly, 'translateX', wK.map(([t, v, ...r]) => [t, -dir * v / 2, ...r]));
          posTrack(ly, 'translateY', hK.map(([t, v, ...r]) => [t, -v / 2, ...r]));
        } else { ly.panX = r6(((-dir * it.w / 2) / W) * 100); ly.panY = r6(pct(-it.h / 2)); }
        return ly;
      };
      // the tail: MotionFast's hook at the corner, painted before the plate (a picture with the plate's shadow)
      if (tailS > 0) {
        const t = tailS;
        const m = hasStrokeShadow ? sh * 1.3 : 1;
        const x0 = -1.05 * t - m, x1 = 0.64 * t + m, y0 = -1.05 * t - m, y1 = sh * 0.34 + m;
        const P = (x, y) => `${r4(dir * x)} ${r4(y)}`;
        const d = `M${P(-t * 0.30, -t * 1.05)}C${P(t * 0.08, -t * 0.62)} ${P(t * 0.26, -t * 0.22)} ${P(t * 0.64, 0)}C${P(t * 0.16, -t * 0.06)} ${P(-t * 0.26, -t * 0.24)} ${P(-t * 1.05, -t * 0.06)}Z`;
        const vb = isOut ? `${r4(x0)} ${r4(y0)} ${r4(x1 - x0)} ${r4(y1 - y0)}` : `${r4(-x1)} ${r4(y0)} ${r4(x1 - x0)} ${r4(y1 - y0)}`;
        const grad = isOut && p.outGradient;
        const defs = `${hasStrokeShadow ? `<filter id="s" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="${r4(sh * 0.34)}" stdDeviation="${r4(sh / 2)}" flood-color="#000" flood-opacity="0.2"/></filter>` : ''}${grad ? `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="${r4(-it.h)}" x2="0" y2="0"><stop offset="0" stop-color="${esc(str(p.outColor2, '#38A1FF'))}"/><stop offset="1" stop-color="${esc(str(p.outColor, C_OUT))}"/></linearGradient>` : ''}`;
        const tl = { key: `tail[${i}]`, type: 'image', name: 'Tail', ...child(bk), zoom: r6(1 / SS),
          panX: r6(((isOut ? (x0 + x1) / 2 : -(x0 + x1) / 2) / W) * 100), panY: r6(pct((y0 + y1) / 2)),
          src: svgUrl((x1 - x0) * SS, (y1 - y0) * SS, vb, `<path d="${d}" fill="${grad ? 'url(#g)' : esc(isOut ? str(p.outColor, C_OUT) : str(p.inColor, C_IN))}"${hasStrokeShadow ? ' filter="url(#s)"' : ''}/>`, defs) };
        alphaLayer(tl, i, stAlpha, t0, alphaKinks);
      }
      alphaLayer(plateOf(`plate[${i}]`, isOut ? 'Outgoing' : 'Incoming', { ...fill, ...shadowOf() }), i, stAlpha, t0, alphaKinks);
      // ── the typing dots ──
      if (it.typing) {
        const r = fs * 0.20, gx = fs * 0.52;
        for (let k = 0; k < 3; k += 1) {
          const dot = { key: `dot[${i}][${k}]`, type: 'shape', name: `Dot ${k + 1}`, ...child(bk), shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4(r), shapeFillColor: str(p.dotColor, C_DOT) };
          posTrack(dot, 'translateX', wK.map(([t, v, ...rr]) => [t, -dir * v / 2 + (k - 1) * gx, ...rr]));
          posTrack(dot, 'translateY', hK.map(([t, v, ...rr]) => [t, -v / 2, ...rr]));
          // (MotionFast sets the dots' alpha outright: their envelope × the pulse, not the bubble's fade)
          const env = (t) => state(it, t).dots;
          // (it lives on to the end of the plate's growth, invisible after 1.4 s: its place keys stay whole)
          const ly = alphaLayer(dot, i, env, t0, [t0 + TYPE_FADEIN, t0 + TYPE_OUT_AT, t0 + TYPE_OUT_AT + TYPE_OUT], t0 + EXPAND_AT + EXPAND_DUR, true);
          // the pulse: 100 → 50 → 100 % every 0.8 s, each dot 0.1 s after the next (MotionFast drawDots)
          const ph = `((time+${n(ly.freeStart - t0 - (2 - k) * DOT_STAGGER)})/${n(DOT_CYCLE)})`;
          ly.propertyKeyframeFx = { opacity: fx(`value*(${ph}<0?1:0.75-0.25*cos(2*PI*(${ph}-floor(${ph}))))`) };
        }
      }
      // ── the message: one text layer, MotionFast's lines; cut to the growing plate while it expands ──
      const nL = it.lines.length;
      const tx = isOut ? -it.w + padX : padX;
      const boxW = it.textW + fs * 2;
      const msg = { key: `msg[${i}]`, name: 'Message', type: 'text', textContent: it.lines.join('\n'), textColor: isOut ? str(p.outText, '#FFFFFF') : str(p.inText, '#000000'),
        textFontFamily: family, textFontWeight: num(p.fontWeight, 400), textFontSizeUnit: 'px', textFontSize: r4(fs), textAlign: 'left', textLineHeight: r6(lh / fs),
        textWidthUnit: 'px', textWidthPx: r4(boxW), ...child(bk),
        panX: r6(((tx + boxW / 2) / W) * 100), panY: r6(pct(-it.h + padY + (nL * lh) / 2 + fontBox.middle - (fontBox.ascent - fontBox.descent) / 2)) };
      const textStart = t0 + (it.typing ? EXPAND_AT : popDur * 0.25);
      if (it.typing) {
        const mk = `matte[${i}]`;
        msg.trackMatte = { sourceId: mk, mode: 'alpha' };
        const matte = plateOf(mk, 'Message matte', { shapeFillColor: '#ffffff' });
        Object.assign(matte, span(textStart, Math.min(fadeOf[i].end, D)));
        layers.push(matte);
      }
      alphaLayer(msg, i, (t) => { const st = state(it, t); return st.alpha * st.textA; }, textStart, [textStart + num(p.textFade, 0.22) + 0.001, t0 + 0.2]);
      // ── the tapback ──
      if (p.reactions && it.react) {
        const rr = reactR;
        const glyph = (() => {
          const u = rr * 0.52, ink = it.react === 'love' ? '#FFFFFF' : '#5A5A5F';
          const fillC = it.react === 'love' ? '#FF375F' : (isOut ? str(p.inColor, C_IN) : '#FFFFFF');
          let body = `<circle cx="0" cy="0" r="${r4(rr)}" fill="${esc(fillC)}"/>`;
          if (it.react === 'love') body += `<path d="M0 ${r4(u * 0.92)}C${r4(-u * 1.5)} ${r4(-u * 0.12)} ${r4(-u * 0.72)} ${r4(-u * 1.22)} 0 ${r4(-u * 0.44)}C${r4(u * 0.72)} ${r4(-u * 1.22)} ${r4(u * 1.5)} ${r4(-u * 0.12)} 0 ${r4(u * 0.92)}Z" fill="${ink}"/>`;
          else if (it.react === 'like' || it.react === 'dislike') {
            const rect = (x, y, w, h, rad) => `<rect x="${r4(x)}" y="${r4(y)}" width="${r4(w)}" height="${r4(h)}" rx="${r4(Math.min(rad, w / 2, h / 2))}"/>`;
            body += `<g fill="${ink}" transform="${it.react === 'dislike' ? 'rotate(180) ' : ''}translate(${r4(-u * 0.10)} ${r4(u * 0.06)})">${rect(-u, -u * 0.18, u * 0.46, u * 1.30, u * 0.15)}${rect(-u * 0.34, -u * 0.18, u * 1.42, u * 1.30, u * 0.26)}<g transform="translate(${r4(u * 0.06)} ${r4(-u * 0.14)}) rotate(${r4((-0.24 * 180) / Math.PI)})">${rect(-u * 0.25, -u * 0.96, u * 0.50, u * 1.08, u * 0.25)}</g></g>`;
          } else body += `<text x="0" y="${r4(rr * 0.04)}" text-anchor="middle" dominant-baseline="middle" font-family="-apple-system, 'SF Pro Text', system-ui, sans-serif" font-weight="700" font-size="${r4(rr * 1.35)}" fill="${ink}">${it.react === '!!' ? '!!' : '?'}</text>`;
          const b = rr * 1.02;
          return svgUrl(2 * b * SS, 2 * b * SS, `${r4(-b)} ${r4(-b)} ${r4(2 * b)} ${r4(2 * b)}`, body);
        })();
        const rx = isOut ? -it.w + rr * 0.45 : it.w - rr * 0.45;
        const ra = it.reactAt;
        const rpeak = 1.12;
        const rl = { key: `react[${i}]`, type: 'image', name: 'Tapback', src: glyph, zoom: r6(1 / SS), ...child(bk), panX: r6((rx / W) * 100), panY: r6(pct(-it.h - rr * 0.28)),
          propertyKeyframeFx: { scale: fx('value-1') } };
        setRaw(rl, 'scale', [[ra, 1, 'Custom', POP_A], [ra + 0.42 * POP_SPLIT, 1 + rpeak, 'Custom', POP_B], [ra + 0.42, 2]]);
        alphaLayer(rl, i, () => 1, ra, []);
      }
      // ── the receipt under the last outgoing bubble ──
      if (i === lastOut && receipt) {
        const rm = M.receipt && Number.isFinite(M.receipt.width) ? M.receipt : null;
        const rsz = num(p.receiptSize, 22) * s;
        if (!rm) estimated += 1;
        const rw = rm ? rm.width : Array.from(receipt).length * 0.55 * rsz;
        const rbox = rm || { ascent: rsz * 0.93, descent: rsz * 0.24, middle: rsz * 0.3 };
        const ly = { key: 'receipt', name: 'Receipt', type: 'text', textContent: receipt, textColor: str(p.metaColor, C_META), textFontFamily: family, textFontWeight: 500,
          textFontSizeUnit: 'px', textFontSize: r4(rsz), textAlign: 'center', textNoWrap: true, textLineHeight: 1, ...child(bk),
          panX: r6(((-rw / 2) / W) * 100),
          panY: r6(pct(receiptH * 0.55 + rbox.middle - (rbox.ascent - rbox.descent) / 2)) };
        const rs = items[lastOut].settle + 0.15;
        alphaLayer(ly, i, (t) => clamp01((t - rs) / 0.3), rs, [rs + 0.3]);
      }
    });

    // every layer's tracks on its own span
    for (const ly of layers) {
      if (!ly.raw) continue;
      const f = ly.freeStart || 0, len = lenOf(ly);
      ly.propertyKeyframes = { ...(ly.propertyKeyframes || {}) };
      // (a key past the layer's end would squeeze its move into the span: the layer has left by then, the key goes)
      for (const [prop, keys] of Object.entries(ly.raw)) ly.propertyKeyframes[prop] = track(len, keys.filter((k) => k[0] <= f + len + 1e-6), f);
      delete ly.raw;
    }
    if (estimated) warnings.push('No text metrics from the host: the bubbles are sized from an estimate (0.55 em a letter); lines may break elsewhere.');
    if (dropped) warnings.push(`The thread is long: its first ${dropped} items are left out (400 layers at most).`);
    return { duration: D, layers, warnings };
  },
};
