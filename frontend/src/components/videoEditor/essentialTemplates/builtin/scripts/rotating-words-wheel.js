// Rotating Words Wheel (MotionFast `rotating-words-wheel`, its look: a 0.8 s step and a 1 s pause per word, radius
// 1800, 3.6° between words, the dot on). The field is its words, one per line.
//
// The words ride the rim of a huge wheel whose centre sits far off the left edge; the wheel steps one word per beat
// and the word in the middle lights up (grey → white, a little to the right, a dot pops in before it). As layers:
//   Wheel        a null at the wheel's centre, its Rotation keyed one step (−3.6°) per beat on MotionFast's Smooth
//                curve, held through the pause;
//   Slot N       a null on the Wheel turned to its word's place on the rim (N × 3.6°). The wheel holds one step per
//                word: when a word passes half way round the list (off screen) its slot jumps on to the other end (a
//                Hold key), as the original wraps its list;
//   Dot N        the dot before the word (a circle on the slot), its radius and opacity keyed with the light;
//   Word N       the word (left aligned at the rim), its colour, opacity (0.6 → 1) and a 20 px push keyed with the
//                light: up on the step that brings it to the middle, down on the step that takes it away, on the
//                wheel's curve.
// The words sit on the font's middle line: measure() asks the host for the font box; without metrics (node tools)
// Inter's is used.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  speed: 0.8, pause: 1.0, radius: 1800, visibleAngle: 3.6, fontFamily: 'Inter, sans-serif', fontWeight: 700, fontSize: 120,
  active: '#ffffff', inactive: '#787878', dot: '#ffffff',
};
// MotionFast's 'smooth' ease (mtl.js): cubic-bezier(0.5, 0, 0, 1)
const SMOOTH = [0.5, 0, 0, 1];
// a text layer with No Wrap starts a left-aligned line at 7 % of the frame's width from its plate's left edge
// (engine/layerMesh.js: the default box is 86 % of the frame, centred)
const LEFT_MARGIN = 0.43;
const MAX_WORDS = 40;

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  {
    key: 'words', type: 'textarea', label: 'Words', rows: 6, maxLength: 800,
    default: 'Discipline\nPerseverance\nDetermination\nConsistency\nAdaptability\nAccountability\nPersistence\nDedication\nSelf-control\nConfidence\nProductivity\nResilience',
  },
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

const fontOf = (frame) => ({ family: P.fontFamily, size: P.fontSize * (frame.H / 1080), weight: P.fontWeight });
// MotionFast's list (splitLines): one word per line, trimmed, blank lines dropped
const wordsOf = (settings) => String(settings.words ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const wantsOf = (frame) => [['Hg', fontOf(frame)]];   // the font box only

export default {
  id: 'rotating-words-wheel',
  name: 'Rotating Words Wheel',
  category: 'Typography',
  v: 1,
  fields,
  measure({ frame }) {
    return requestsFor(wantsOf(frame));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const all = wordsOf(settings);
    const words = all.slice(0, MAX_WORDS);
    const warnings = all.length > MAX_WORDS ? [`Rotating Words Wheel turns the first ${MAX_WORDS} words.`] : [];
    const cycle = P.speed + P.pause;
    if (!words.length) return { duration: cycle, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No words.'] };
    const { measure } = measurerFor(metrics, wantsOf(frame));
    const s = H / 1080;
    const n = words.length;
    const D = r4(n * cycle);
    const R = P.radius * s;
    const fs = P.fontSize * s;
    const wheelX = Math.max(W * 0.12, 160 * s);     // the rim's point on the middle line, from the frame's left
    const step = P.visibleAngle;
    const font = fontOf(frame);
    const lift = middleShift(measure, font);         // MotionFast draws on the em box's middle
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });

    // the wheel: a step of −3.6° at the start of every beat, held through the pause
    const wheel = [];
    for (let c = 0; c < n; c += 1) {
      wheel.push([c * cycle, -step * c, 'Custom', SMOOTH], [c * cycle + P.speed, -step * (c + 1), 'Linear']);
    }
    // when the wheel's progress (beats, on its curve) passes p: at a beat's start, or inside its step for half a beat
    const timeAt = (p) => {
      const c = Math.floor(p), frac = p - c;
      return frac < 1e-9 ? c * cycle : c * cycle + P.speed * subCurve(SMOOTH, 0, frac).xb;
    };

    // the light of word i (0 → 1): up on the step that brings it to the middle, down on the next (word 1 starts lit
    // and comes back on the last step)
    const light = (i) => (i === 0
      ? [[0, 1, 'Custom', SMOOTH], [P.speed, 0, 'Linear'], [(n - 1) * cycle, 0, 'Custom', SMOOTH], [(n - 1) * cycle + P.speed, 1, 'Linear']]
      : [[(i - 1) * cycle, 0, 'Custom', SMOOTH], [(i - 1) * cycle + P.speed, 1, 'Linear'], [i * cycle, 1, 'Custom', SMOOTH], [i * cycle + P.speed, 0, 'Linear']]);
    const by = (keys, f) => track(D, keys.map(([t, a, e, b]) => [t, f(a), e, b]));

    const layers = [{
      key: 'wheel', type: 'null', name: 'Wheel',
      panX: r4(((wheelX - R - W / 2) / W) * 100),
      propertyKeyframes: { rotate: track(D, wheel) },
    }];
    words.forEach((word, i) => {
      const N = i + 1;
      // the word's place: i steps below the middle, or above it for the second half of the list (MotionFast wraps
      // the list around the middle word); it leaves the top when the wheel's progress passes `wrap` and comes in at
      // the bottom
      const d0 = i <= n / 2 ? i : i - n;
      const wrap = (i + n / 2) % n;
      const keys = light(i);
      const slot = `slot${N}`;
      layers.push({
        key: slot, type: 'null', name: `Slot ${N}`, ...child('wheel'),
        rotateZ: r4(d0 * step), rotation: r4(d0 * step),
        ...(wrap > 0 ? { propertyKeyframes: { rotate: track(D, [[0, 0, 'Hold'], [timeAt(wrap), n * step, 'Linear']]) } } : {}),
      }, {
        key: `dot${N}`, type: 'shape', name: `Dot ${N}`, ...child(slot),
        shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4(0.075 * fs), shapeFillColor: P.dot,
        panX: r4(((R - 0.225 * fs) / W) * 100),
        propertyKeyframes: {
          // the radius grows from 1 px (the field's floor) while the dot fades in from nothing
          shapeRadiusPx: by(keys, (a) => (a ? 0.075 * fs : 1)),
          opacity: by(keys, (a) => a),
        },
      }, {
        key: `word${N}`, type: 'text', name: `Word ${N}`, ...child(slot),
        panX: r4(((R + LEFT_MARGIN * W) / W) * 100), panY: r4((-lift / H) * 100),
        textContent: word, textColor: P.inactive, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'px', textFontSize: r4(fs), textAlign: 'left', textNoWrap: true,
        propertyKeyframes: {
          textColor: by(keys, (a) => (a ? P.active : P.inactive)),
          opacity: by(keys, (a) => 0.6 + 0.4 * a),
          translateX: by(keys, (a) => 20 * s * a),
        },
      });
    });
    return { duration: D, layers, warnings };
  },
};
