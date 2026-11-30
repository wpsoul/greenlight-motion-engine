// Word Reveal Title (MotionFast `word-reveal-title`, its look: Inter 600 at 19.4 % of the height, no outro). The fields
// are its three words.
//
// The first word lands big and the view pulls back to the whole line while the other two words slide in from the
// right and fade up. A null at the first word's centre and the text hanging off it:
//   Zoom (null)  scale 1.886 → 1 in the first 0.5 s, and translateX: the first word centred → the whole line
//                centred (frames 14 → 36, Smooth = ease in-out cubic);
//   Title        the line;
//   Text Animators "Word 2" / "Word 3": each selects its word with Position X +125 px and Opacity 0, its Amount keyed
//               100 → 0 when the word arrives (a word of several words is selected by its characters).
// The curves are MotionFast's measured ones (an After Effects replay at 30 fps) fitted to one Custom bezier each
// (the scale within 0.7 % of its move, the words within 1.9 %). A blank word is left out, as MotionFast leaves it.
// The pull-back follows the words' measured widths: measure() asks the host for each word and the line; without
// metrics (node tools) the widths are estimated, with a warning. The original's Last Word Outro (off by default) is
// not made: it is the intro run backwards onto the last word.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = { color: '#ffffff', fontFamily: 'Inter, sans-serif', fontWeight: 600, size: 19.4, letterSpacing: -0.058, hold: 1.2 };
const FPS = 30;
// fitted to MotionFast's measured samples (motionTemplates/wordRevealTitle.js D.S, D.W2_X, D.W3_X)
const SCALE_CURVE = [0.1475, 0.7141, 0.4622, 0.9508];   // frames 0 → 15, 1.8861 → 1
const WORD2_CURVE = [0.2436, 0.8469, 0, 0.765];          // frames 15 → 27
const WORD3_CURVE = [0.2027, 0.6736, 0.1101, 0.8366];    // frames 20 → 34

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'word1', type: 'text', label: 'Word 1', default: 'Built', maxLength: 40 },
  { key: 'word2', type: 'text', label: 'Word 2', default: 'for', maxLength: 40 },
  { key: 'word3', type: 'text', label: 'Word 3', default: 'teams', maxLength: 40 },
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

// MotionFast's words: trimmed, a blank one left out of the line
const wordsOf = (settings) => ['word1', 'word2', 'word3'].map((k) => String(settings[k] ?? '').replace(/\s+/g, ' ').trim());
const fontOf = (frame) => {
  const fs = (frame.H * P.size) / 100;
  return { family: P.fontFamily, size: fs, weight: P.fontWeight, letterSpacing: P.letterSpacing * fs };
};
const wantsOf = (words, font) => [...words.filter(Boolean), words.filter(Boolean).join(' ')].map((t) => [t, font]);

export default {
  id: 'word-reveal-title',
  name: 'Word Reveal Title',
  category: 'Titles',
  v: 1,
  fields,
  measure({ settings, frame }) {
    return requestsFor(wantsOf(wordsOf(settings), fontOf(frame)));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const words = wordsOf(settings);
    const D = r4(45 / FPS + P.hold);              // the measured intro (46 samples) + the hold
    if (!words.some(Boolean)) return { duration: D, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No words.'] };
    const font = fontOf(frame);
    const { measure, est } = measurerFor(metrics, wantsOf(words, font));
    const fs = font.size;
    const ls = font.letterSpacing;
    const shown = words.filter(Boolean);
    const text = shown.join(' ');
    const sm = fs / 210;
    // MotionFast's line: each word's box (its glyphs with the tracking after every letter) and fixed gaps before a word
    const box = (w) => measure(w, font) + ls;
    const bw = words.map((w) => (w ? box(w) : 0));
    const margins = [0, 40 * sm, 38 * sm];
    const lefts = [];
    let cursor = 0;
    for (let i = 0; i < 3; i += 1) {
      if (i > 0 && words[i]) cursor += margins[i];
      lefts[i] = cursor;
      if (words[i]) cursor += bw[i];
    }
    const lineW = cursor;
    const origin = (bw[0] || 0) / 2;                // the zoom turns about the first word's centre
    // the text layer's line (a space between the words), centred on its own width
    const appW = measure(text, font);
    const pivot = W / 2 - appW / 2 + origin;        // the first word's centre on the layer, before any move
    const f = (n) => n / FPS;
    const warnings = est.n ? ['No text metrics from the host: the pull-back is keyed from estimated widths.'] : [];

    // a word's place in the layer's text: its word index, or its characters when a word holds a space
    const byChars = shown.some((w) => w.includes(' '));
    const rangeOf = (i) => {
      const before = words.slice(0, i).filter(Boolean);
      if (!byChars) return { basedOn: 'words', start: before.length, end: before.length + 1 };
      const at = before.reduce((a, w) => a + Array.from(w).length + 1, 0);
      return { basedOn: 'chars', start: at, end: at + Array.from(words[i]).length };
    };
    const word = (aid, pid, name, index, curve, f0, f1) => {
      const r = rangeOf(index);
      return {
        animator: {
          aid, name, enabled: true,
          range: { drive: 'range', basedOn: r.basedOn, units: 'index', start: r.start, end: r.end, offset: 0, shape: 'square', smooth: 100 },
          effects: [
            { pid: `${pid}a`, type: 'position', enabled: true, x: r4(125 * sm), y: 0, z: 0 },
            { pid: `${pid}b`, type: 'opacity', enabled: true, opacity: 0 },
          ],
        },
        key: [`txa:${aid}:amount`, track(D, [[f(f0), 100, 'Custom', curve], [f(f1), 0, 'Linear']])],
      };
    };
    const moving = [
      ...(words[1] ? [word('a1', 'p1', 'Word 2', 1, WORD2_CURVE, 15, 27)] : []),
      ...(words[2] ? [word('a2', 'p2', 'Word 3', 2, WORD3_CURVE, 20, 34)] : []),
    ];

    const lift = middleShift(measure, font);       // MotionFast draws on the em box's middle
    return {
      duration: D,
      warnings,
      layers: [{
        // the zoom turns about the first word's centre and the pull-back pans it: a null there carries both
        key: 'pivot', type: 'null', name: 'Zoom',
        panX: r4(((pivot - W / 2) / W) * 100),
        propertyKeyframes: {
          scale: track(D, [[0, 1.8861, 'Custom', SCALE_CURVE], [f(15), 1, 'Linear']]),
          translateX: track(D, [[f(14), W / 2 - pivot, 'Smooth'], [f(36), (appW - lineW) / 2, 'Linear']]),
        },
      }, {
        key: 'title', type: 'text', name: 'Title',
        keyframeParenting: { parentItemId: 'pivot', type: 'additive' },
        panX: r4(((W / 2 - pivot) / W) * 100), panY: r4((-lift / H) * 100),
        textContent: text, textColor: P.color, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'pct', textFontSizePct: P.size, textLetterSpacing: r4(ls), textAlign: 'center', textNoWrap: true,
        textAnimators: moving.map((m) => m.animator),
        propertyKeyframes: Object.fromEntries(moving.map((m) => m.key)),
      }],
    };
  },
};
