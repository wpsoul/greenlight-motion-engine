// 3D List Rotator (MotionFast `list-rotator`, its look: one step per 1.2 s on its Smooth curve, blur 5, the arrow on).
// The field is its words, one per line.
//
// A drum of words turns one line per beat: the line in the middle is big and sharp, the others ride up and down a
// half circle (radius 35 % of the frame's short side), shrinking, fading and blurring with their distance; an arrow
// pops in from the left of the middle line. As layers, one text layer per word ("→ Word": the arrow is the line's
// first character):
//   Word N   its place on the drum keyed at every beat (Position Y on the circle, Scale 1 − 8 % per line down to
//            75 %, Opacity, Blur 5 px per line), each beat on MotionFast's Smooth curve, cut where the original's
//            rules change (the opacity jumps at half a line, its floor 0.08 from 2.3 lines, the scale's floor at
//            3.125 lines) and at half a beat on the circle. A word that passes the back of the drum jumps from the
//            top to the bottom there (a Hold key), as the original's list wraps;
//            Text Animator "Arrow" (the first character): Opacity 0 and Position X −40 px, its Amount keyed: shown
//            from the moment the line is nearer the middle than half a line, hidden at the start of the beat that
//            takes it away, popped back in (Back Out) while it leaves; "Arrow place" puts the arrow 0.7 em before
//            the word as the original draws it.
// The word stays centred whatever it says (the layer is shifted by the arrow's width, not the word's): measure()
// asks the host for the arrow and the font box; without metrics (node tools) they are estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = { speed: 1.2, blurStrength: 5, fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: 100, color: '#ffffff' };
const SMOOTH = [0.5, 0, 0, 1];   // MotionFast's 'smooth' (mtl.js)
// the arrow's pop against time: backOut((smooth − 0.1) / 0.4) from smooth 0.1 to 0.5 of the beat (fitted, within 3.7 %)
const POP = [0.3051, 0.7051, 0.5, 1.3049];
const EPS = 0.001;               // a jump: the key before it holds until a hair before
// Blur keys are the original's px. The layer Blur draws a slightly crisper edge than the canvas blur(px) at these sizes
// (the lines one off the middle: edge σ ≈ 3.1 px against 4.7 px); × 1.5 matched the edge but dimmed and grained the
// strokes (a 48-tap kernel), so it stays 1:1
const ARROW = '→ ';
const MAX_WORDS = 40;

// the original's look at `o` lines from the middle (listRotator.js itemState)
const opacityAt = (d) => (d < 0.5 ? 1 - 0.8 * d : Math.max(0.08, 1 - 0.4 * d));
const scaleAt = (d) => Math.max(0.75, 1 - 0.08 * d);
const OPACITY_FLOOR = 2.3, SCALE_FLOOR = 3.125;   // the distances (lines) where those reach their floors

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  {
    key: 'words', type: 'textarea', label: 'Words', rows: 5, maxLength: 800,
    default: 'Connection\nGeneration\nAnimation\nInteractions\nDynamic\nCreative\nMotion\nDesign\nExperience\nInterface\nTechnology\nInnovation',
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

const FONT = { family: P.fontFamily, size: P.fontSize, weight: P.fontWeight };
// MotionFast's list (splitLines): one word per line, trimmed, blank lines dropped
const wordsOf = (settings) => String(settings.words ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const WANTS = [[ARROW, FONT], [ARROW.trim(), FONT]];

export default {
  id: 'list-rotator',
  name: '3D List Rotator',
  category: 'Typography',
  v: 1,
  fields,
  measure() {
    return requestsFor(WANTS);
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const all = wordsOf(settings);
    const words = all.slice(0, MAX_WORDS);
    const warnings = all.length > MAX_WORDS ? [`3D List Rotator turns the first ${MAX_WORDS} words.`] : [];
    if (!words.length) return { duration: P.speed, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No words.'] };
    const { measure, est } = measurerFor(metrics, WANTS);
    const n = words.length;
    const T = P.speed;
    const D = r4(n * T);
    const R = Math.min(W, H) * 0.35;
    const fs = P.fontSize;   // the original draws in absolute px
    const font = FONT;
    const lift = middleShift(measure, font);            // MotionFast draws on the em box's middle
    const pw = measure(ARROW, font);                    // the arrow and its space before every word
    const aw = measure(ARROW.trim(), font);
    const place = pw - aw / 2 - 0.7 * fs;               // how far right of where the line puts it the original draws the arrow
    if (est.n) warnings.push('No text metrics from the host: the arrow is placed by an estimated width.');
    // the beat's time at `u` of its Smooth progress
    const at = (k, u) => k * T + (u <= 0 ? 0 : u >= 1 ? T : subCurve(SMOOTH, 0, u).xb * T);
    const wrapOff = (o) => { let v = o; while (v > n / 2) v -= n; while (v < -n / 2) v += n; return v; };

    // keys for one word: every beat from line a to a − 1 (wrapped), cut where the value's rule changes (`rules`: the
    // distances in lines) and, for a curve (`half`), at half a beat; value(o) of the line offset o; a value that
    // differs either side of a cut is a jump (Hold a hair before). With an odd count a word passes the back of the
    // drum inside a beat (half way through it): a cut there too, and the rules' cuts on either side of it
    const keysOf = (i, value, rules = [], half = false) => {
      const out = [];
      let last = null;   // the previous piece's end: [t, v]
      const val = (o) => value(wrapOff(o));
      for (let k = 0; k < n; k += 1) {
        const raw = wrapOff(i - k);
        const a = raw === -n / 2 ? n / 2 : raw;          // past the back of the drum: on to the bottom
        const wrapU = n % 2 === 1 && a - 1 < -n / 2 ? a + n / 2 : null;
        const cuts = new Set(half ? [0, 0.5, 1] : [0, 1]);
        if (wrapU !== null) cuts.add(wrapU);
        for (const d of rules) {
          for (const o of [d, -d]) {
            const u = a - o;
            if (u > 1e-6 && u < 1 - 1e-6 && (wrapU === null || u < wrapU)) cuts.add(u);
            if (wrapU !== null) { const v = a + n - o; if (v > wrapU + 1e-6 && v < 1 - 1e-6) cuts.add(v); }
          }
        }
        const us = [...cuts].sort((x, y) => x - y);
        for (let j = 0; j + 1 < us.length; j += 1) {
          const u0 = us[j], u1 = us[j + 1];
          const v0 = val(a - u0 - 1e-7), v1 = val(a - u1 + 1e-7);
          const t0 = at(k, u0);
          if (last && Math.abs(last[1] - v0) > 1e-3) out.push([last[0] - EPS, last[1], 'Hold']);
          out.push([t0, v0, 'Custom', subCurve(SMOOTH, u0, u1).bezier]);
          last = [at(k, u1), v1];
        }
      }
      out.push([last[0], last[1], 'Linear']);
      // a key between two of the same value on a flat stretch says nothing
      return out.filter((e, j) => j === 0 || j === out.length - 1 || !(Math.abs(out[j - 1][1] - e[1]) < 1e-6 && Math.abs(out[j + 1][1] - e[1]) < 1e-6 && out[j - 1][2] !== 'Hold'));
    };

    // the arrow (Amount: 100 hidden, 0 shown) on word i: shown from half a beat before it reaches the middle, gone at
    // the start of the beat that takes it away, popped back in over that beat's 0.1 → 0.5 of its Smooth progress
    const arrowKeys = (i) => {
      const out = [];
      const pop = (k) => [[at(k, 0.1), 100, 'Custom', POP], [at(k, 0.5) - EPS, 0, 'Hold'], [at(k, 0.5), 100, 'Hold']];
      if (i === 0) {
        out.push([0, 100, 'Hold'], ...pop(0), [at(n - 1, 0.5), 0, 'Linear'], [D, 0, 'Linear']);
      } else {
        out.push([0, 100, 'Hold'], [at(i - 1, 0.5), 0, 'Hold'], [at(i, 0) - EPS, 100, 'Hold'], ...pop(i), [D, 100, 'Linear']);
      }
      return out;
    };

    const layers = words.map((word, i) => {
      const y = (o) => R * Math.sin(o * (Math.PI / 10));
      return {
        key: `word${i + 1}`, type: 'text', name: `Word ${i + 1}`,
        // the word's centre on the frame's centre: the line is shifted by the arrow, and the layer turns and scales
        // about its own centre, so Position follows the scale to keep the word's middle where the original's is
        panX: r4((-pw / 2 / W) * 100), panY: r4((-lift / H) * 100),
        textContent: `${ARROW}${word}`, textColor: P.color, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'px', textFontSize: fs, textAlign: 'center', textNoWrap: true,
        textAnimators: [
          {
            aid: 'a1', name: 'Arrow', enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'index', start: 0, end: 1, offset: 0, shape: 'square', smooth: 100 },
            effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }, { pid: 'p2', type: 'position', enabled: true, x: -40, y: 0, z: 0 }],
          },
          {
            aid: 'a2', name: 'Arrow place', enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'index', start: 0, end: 1, offset: 0, shape: 'square', smooth: 100 },
            effects: [{ pid: 'p3', type: 'position', enabled: true, x: r4(place), y: 0, z: 0 }],
          },
        ],
        propertyKeyframes: {
          translateX: track(D, keysOf(i, (o) => ((1 - scaleAt(Math.abs(o))) * pw) / 2, [SCALE_FLOOR])),
          translateY: track(D, keysOf(i, (o) => y(o) + (1 - scaleAt(Math.abs(o))) * lift, [SCALE_FLOOR], true)),
          scale: track(D, keysOf(i, (o) => scaleAt(Math.abs(o)), [SCALE_FLOOR])),
          opacity: track(D, keysOf(i, (o) => opacityAt(Math.abs(o)), [0.5, OPACITY_FLOOR])),
          blur: track(D, keysOf(i, (o) => Math.min(40, Math.abs(o) * P.blurStrength))),
          'txa:a1:amount': track(D, arrowKeys(i)),
        },
      };
    });
    return { duration: D, layers, warnings };
  },
};
