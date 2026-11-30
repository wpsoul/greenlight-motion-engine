// Wave Marquee (MotionFast `wave-marquee`, its look: 36 % of the height, speed 3.5, wave 9 % high, 1.7 widths long,
// phase 2.2). The field is its words; a *word* between stars is italic.
//
// One giant line travels right to left across the frame, every letter riding a sine wave that stays put on the
// screen, tilted to its tangent. Text layers on one Text on Path:
//   Marquee        the whole line, upright. motionPath = the sine wave, from just off the left edge to where the line
//                  starts (off the right): an anchor every eighth of a wave with its tangent handles. Text on Path:
//                  letters turned to the curve, travelling backward (right to left) and through (off the end);
//                  motionPathT = the travel, two Linear keys (MotionFast's constant pace). An Opacity animator hides
//                  each italic word, which keeps its room in the line.
//   <word> (italic) the italic word on the same path, its run ending where the hidden word ends (the path's Trim end
//                  pulled in by the rest of the line), travelling at the same pace until it has left the frame.
// Spread: Text on Path spaces letters by length ALONG the curve, MotionFast by distance ACROSS the screen, and the
// wave's curve is longer than its width (0.9 % in 16:9, 8 % in 9:16). Spread = the curve's length / its width, so the
// line keeps MotionFast's place and pace on average; within a wave the letters still sit a little closer on the
// steep parts. The path and the spacing follow the letters' measured widths: measure() asks the host for each letter,
// the line and each italic word; without metrics (node tools) the widths are estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  speed: 3.5, fontSize: 36, fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  fontWeight: 500, letterSpacing: -0.025, waveAmount: 9, waveLength: 1.7, wavePhase: 2.2, color: '#ffffff',
};
const TRAVEL_PER_SEC = 0.35;

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'text', label: 'Text', default: 'Create *Like* Never Before', hint: '*word* = italic', maxLength: 200 },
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

// "Create *Like* Never" → characters with their italic flag (the markers never draw); one line
function parseChars(text) {
  const out = [];
  let italic = false;
  for (const ch of String(text).replace(/\r?\n/g, ' ')) {
    if (ch === '*') { italic = !italic; continue; }
    out.push({ ch, italic });
  }
  return out;
}

// MotionFast's clip length: the estimated strip crossing a 1920 × 1080 frame (waveMarquee.js referenceDuration)
function referenceDuration(chars) {
  const fs = (P.fontSize / 100) * 1080;
  let ems = 0;
  for (const { ch } of chars) ems += ch === ' ' ? 0.28 : ch >= 'A' && ch <= 'Z' ? 0.68 : ch >= 'a' && ch <= 'z' ? 0.48 : 0.55;
  ems += (chars.length - 1) * P.letterSpacing;
  return Math.max(0.3, (ems * fs + 1920 * 1.1) / (1920 * TRAVEL_PER_SEC * P.speed));
}

// arc length of a cubic bezier path (points with hIn / hOut offsets), sampled finely
function pathLength(points) {
  let len = 0;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const P0 = [a.x, a.y], P1 = [a.x + a.hOut.x, a.y + a.hOut.y], P2 = [b.x + b.hIn.x, b.y + b.hIn.y], P3 = [b.x, b.y];
    let prev = P0;
    for (let k = 1; k <= 96; k += 1) {
      const u = k / 96, m = 1 - u;
      const q = [0, 1].map((j) => m * m * m * P0[j] + 3 * m * m * u * P1[j] + 3 * m * u * u * P2[j] + u * u * u * P3[j]);
      len += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      prev = q;
    }
  }
  return len;
}

// the line, its fonts and its italic runs (MotionFast's *word*)
function lineOf(settings, frame) {
  const chars = parseChars(settings.text ?? '');
  const plain = chars.map((c) => c.ch).join('');
  const fs = (P.fontSize / 100) * frame.H;
  const tracking = P.letterSpacing * fs;
  const font = { family: P.fontFamily, size: fs, weight: P.fontWeight, letterSpacing: 0 };
  const italicFont = { ...font, style: 'italic' };
  const n = chars.length;
  const runs = [];
  for (let i = 0; i < n; i += 1) {
    if (!chars[i].italic || (i > 0 && chars[i - 1].italic)) continue;
    let j = i;
    while (j + 1 < n && chars[j + 1].italic) j += 1;
    runs.push({ from: i, to: j });
  }
  return { chars, plain, fs, tracking, font, italicFont, runs };
}
const wantsOf = (L) => [
  [L.plain, { ...L.font, letterSpacing: L.tracking }],
  ...L.runs.map((r) => [L.plain.slice(r.from, r.to + 1), { ...L.italicFont, letterSpacing: L.tracking }]),
  ...L.chars.map((c) => [c.ch, c.italic ? L.italicFont : L.font]),
];

export default {
  id: 'wave-marquee',
  name: 'Wave Marquee',
  category: 'Typography',
  v: 1,
  fields,
  measure({ settings, frame }) {
    return requestsFor(wantsOf(lineOf(settings, frame)));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const line = lineOf(settings, frame);
    const { chars, plain, fs, tracking, font, italicFont, runs } = line;
    const D = r4(referenceDuration(chars));
    if (!plain.trim()) return { duration: D, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No text.'] };
    const { measure, est } = measurerFor(metrics, wantsOf(line));
    // MotionFast's strip: each letter's own width (italic letters in the italic face) plus the tracking, no kerning
    const lefts = [];
    let x = 0;
    for (const c of chars) { lefts.push(x); x += measure(c.ch, c.italic ? italicFont : font) + tracking; }
    const strip = x - tracking;
    const n = chars.length;
    // the layer's run (kerned, upright) gets the letter spacing that makes it as long as MotionFast's strip
    const spacing = tracking + (strip - measure(plain, { ...font, letterSpacing: tracking })) / Math.max(1, n - 1);
    // the wave, in screen px: y = amp · sin(k·x + phase), centred 0.08 em above the middle; world y is up
    const amp = (P.waveAmount / 100) * H;
    const k = (2 * Math.PI) / (P.waveLength * W);
    // Text on Path, backward and through: at 0 % the line ends on the last point; 100 % carries it the path's whole
    // length, so it ends just past the first point (beyond that the run goes on straight, off the frame)
    const x0 = -W * 0.05;                          // where the line's right end is when it has left (progress 1)
    const x1 = W * 1.05 + strip;                   // its right end before it enters (progress 0)
    const lift = middleShift(measure, { ...font, letterSpacing: tracking });   // MotionFast draws on the em box's middle
    const Y = (sx) => fs * 0.08 + lift - amp * Math.sin(k * sx + P.wavePhase);
    const dY = (sx) => -amp * k * Math.cos(k * sx + P.wavePhase);
    const step = (P.waveLength * W) / 8;
    const xs = [];
    for (let sx = x0; sx < x1 - step * 0.25; sx += step) xs.push(sx);
    xs.push(x1);
    const points = xs.map((sx, i) => {
      const hl = ((i > 0 ? sx - xs[i - 1] : xs[1] - sx)) / 3;
      const hr = ((i + 1 < xs.length ? xs[i + 1] - sx : sx - xs[i - 1])) / 3;
      const s = dY(sx);
      return {
        x: r4(sx - W / 2), y: r4(Y(sx)), z: 0,
        hIn: { x: r4(-hl), y: r4(-s * hl), z: 0 }, hOut: { x: r4(hr), y: r4(s * hr), z: 0 }, manual: true,
      };
    });
    // the curve's length per px of screen width: letters laid along the curve at this spread keep MotionFast's
    // spacing across the screen on average, and the travel (the whole curve in D) keeps its pace
    const total = pathLength(points);
    const spread = total / (x1 - x0);
    const onPath = (extra) => ({
      textColor: P.color, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
      textFontSizeUnit: 'pct', textFontSizePct: P.fontSize, textAlign: 'center', textNoWrap: true,
      motionPath: { points, closed: false, follow: false, aim: 'free' },
      motionPathT: 0,
      textPathEnabled: true, textPathGrain: 'symbols', textPathDirection: 'backward', textPathTravel: 'through',
      textPathSpacingMode: 'natural', textPathRotate: true, textPathCorners: 'smooth', textPathSpread: r4(spread * 100),
      ...extra,
    });

    const layers = [];
    // the italic runs: hidden in the line, drawn by their own layer
    layers.push({
      key: 'marquee', type: 'text', name: 'Marquee',
      ...onPath({
        textContent: plain, textLetterSpacing: r4(spacing),
        ...(runs.length ? {
          textAnimators: runs.slice(0, 8).map((r, i) => ({
            aid: `h${i + 1}`, name: `Hide ${plain.slice(r.from, r.to + 1).trim()}`, enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'index', start: r.from, end: r.to + 1, offset: 0, shape: 'square', smooth: 0 },
            effects: [{ pid: `h${i + 1}o`, type: 'opacity', enabled: true, opacity: 0 }],
          })),
        } : {}),
      }),
      propertyKeyframes: { motionPathT: track(D, [[0, 0, 'Linear'], [D, 100, 'Linear']]) },
    });
    runs.slice(0, 8).forEach((r, i) => {
      const word = plain.slice(r.from, r.to + 1);
      const m = r.to - r.from + 1;
      // MotionFast's left of its first letter to the right of its last, in the strip
      const right = lefts[r.to] + measure(chars[r.to].ch, italicFont);
      const run = right - lefts[r.from];
      const wordSpacing = tracking + (run - measure(word, { ...italicFont, letterSpacing: tracking })) / Math.max(1, m - 1);
      // its run ends where the hidden word ends: the path's end pulled in by the rest of the line (along the curve)
      const back = spread * (strip - right);
      const window = total - back;
      const tOff = D * (window / total);   // it has travelled its whole (shorter) window: off the left, like the line
      layers.push({
        key: `italic${i + 1}`, type: 'text', name: `${word.trim()} (italic)`,
        ...onPath({ textContent: word, textFontStyle: 'italic', textLetterSpacing: r4(wordSpacing), textPathTrimEnd: r4((window / total) * 100) }),
        propertyKeyframes: { motionPathT: track(D, [[0, 0, 'Linear'], [tOff, 100, 'Linear']]) },
      });
    });
    const warnings = [];
    if (est.n) warnings.push('No text metrics from the host: the path and the spacing follow estimated widths.');
    if (runs.length > 8) warnings.push('Wave Marquee draws the first 8 italic words in italics.');
    return { duration: D, layers, warnings };
  },
};
