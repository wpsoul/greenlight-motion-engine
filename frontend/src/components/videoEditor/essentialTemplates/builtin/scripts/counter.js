// Number Counter (MotionFast `counter`): a number counting From → To on a rolling odometer, between its prefix and
// suffix, with a pop-in (MotionFast's look: Inter 800 at 240 px, the count from 0.2 s over 2 s).
//
// One text layer: "<prefix>{{{COUNTER:<from>-<to>; style=roll; …}}}<suffix>". The app's COUNTER placeholder counts
// on Ease Out (GSAP power2.out = MotionFast's easeOutCubic; the app's "Cubic Out" is power3 = quartic) in its Roll
// style (a rolling odometer, the next value rising from below), in a fixed-width number box so the suffix never
// moves. The pop-in is the layer's own keys: scale 0.72 → 1 on MotionFast's backOut(1.9) and a linear fade over 0.4 s.
// The fields are the counter's words and numbers; decimals follow the numbers as typed (0.5 → one decimal), as the
// placeholder reads them.
//
// Text widths: MotionFast reserves a number box as wide as the widest value it shows (proportional digits); the
// placeholder keeps a tabular cell per column (the widest digit): the line is shifted so the suffix sits where
// MotionFast has it. measure() asks the host for the digits, the values, the prefix and the suffix in the layer's
// font; without metrics (node tools) the widths are estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const POP = 0.4, DELAY = 0.2, COUNT = 2.0, HOLD = 0.8;
const FONT = { family: 'Inter, sans-serif', size: 240, weight: 800, letterSpacing: 0 };

const fields = [
  { type: 'group', key: 'gValue', label: 'Value' },
  { key: 'startValue', type: 'number', label: 'From', default: 0, min: -1000000, max: 1000000, step: 1 },
  { key: 'endValue', type: 'number', label: 'To', default: 100, min: -1000000, max: 1000000, step: 1 },
  { key: 'prefix', type: 'text', label: 'Prefix', default: '', maxLength: 24 },
  { key: 'suffix', type: 'text', label: 'Suffix', default: '%', maxLength: 24 },
];

// ── keys (the ready presets' lib.js, inlined: a built-in imports nothing) ──
const r4 = (v) => Math.round(Number(v) * 1e4) / 1e4;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function key(t, D, value, easing = 'Linear', bezier = null) {
  const k = { position: r4(clamp((t / D) * 100, 0, 100)), value: String(typeof value === 'number' ? r4(value) : value), easing };
  if (easing === 'Custom' && Array.isArray(bezier)) k.bezier = bezier.map((v) => r4(v));
  return k;
}
function track(D, entries) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}
const backOutCurve = (c = 1.70158) => [1 / 3, (c + 3) / 3, 2 / 3, 1];
function middleShift(measure, font) {
  const size = Number(font.size) || 96;
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  if (m && Number.isFinite(m.midAscent) && Number.isFinite(m.midDescent)) return (m.midAscent - m.midDescent) / 2;
  return 0.0633 * size;
}

// ── text metrics: the host measures what measure() asks for; build reads each width back by its text and font ──
const NARROW = new Set([...'iljI.,:;!|\'`']);
const SLIM = new Set([...'ftr()[]{}/\\-"']);
const WIDE = new Set([...'mwMW@%']);
function estimateWidth(text, font = {}) {
  const size = Number(font.size) || 100;
  const weight = Number(font.weight) || 400;
  let em = 0;
  const chars = Array.from(String(text || ''));
  for (const ch of chars) {
    if (ch === ' ') em += 0.27;
    else if (NARROW.has(ch)) em += 0.27;
    else if (SLIM.has(ch)) em += 0.36;
    else if (WIDE.has(ch)) em += 0.86;
    else if (/[A-Z]/.test(ch)) em += 0.68;
    else if (/[0-9]/.test(ch)) em += 0.6;
    else em += 0.56;
  }
  const ls = Number(font.letterSpacing) || 0;
  return em * size * (1 + (weight - 400) / 2400) + (chars.length > 1 ? ls * (chars.length - 1) : 0);
}
const r3 = (v) => { const x = Math.round(Number(v) * 1000) / 1000; return Object.is(x, -0) ? 0 : x; };
const weightOf = (f) => Math.round(Math.min(900, Math.max(100, Number(f.weight) || 400)));
const faceKey = (f) => `${f.family}|${weightOf(f)}|${f.style === 'italic' ? 'i' : 'n'}`;
// the requests for [text, font] pairs: one per distinct text and font, within the host's caps (the rest are estimated)
function requestsFor(wants) {
  const out = [];
  const seen = new Set();
  const families = new Set();
  let chars = 0;
  for (const [text, f] of wants) {
    const t = String(text ?? '');
    const n = Array.from(t).length;
    if (!n || n > 256 || /[\r\n]/.test(t)) continue;
    const size = r3(f.size), ls = r3(Number(f.letterSpacing) || 0);
    const id = `${faceKey(f)}|${size}|${ls}|${t}`;
    if (seen.has(id)) continue;
    if (out.length >= 128 || chars + n > 4096 || (!families.has(f.family) && families.size >= 8)) continue;
    seen.add(id); families.add(f.family); chars += n;
    out.push({ key: `t${out.length}`, text: t, font: f.family, size, weight: weightOf(f), italic: f.style === 'italic', letterSpacing: ls });
  }
  return out;
}
// measure(text, font) → px as the text layer draws it: the host's width for that text and font; else the part of a
// measured line (its character offsets); else the same at another size, scaled; else an estimate (est.n counts them).
// measure.metrics(font) / measure.ink(text, font): the font box and a text's ink, or null without metrics.
function measurerFor(metrics, wants) {
  const M = metrics && typeof metrics === 'object' ? metrics : {};
  const got = [];
  for (const r of requestsFor(wants)) {
    const m = M[r.key];
    if (m && Number.isFinite(m.width)) got.push({ ...r, face: faceKey({ family: r.font, weight: r.weight, style: r.italic ? 'italic' : '' }), m });
  }
  const exact = new Map(got.map((g) => [`${g.face}|${g.size}|${g.letterSpacing}|${g.text}`, g]));
  const est = { n: 0 };
  const part = (g, s) => {
    const o = g.m.offsets;
    const at = g.text.indexOf(s);
    if (!Array.isArray(o) || at < 0) return null;
    const n = o.length - 1;
    const a = Array.from(g.text.slice(0, at)).length, b = a + Array.from(s).length;
    if (b > n) return null;
    const O = (k) => (k < n ? o[k] : o[n] + g.letterSpacing);
    return O(b) - O(a) - g.letterSpacing;
  };
  const find = (s, f) => {
    const face = faceKey(f), size = r3(f.size), ls = r3(Number(f.letterSpacing) || 0);
    const hit = exact.get(`${face}|${size}|${ls}|${s}`);
    if (hit) return hit.m.width;
    for (const g of got) if (g.face === face && g.size === size && g.letterSpacing === ls) { const w = part(g, s); if (w !== null) return w; }
    for (const g of got) {
      if (g.face !== face || g.size === size || !(g.size > 0) || Math.abs(g.letterSpacing / g.size - ls / size) > 1e-6) continue;
      const w = g.text === s ? g.m.width : part(g, s);
      if (w !== null) return w * (size / g.size);
    }
    return null;
  };
  const measure = (text, font) => {
    const s = String(text ?? '');
    if (!s) return 0;
    const w = find(s, font);
    if (w !== null) return w;
    est.n += 1;
    return estimateWidth(s, font);
  };
  const boxed = (g) => Number.isFinite(g.m.ascent) && Number.isFinite(g.m.descent) && Number.isFinite(g.m.middle);
  measure.metrics = (font) => {
    const face = faceKey(font), size = r3(font.size);
    let g = got.find((x) => x.face === face && x.size === size && boxed(x)), k = 1;
    if (!g) { g = got.find((x) => x.face === face && x.size > 0 && boxed(x)); if (g) k = size / g.size; }
    if (!g) return null;
    const a = g.m.ascent * k, d = g.m.descent * k, mid = g.m.middle * k;
    return { midAscent: a - mid, midDescent: d + mid, alphaAscent: a, alphaDescent: d };
  };
  measure.ink = (text, font) => {
    const face = faceKey(font), size = r3(font.size), s = String(text ?? '');
    const inked = (x) => x.face === face && x.text === s && Number.isFinite(x.m.inkAscent) && Number.isFinite(x.m.inkDescent);
    let g = got.find((x) => inked(x) && x.size === size), k = 1;
    if (!g) { g = got.find((x) => inked(x) && x.size > 0); if (g) k = size / g.size; }
    return g ? { ascent: g.m.inkAscent * k, descent: g.m.inkDescent * k } : null;
  };
  return { measure, est };
}

// ── the counter's words and numbers ──
// a prefix / suffix as one line, without the braces of a placeholder token; only spaces = none
const words = (s) => { const t = String(s ?? '').replace(/[{}\r\n]/g, ''); return t.trim() ? t : ''; };
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? Math.round(clamp(n, -1000000, 1000000) * 1e4) / 1e4 : d; };
const lit = (v) => String(Object.is(v, -0) ? 0 : v);
const decimalsOf = (v) => { const s = lit(v); const i = s.indexOf('.'); return i < 0 ? 0 : Math.min(4, s.length - i - 1); };
function inputs(settings) {
  const a = num(settings.startValue, 0), b = num(settings.endValue, 100);
  const dec = Math.max(decimalsOf(a), decimalsOf(b));
  const unit = Math.pow(10, -dec);
  // MotionFast's formatNum
  const format = (v) => `${v < 0 ? '-' : ''}${Math.abs(v).toFixed(dec)}`;
  const values = [a, b, b + unit, a + unit].map(format);
  return { a, b, dec, values, prefix: words(settings.prefix), suffix: words(settings.suffix), signed: a < 0 || b < 0 };
}
const DIGITS = '0123456789'.split('');
function wantsOf(I) {
  return [...I.values, ...DIGITS, I.prefix, I.suffix, ...(I.signed ? ['-'] : []), ...(I.dec ? ['.'] : [])].map((t) => [t, FONT]);
}

export default {
  id: 'counter',
  name: 'Number Counter',
  category: 'Numbers',
  v: 1,
  fields,
  measure({ settings }) {
    return requestsFor(wantsOf(inputs(settings)));
  },
  build({ settings, frame, metrics }) {
    const I = inputs(settings);
    const { measure, est } = measurerFor(metrics, wantsOf(I));
    const D = POP + COUNT + HOLD;
    const font = FONT;
    const w = (t) => measure(t, font);
    // MotionFast's number box: the widest of the values the roll shows; the placeholder's: a tabular cell per column
    // (the widest digit), a sign cell when a value is negative, the decimal point
    const intCols = Math.max(1, ...[I.a, I.b].map((v) => String(Math.floor(Math.abs(v))).length));
    const prefW = I.prefix ? w(I.prefix) : 0, sufW = I.suffix ? w(I.suffix) : 0;
    const numW = Math.max(...I.values.map(w));
    const unitW = (I.signed ? w('-') : 0) + (intCols + I.dec) * Math.max(...DIGITS.map(w)) + (I.dec ? w('.') : 0);
    const origW = prefW + numW + sufW;
    const appW = prefW + unitW + sufW;
    const range = `${lit(I.a)}${I.signed ? '..' : '-'}${lit(I.b)}`;
    const warnings = est.n ? ['No text metrics from the host: the number box is placed from estimated widths.'] : [];
    return {
      duration: D,
      warnings,
      layers: [{
        key: 'counter', type: 'text', name: 'Counter',
        textContent: `${I.prefix}{{{COUNTER:${range}; style=roll; start=${DELAY}; duration=${COUNT}; easing=ease_out; blur=0}}}${I.suffix}`,
        textColor: '#ffffff', textFontFamily: 'Inter, sans-serif', textFontWeight: 800,
        textFontSizeUnit: 'px', textFontSize: 240, textAlign: 'center', textNoWrap: true,
        panX: r4((((origW - appW) / 2) / frame.W) * 100), panY: r4((-middleShift(measure, font) / frame.H) * 100),
        propertyKeyframes: {
          scale: track(D, [[0, 0.72, 'Custom', backOutCurve(1.9)], [POP, 1, 'Linear']]),
          opacity: track(D, [[0, 0, 'Linear'], [POP, 1, 'Linear']]),
        },
      }],
    };
  },
};
