// Kinetic Typography (MotionFast `kinetic-typography`, its look: Anton 180 px, every word zooming out from 5×, the
// view pulling back to the whole phrase at the end). The field is its words.
//
// The words (in capitals, as MotionFast draws them) stack one under another; each lands from 5× its size while a
// camera moves in to frame it (each move starts from wherever the last one had got to), and at the end the camera
// pulls back to show them all. As layers:
//   Camera zoom   a null at the frame's centre: the camera's Scale (each word's framing, then the pull-back);
//   Camera pan    a null under it: the camera's Y (minus the framed word's place), so zoom and pan stay exact;
//   Word N        the words on the pan, one row each (row = size + 10 %); each one's Scale 5 → 1 and Opacity 0 → 1
//                 over 0.9 s on MotionFast's Smooth curve, from its turn.
// The camera frames each word by its measured width: measure() asks the host for every word in the layer's font;
// without metrics (node tools) the widths are estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = { fontFamily: 'Anton, Impact, sans-serif', fontWeight: 400, fontSize: 180, wordSpacing: 10, color: '#ffffff', zoomFrom: 5 };
const SMOOTH = [0.5, 0, 0, 1];   // MotionFast's 'smooth'
const WORD = 0.9, CAMERA = 0.8, FIRST = 0.6, STEP = 0.5, PULL = 0.8;
const MAX_WORDS = 60;
const startOf = (i) => (i <= 0 ? 0 : FIRST + (i - 1) * STEP);

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'textarea', label: 'Text', default: 'Kinetic Typography with MotionFast', rows: 3, maxLength: 400 },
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

// ── the app's curves, and a curve cut to a segment (lib.js) ──
// The app's keyframe curves as cubic beziers (easingCurves.js EASING_BEZIER: the same numbers).
const CURVE = Object.freeze({
  'AE Smooth': [0.8820833270, 0, 0.2445833683, 1],
  'AE In (arrive)': [0.3141666673, 0, 0.0875000209, 1],
  'AE Out (leave)': [0.8699999754, 0, 0.6433336333, 1],
  Smooth: [0.645, 0.045, 0.355, 1],
  Linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3],
});
// The app's names play GSAP eases, and GSAP counts powers from 1 = quad: Ease Out / Smooth (power2) ARE MotionFast's
// easeOutCubic / easeInOutCubic; Cubic Out (power3) is quartic. easeInOutQuad (power1.inOut) has no name: a Custom key.
const EASE_IN_OUT_QUAD = [0.455, 0.03, 0.515, 0.955];
// MotionFast's backOut(t, c) = 1 + (c + 1)(t − 1)³ + c(t − 1)² is a cubic in t, so it IS this bezier (exact);
// c = 1.70158 is the app's Back Out.
const backOutCurve = (c = 1.70158) => [1 / 3, (c + 3) / 3, 2 / 3, 1];
// easeOutQuad and easeOutCubic, exact
const QUAD_OUT = [1 / 3, 2 / 3, 2 / 3, 1];
const CUBIC_OUT = [1 / 3, 1, 2 / 3, 1];
// ── a cubic timing curve cut to a segment ─────────────────────────────────────────────────────────────────────────
const lerp = (a, b, u) => a + (b - a) * u;
const lerpP = (p, q, u) => [lerp(p[0], q[0], u), lerp(p[1], q[1], u)];
const pointsOf = (b) => [[0, 0], [b[0], b[1]], [b[2], b[3]], [1, 1]];
const at = (P, u) => {
  const m = 1 - u;
  return [0, 1].map((i) => m * m * m * P[0][i] + 3 * m * m * u * P[1][i] + 3 * m * u * u * P[2][i] + u * u * u * P[3][i]);
};
// de Casteljau: the part of the curve P between parameters u0 < u1, as four points
function cut(P, u0, u1) {
  const split = (Q, u) => {   // → [left, right]
    const a = lerpP(Q[0], Q[1], u), b = lerpP(Q[1], Q[2], u), c = lerpP(Q[2], Q[3], u);
    const d = lerpP(a, b, u), e = lerpP(b, c, u), f = lerpP(d, e, u);
    return [[Q[0], a, d, f], [f, e, c, Q[3]]];
  };
  const right = split(P, u0)[1];
  const v = u0 >= 1 ? 0 : (u1 - u0) / (1 - u0);
  return split(right, v)[0];
}
/** The parameter where the curve's progress (y) reaches `y` (the curves here rise monotonically). */
function uAtY(P, y) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (at(P, m)[1] < y) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/**
 * The part of an eased move (curve `bez`, time 0→1, progress 0→1) between progress ya and yb:
 *   → { xa, xb, bezier }: the times (0–1) where the move passes ya and yb, and the Custom bezier that plays exactly
 * that part between two keys. So a motion that follows one eased sweep piece by piece (a frame that grows a line
 * at a time while the typing runs one curve over the whole text) is keyed per piece and stays on the sweep's curve.
 */
function subCurve(bez, ya, yb) {
  const P = pointsOf(bez);
  const ua = ya <= 0 ? 0 : uAtY(P, ya);
  const ub = yb >= 1 ? 1 : uAtY(P, yb);
  const Q = cut(P, ua, ub);
  const [x0, y0] = Q[0], [x3, y3] = Q[3];
  const dx = Math.max(1e-9, x3 - x0), dy = Math.max(1e-9, y3 - y0);
  const n = (p) => [clamp((p[0] - x0) / dx, 0, 1), (p[1] - y0) / dy];
  return { xa: x0, xb: x3, bezier: [...n(Q[1]), ...n(Q[2])].map((v) => r4(v)) };
}

// ── chained tweens (lib.js) ──
/** The value of a timing curve (a CSS cubic-bezier) at time share x. */
function ease(bez, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const P = pointsOf(bez);
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (at(P, m)[0] < x) lo = m; else hi = m; }
  return at(P, (lo + hi) / 2)[1];
}

/**
 * Tweens that interrupt each other (MotionFast's "ease from wherever the last one had got to"): legs [{ t, to }]
 * each run `dur` seconds on `curve` from the value the previous leg had reached at t (the first from `from`).
 * → [t, value, easing, bezier?] entries: a key at each leg's start, the piece of the curve it plays until the next
 * leg (or the whole curve and a key at its end).
 */
function chainedTweens(legs, { from, curve, dur }) {
  const out = [];
  let prev = null;
  legs.forEach((leg, i) => {
    const start = prev ? prev.from + (prev.to - prev.from) * ease(curve, (leg.t - prev.t) / dur) : from;
    const cur = { t: leg.t, from: start, to: leg.to };
    const next = legs[i + 1];
    const span = Math.min(dur, next ? next.t - leg.t : dur);
    const y = ease(curve, span / dur);
    out.push([leg.t, start, 'Custom', subCurve(curve, 0, y).bezier]);
    if (!next || next.t - leg.t >= dur - 1e-6) out.push([leg.t + dur, leg.to, 'Linear']);
    prev = cur;
  });
  return out;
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

const FONT = { family: P.fontFamily, size: P.fontSize, weight: P.fontWeight };
// MotionFast's words (splitWords), in capitals
const wordsOf = (settings) => String(settings.text ?? '').trim().split(/\s+/).filter(Boolean).map((w) => w.toUpperCase());
const wantsOf = (words) => words.slice(0, MAX_WORDS).map((w) => [w, FONT]);

export default {
  id: 'kinetic-typography',
  name: 'Kinetic Typography',
  category: 'Typography',
  v: 1,
  fields,
  measure({ settings }) {
    return requestsFor(wantsOf(wordsOf(settings)));
  },
  build({ settings, frame, metrics }) {
    const all0 = wordsOf(settings);
    const words = all0.slice(0, MAX_WORDS);
    const warnings = all0.length > MAX_WORDS ? [`Kinetic Typography shows the first ${MAX_WORDS} words.`] : [];
    if (!words.length) return { duration: 1.8, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No text.'] };
    const { measure, est } = measurerFor(metrics, wantsOf(words));
    const { W, H } = frame;
    const fs = P.fontSize;   // the original draws in absolute px
    const font = FONT;
    const rowH = fs * (1 + P.wordSpacing / 100);
    const n = words.length;
    const widths = words.map((w) => measure(w, font));
    const focus = (i) => ({ y: i * rowH, s: Math.min((W * 0.85) / Math.max(1, widths[i]), (H * 0.7) / fs, 2.5) });
    const all = { y: ((n - 1) * rowH) / 2, s: Math.min((W * 0.9) / Math.max(1, ...widths), (H * 0.9) / ((n - 1) * rowH + fs), 2.5) };
    const lastEnd = startOf(n - 1) + WORD;
    const pullAt = lastEnd + 0.2;
    const D = r4(lastEnd + 1.0 + 1.2);
    const lift = middleShift(measure, font);   // MotionFast draws on the em box's middle
    if (est.n) warnings.push('No text metrics from the host: the camera frames each word by an estimated width.');

    // the camera: each move from where the last had got to (MotionFast's chase), then the pull-back (ease out cubic)
    const legs = (pick) => words.slice(1).map((_, k) => ({ t: startOf(k + 1), to: pick(focus(k + 1)) }));
    const cam = (pick) => {
      const keys = chainedTweens(legs(pick), { from: pick(focus(0)), curve: SMOOTH, dur: CAMERA });
      return [[0, pick(focus(0)), 'Linear'], ...keys, [pullAt, pick(focus(n - 1)), 'Custom', CUBIC_OUT], [pullAt + PULL, pick(all), 'Linear']];
    };
    const layers = [
      { key: 'zoom', type: 'null', name: 'Camera zoom', propertyKeyframes: { scale: track(D, cam((f) => f.s)) } },
      {
        key: 'pan', type: 'null', name: 'Camera pan', keyframeParenting: { parentItemId: 'zoom', type: 'additive' },
        propertyKeyframes: { translateY: track(D, cam((f) => -f.y)) },
      },
    ];
    words.forEach((word, i) => {
      const t0 = startOf(i);
      // the word scales about its middle line (MotionFast's), the layer about its own centre (lift above it)
      layers.push({
        key: `word${i + 1}`, type: 'text', name: `Word ${i + 1}`, keyframeParenting: { parentItemId: 'pan', type: 'additive' },
        textContent: word, textColor: P.color, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'px', textFontSize: fs, textAlign: 'center', textNoWrap: true,
        propertyKeyframes: {
          translateY: track(D, [[t0, i * rowH - P.zoomFrom * lift, 'Custom', SMOOTH], [t0 + WORD, i * rowH - lift, 'Linear']]),
          scale: track(D, [[t0, P.zoomFrom, 'Custom', SMOOTH], [t0 + WORD, 1, 'Linear']]),
          opacity: track(D, [[t0, 0, 'Custom', SMOOTH], [t0 + WORD, 1, 'Linear']]),
        },
      });
    });
    return { duration: D, layers, warnings };
  },
};
