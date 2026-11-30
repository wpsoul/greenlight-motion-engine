// Scattered Marquee (MotionFast `scatter-marquee`, its look: Anton at 150 px, scroll speed 2, scatter 300 px, settle
// 1.4 s, fade in). The field is its words.
//
// The line scrolls right to left across the frame at a constant speed while its letters fly in scattered (a random
// height and tilt, half size, transparent) and settle into the line one after another, each as it nears the frame.
// One text layer:
//   translateX   the scroll: two Linear keys over the whole template;
//   Text Animators, all on the Time drive (each letter's turn = its index × stagger, so the settle sweeps the line
//   as fast as it scrolls), over 1.4 s on MotionFast's backOut(1.2):
//     "Settle"   Scale 50 %, Opacity 0;
//     "Scatter"  Position Y 300 px × a random per letter (Wiggle at rate 0, −100…100 %);
//     "Tilt"     Rotation 25° × another random per letter (its own Wiggle seed).
// The letter spacing is set so the line is as long as MotionFast's (whose spaces are a wider 0.3 em cell), from the
// letters' measured widths: measure() asks the host for each letter and the line; without metrics (node tools) the
// widths are estimated, with a warning. The random heights and tilts are the app's (its Wiggle seeds), not
// MotionFast's noise: the same spread, other letters.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = { speed: 2, scatter: 300, settle: 1.4, offset: 80, fontFamily: 'Anton, Impact, sans-serif', fontWeight: 900, fontSize: 150, color: '#ffffff' };

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'textarea', label: 'Text', default: 'Kinetic Typography with MotionFast', rows: 2, maxLength: 200 },
];

// ── keys (the ready presets' lib.js, inlined: a built-in imports nothing) ──
const r4 = (v) => Math.round(Number(v) * 1e4) / 1e4;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** One key: t seconds on a layer `D` seconds long → { position (% of the layer), value (string), easing, bezier? }. */
function key(t, D, value, easing = 'Linear', bezier = null) {
  const k = { position: r4(clamp((t / D) * 100, 0, 100)), value: String(typeof value === 'number' ? r4(value) : value), easing };
  if (easing === 'Custom' && Array.isArray(bezier)) k.bezier = bezier.map((v) => r4(v));
  return k;
}

/** A track from [t, value, easing?, bezier?] entries: sorted, a key at a time already keyed replaces it. */
function track(D, entries) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}

const backOutCurve = (c = 1.70158) => [1 / 3, (c + 3) / 3, 2 / 3, 1];

// ── where a text layer draws a line against MotionFast's canvas (lib.js) ──
/**
 * How much lower a text layer draws its line than MotionFast's canvas textBaseline 'middle' at the same point, px:
 * the text draw centres the font box; measured from the 'middle' line the font box reaches midAscent up and
 * midDescent down, so its centre is (midDescent − midAscent) / 2 below that line. A preset moves the layer up by
 * this. Without real metrics (node) Inter's (0.0633 em).
 */
function middleShift(measure, font) {
  const size = Number(font.size) || 96;
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  if (m && Number.isFinite(m.midAscent) && Number.isFinite(m.midDescent)) return (m.midAscent - m.midDescent) / 2;
  return 0.0633 * size;
}

/**
 * Where the editor's text draw puts a row's alphabetic baseline, px below the top of the row's line box: it centres
 * the font box (alphabetic ascent + descent) in a line box `lineHeightPx` tall. A MotionFast row drawn with
 * textBaseline 'alphabetic' at (row top + b) needs the layer moved down by b − baselineInRow(…). Without real metrics
 * (node) an estimate (ascent 0.95 em, descent 0.25 em).
 */
function baselineInRow(measure, font, lineHeightPx) {
  const size = Number(font.size) || 96;
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  const A = m && Number.isFinite(m.alphaAscent) ? m.alphaAscent : 0.95 * size;
  const Dd = m && Number.isFinite(m.alphaDescent) ? m.alphaDescent : 0.25 * size;
  return lineHeightPx / 2 + (A - Dd) / 2;
}

/**
 * How far below a one-row text layer's centre MotionFast's line sits when it centres the line's INK on a point (the
 * text draw centres the font box): put the layer's centre that much ABOVE the point, i.e. centre = point − this.
 * Without real metrics (node) 0.
 */
function inkCentreShift(measure, text, font) {
  const m = typeof measure?.metrics === 'function' ? measure.metrics(font) : null;
  const ink = typeof measure?.ink === 'function' ? measure.ink(text, font) : null;
  if (!m || !ink || !Number.isFinite(m.alphaAscent) || !Number.isFinite(ink.ascent)) return 0;
  // baseline below the layer centre: (A − D) / 2; the ink's centre below the baseline: (inkD − inkA) / 2
  return (m.alphaAscent - m.alphaDescent) / 2 + (ink.descent - ink.ascent) / 2;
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

const FONT = { family: P.fontFamily, size: P.fontSize, weight: P.fontWeight, letterSpacing: P.fontSize * 0.02 };
const PLAIN = { ...FONT, letterSpacing: 0 };
// one line: a line break is a space
const textOf = (settings) => String(settings.text ?? '').replace(/\r?\n/g, ' ');
// the line, then each letter (MotionFast's cells: a letter's own width; a space is a 0.3 em cell)
const wantsOf = (text) => [[text, PLAIN], ...[...new Set([...text])].filter((c) => c !== ' ').map((c) => [c, PLAIN])];

export default {
  id: 'scatter-marquee',
  name: 'Scattered Marquee',
  category: 'Typography',
  v: 1,
  fields,
  measure({ settings }) {
    return requestsFor(wantsOf(textOf(settings)));
  },
  build({ settings, frame, metrics }) {
    const { W } = frame;
    const text = textOf(settings);
    const chars = [...text];
    const fs = P.fontSize;
    const D = r4(Math.max(2, (1920 + chars.length * fs * 0.6) / (300 * P.speed)));
    if (!text.trim()) return { duration: D, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No text.'] };
    const { measure, est } = measurerFor(metrics, wantsOf(text));
    const ls = fs * 0.02;
    const font = FONT;
    // MotionFast's line: a cell per letter (its width + 0.02 em), a 0.3 em cell per space
    const cell = (c) => (c === ' ' ? fs * 0.3 : measure(c, { ...font, letterSpacing: 0 })) + ls;
    const lineW = chars.reduce((a, c) => a + cell(c), 0);
    const acw = lineW / chars.length;
    const startX = W + Math.max(fs * 0.75, P.scatter * 0.35, 80);
    const endX = -lineW - 500;
    const velocity = (startX - endX) / D;
    // the layer's line: one letter spacing for all, set so the line is as long as MotionFast's (its spaces are a
    // 0.3 em cell, wider than the font's space: the difference is spread over every gap)
    const plain = measure(text, { ...font, letterSpacing: 0 });
    const spacing = chars.length > 1 ? (lineW - ls - plain) / (chars.length - 1) : 0;   // MotionFast's cells carry ls after the last letter too
    const appW = plain + spacing * (chars.length - 1);
    const tx = (x) => x + appW / 2 - W / 2;      // the line's left edge at x → the layer's translateX
    const warnings = est.n ? ['No text metrics from the host: the line\'s length is set from estimated widths.'] : [];

    const timed = (aid, name, effects, wiggleSeed) => ({
      aid, name, enabled: true,
      range: {
        drive: 'time', animate: 'in', basedOn: 'chars', order: 'forward',
        delay: r4(P.offset / velocity + 0.28), stagger: r4(acw / velocity), duration: P.settle,
        curve: 'Custom', bezier: backOutCurve(1.2).map(r4),
      },
      ...(wiggleSeed ? { wiggle: { enabled: true, mode: 'intersect', max: 100, min: -100, rate: 0, corr: 0, tPhase: 0, sPhase: 0, seed: wiggleSeed } } : {}),
      effects,
    });

    return {
      duration: D,
      warnings,
      layers: [{
        key: 'marquee', type: 'text', name: 'Marquee',
        textContent: text, textColor: P.color, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'px', textFontSize: fs, textLetterSpacing: r4(spacing), textAlign: 'center', textNoWrap: true,
        panY: r4((-middleShift(measure, font) / frame.H) * 100),
        textAnimators: [
          timed('settle', 'Settle', [
            { pid: 'sScale', type: 'scale', enabled: true, scale: 50, x: 100, y: 100 },
            { pid: 'sFade', type: 'opacity', enabled: true, opacity: 0 },
          ]),
          timed('scatter', 'Scatter', [{ pid: 'yPos', type: 'position', enabled: true, x: 0, y: P.scatter, z: 0 }], 11),
          timed('tilt', 'Tilt', [{ pid: 'rRot', type: 'rotation', enabled: true, angle: 25 }], 23),
        ],
        propertyKeyframes: { translateX: track(D, [[0, tx(startX), 'Linear'], [D, tx(endX), 'Linear']]) },
      }],
    };
  },
};
