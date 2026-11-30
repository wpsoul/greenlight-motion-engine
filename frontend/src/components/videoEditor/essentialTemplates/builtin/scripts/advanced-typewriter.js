// Advanced Typewriter (MotionFast `advanced-typewriter`, its look "Prompt beam": lines typed one after another, each
// erased by a light sweep; Inter 600 at 110 px). The field is its words, one line per phrase.
//
// A caret types a line as one eased edge (AE Smooth, a constant rate in px), a warm-to-cool palette glowing INSIDE the
// letters just behind it; the line holds while the caret blinks, then a light sweeps it away letter by letter, and the
// caret glides to where the next line starts. As layers:
//   Line N        one text layer per line (on one track), with Text Animators:
//                   Type    Opacity 0 on a one-letter Ramp Up span riding the caret (the letter under it fades in);
//                   Beam core … Beam cool   the palette as five bands of letters riding behind the caret (and
//                           behind the light while it sweeps): each a Fill in its colour and a soft Glow (the original's
//                           bloom), their Amount the beam's fade in and out;
//                   Erase   Opacity 0 on a Ramp Down span whose ends ride the sweep, so each letter fades out over
//                           0.14 s once the light has passed it;
//   Caret         a null carrying the caret along the typing, the sweep and the glide, with its blink and its grow-in;
//   Caret bar / Caret glow   the rounded bar and its soft white glow.
// The caret and the bands follow the lines' measured letters: measure() asks the host for every line and word in the
// layer's font (each character's place comes from the line's offsets) and the font's ink; without metrics (node
// tools) the widths are estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: 110, lineHeight: 1.25, maxWidth: 84,
  textColor: '#eef1f8', caretColor: '#ffffff',
  cps: 16, startDelay: 0.3, revealSoft: 0.28, hold: 1.2, gap: 0.35, eraseCps: 34, charOut: 0.14,
  caretW: 0.06, caretH: 1.1, caretGlow: 0.35, blinkHz: 1.1,
  beamLen: 4.2, leadLen: 1.6, beamFade: 0.45, tint: 1, bloom: 0.35,
  palette: ['#ffc9a8', '#ffd36e', '#ff6f61', '#b95cff', '#3f7bff'],   // core, warm, hot, violet, cool
};
const AE_SMOOTH = 'AE Smooth';
const SMOOTH = [0.5, 0, 0, 1];   // the sweep's 'smooth' (MotionFast's bezierEase(0.5, 0, 0, 1))
const CARET_GROW = 0.34, CARRY_GLIDE = 0.38, BUSY = 0.32, EPS = 0.001;
const GROW_PIECE = [0.4422, 0.143, 0.5012, 1.0512];   // smootherstep from 0.04/0.34 of the grow to its end (fitted)
const MAX_LINES = 12;

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'textarea', label: 'Lines', default: 'Build a mobile app\nwith a single prompt\nand ship it today', rows: 4, maxLength: 480 },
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

// ── text layout as the editor's text draw makes it (lib.js) ──
/**
 * Lay a text out the way the editor's text draw does (engine/layerMesh.js + textPaint.js): paragraphs split on \n,
 * tokens = a word with its trailing spaces, a row breaks before a token that would pass maxWidth (Infinity = no
 * wrap), each row centred / aligned on its width INCLUDING its trailing spaces.
 *   → { rows: [{ text, width, ink, from, to }], lineHeightPx, height }
 * width = the row as the draw measures it; ink = without trailing spaces (where the last glyph ends); from / to =
 * character offsets into `text` (to excludes the row's trailing spaces; the next row starts after them).
 */
function layoutText(text, font, { maxWidth = Infinity, lineHeight = 1.15, measure = estimateWidth } = {}) {
  const m = (s) => (s ? measure(s, font) : 0);
  const rows = [];
  const src = String(text || '').replace(/\r/g, '');
  let offset = 0;
  for (const line of src.split('\n')) {
    if (!line.trim()) { rows.push({ text: '', width: 0, ink: 0, from: offset, to: offset }); offset += line.length + 1; continue; }
    const tokens = line.match(/\S+\s*/g) || [line];
    const lead = line.length - line.trimStart().length;
    let cur = [], curW = 0, from = offset + lead, pos = offset + lead;
    const push = () => {
      const t = cur.join('');
      const trimmed = t.replace(/\s+$/, '');
      rows.push({ text: t, width: m(t), ink: m(trimmed), from, to: from + trimmed.length });
    };
    for (const tok of tokens) {
      const w = m(tok);
      if (cur.length && curW + w > maxWidth) { push(); cur = [tok]; curW = w; from = pos; } else { cur.push(tok); curW += w; }
      pos += tok.length;
    }
    if (cur.length) push();
    offset += line.length + 1;
  }
  const lineHeightPx = (Number(font.size) || 96) * lineHeight;
  return { rows, lineHeightPx, height: Math.max(lineHeightPx, rows.length * lineHeightPx) };
}

/** A pixel length → the layer pan % (panX: of the frame width, panY: of its height). */
const pct = (px, of) => r4((px / of) * 100);

// ── a sweep over the text (a typing edge, a selection) ───────────────────────────────────────────────────────────

/**
 * The rows of layoutText with the points a sweep over the text's width passes: every word start and the row's end.
 *   → [{ ...row, i, cumW, totalW, points: [{ x (px from the row's left), c (character index in the text), y }] }]
 * y = the share of the whole sweep (the rows' inked widths one after another) at that point.
 */
function sweepRows(rows, measure, font, N) {
  const totalW = rows.reduce((a, r) => a + r.ink, 0) || 1;
  let cumW = 0;
  return rows.map((r, i) => {
    const points = [];
    for (const m of r.text.matchAll(/\S+\s*/g)) points.push({ x: m.index ? measure(r.text.slice(0, m.index), font) : 0, c: r.from + m.index });
    points.push({ x: r.ink, c: i + 1 < rows.length ? rows[i + 1].from : N });
    for (const p of points) p.y = (cumW + p.x) / totalW;
    const out = { ...r, i, cumW, totalW, points };
    cumW += r.ink;
    return out;
  });
}

/** When an eased sweep (curve over t0 → t1) reaches the share y of its way. */
const sweepTime = (curve, t0, t1, y) => (y <= 1e-9 ? t0 : y >= 1 - 1e-9 ? t1 : t0 + subCurve(curve, 0, y).xb * (t1 - t0));

/**
 * Keys along an eased sweep: one at each point (ascending y) when the sweep passes it, value(point); between two
 * points the piece of the curve that joins them (Custom), so the keyed value rides the one sweep exactly at the
 * points and smoothly between them. → [t, value, easing, bezier?] entries for track().
 */
function sweepTrack(points, { curve, t0, t1, value }) {
  return points.map((p, k) => {
    const q = points[k + 1];
    const t = sweepTime(curve, t0, t1, p.y);
    return q && q.y > p.y + 1e-9 ? [t, value(p), 'Custom', subCurve(curve, p.y, q.y).bezier] : [t, value(p), 'Linear'];
  });
}

/**
 * The app's typing, as two Text Animators over one sweep (startKeys: [t, % of the characters typed, …]):
 *   Type   Opacity 0 on a one-letter Ramp Up span (everything after it stays hidden) whose Offset rides the sweep
 *          one letter behind the caret, so the letter being typed fades in at the caret and never past it
 *          (MotionFast wipes inside the letter); a last key lets the final letter finish;
 *   Caret  the Caret effect at the typing edge (Start keyed on the sweep).
 * → { animators, tracks } (aids a1, a2; pids p1, p2): spread the tracks into the layer's propertyKeyframes.
 */
function typingAnimators({ D, N, startKeys, tEnd, caret, tail = 0.1 }) {
  const u = 100 / Math.max(1, N);   // one letter, % of the text
  return {
    animators: [
      { aid: 'a1', name: 'Type', enabled: true, range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 0, end: r4(u), offset: r4(-u), shape: 'rampUp' }, effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }] },
      { aid: 'a2', name: 'Caret', enabled: true, range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 0, end: 100, offset: 0, shape: 'square', smooth: 100 }, effects: [{ pid: 'p2', type: 'caret', enabled: true, style: 'bar', ...caret }] },
    ],
    tracks: {
      'txa:a1:offset': track(D, [...startKeys.map(([t, v, e, b]) => [t, v - u, e, b]), [Math.min(D, tEnd + tail), 100 + u / 2, 'Linear']]),
      'txa:a2:start': track(D, startKeys),
    },
  };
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

// a key whose value equals both neighbours' says nothing
const lean = (keys) => keys.filter((k, i) => i === 0 || i === keys.length - 1 || !(Math.abs(keys[i - 1].value - k.value) < 1e-6 && Math.abs(keys[i + 1].value - k.value) < 1e-6));
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// MotionFast's palette at s (0 = the caret, 1 = the beam's far end): colour and alpha
function paletteAt(s) {
  const stops = [[0, 0, 1], [0.18, 1, 1], [0.4, 2, 1], [0.62, 3, 0.95], [0.82, 4, 0.8], [1, 4, 0]];
  const x = Math.max(0, Math.min(1, s));
  for (let i = 0; i < stops.length - 1; i += 1) {
    const A = stops[i], B = stops[i + 1];
    if (x <= B[0]) {
      const t = (x - A[0]) / (B[0] - A[0]);
      const ca = hexRgb(P.palette[A[1]]), cb = hexRgb(P.palette[B[1]]);
      return { rgb: ca.map((v, j) => lerp(v, cb[j], t)), a: lerp(A[2], B[2], t) };
    }
  }
  return { rgb: hexRgb(P.palette[4]), a: 0 };
}

// MotionFast's lines (splitLines): trimmed, blank lines dropped
const linesOf = (settings) => String(settings.text ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const fontOf = (frame) => ({ family: P.fontFamily, size: 110 * (Math.min(frame.W, frame.H) / 1080), weight: P.fontWeight });
// every line (a character's place is its offset), every word with its trailing space (the wrap) and the font's ink
const wantsOf = (lines, font) => [['Hxg', font], ...lines.slice(0, MAX_LINES).flatMap((l) => [l, ...(l.match(/\S+\s*/g) || [])]).map((t) => [t, font])];

export default {
  id: 'advanced-typewriter',
  name: 'Advanced Typewriter',
  category: 'Typography',
  v: 1,
  fields,
  measure({ settings, frame }) {
    return requestsFor(wantsOf(linesOf(settings), fontOf(frame)));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const all = linesOf(settings);
    const texts = all.slice(0, MAX_LINES);
    if (!texts.length) return { duration: 1, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No text.'] };
    const font = fontOf(frame);
    const { measure, est } = measurerFor(metrics, wantsOf(texts, font));
    const px = font.size;
    const maxW = W * (P.maxWidth / 100);
    const lineH = px * P.lineHeight;
    const soft = px * P.revealSoft;
    const trail = P.beamLen * px;
    const textRgb = hexRgb(P.textColor);
    // MotionFast centres the ink of 'Hxg' on each row's middle; the text draw centres the font box
    const ink = measure.ink('Hxg', font) || { ascent: 0.75 * px, descent: 0.2 * px };
    const baseDrop = (ink.ascent - ink.descent) / 2 - (baselineInRow(measure, font, lineH) - lineH / 2);

    // ── MotionFast's timeline for the default look (wipe typing: a constant rate, no humanize) ──
    let T = P.startDelay;
    const phrases = texts.map((text, pi) => {
      const N = [...text].length;
      // a character boundary (code points) → its place in the text (UTF-16), and back
      const cpTo16 = [0];
      for (const ch of text) cpTo16.push(cpTo16[cpTo16.length - 1] + ch.length);
      const cp = (i) => Array.from(text.slice(0, i)).length;
      const typeStart = T, typeEnd = T + N / P.cps;
      const sweepFrom = typeEnd + P.hold, sweep = N / P.eraseCps;
      const eraseEnd = sweepFrom + sweep + P.charOut;
      T = eraseEnd + P.gap;
      // the rows as the text layer wraps them, and where they sit (centred on their width, the block on the frame)
      const laid = layoutText(text, font, { maxWidth: maxW, lineHeight: P.lineHeight, measure });
      // MotionFast centres a row on its ink; the text draw on its width with the trailing space (a wrapped row):
      // the Row align animator moves the first of two rows back by half that space
      const rows = laid.rows.map((r, i) => ({ ...r, left: W / 2 - r.ink / 2, cy: H / 2 + (i - (laid.rows.length - 1) / 2) * lineH }));
      return { pi, text, N, cpTo16, cp, typeStart, typeEnd, sweepFrom, sweep, eraseEnd, end: T, rows };
    });
    const D = r4(T);

    // a character boundary k (0…N) of a phrase → where the caret stands: { x, y, row }
    const at = (ph, k) => {
      const ku = ph.cpTo16[Math.min(k, ph.N)];
      let r = ph.rows.findIndex((row, i) => ku < (ph.rows[i + 1] ? ph.rows[i + 1].from : Infinity));
      if (r < 0) r = ph.rows.length - 1;
      const row = ph.rows[r];
      const upto = Math.min(ku, row.to);
      return { x: row.left + measure(ph.text.slice(row.from, upto), font), y: row.cy, row: r };
    };

    // ── the caret's path, as [t, x, y] keys with their curves ──
    const cx = [], cy = [];
    const start0 = at(phrases[0], 0);
    cx.push([0, start0.x, 'Linear']); cy.push([0, start0.y, 'Hold']);
    const typingKeys = (ph) => {
      // one AE Smooth edge over the typed width; a row change is a jump (Hold a hair before)
      const total = ph.rows.reduce((a, r) => a + r.ink, 0) || 1;
      let cum = 0;
      ph.rows.forEach((row, i) => {
        const y0 = cum / total, y1 = (cum + row.ink) / total;
        const piece = subCurve(CURVE[AE_SMOOTH], y0, y1);
        const t0 = ph.typeStart + piece.xa * (ph.typeEnd - ph.typeStart), t1 = ph.typeStart + piece.xb * (ph.typeEnd - ph.typeStart);
        if (i > 0) { cx.push([t0 - EPS, cx[cx.length - 1][1], 'Hold']); cy.push([t0 - EPS, cy[cy.length - 1][1], 'Hold']); }
        cx.push([t0, row.left, 'Custom', piece.bezier]); cy.push([t0, row.cy, 'Hold']);
        cx.push([t1, row.left + row.ink, 'Linear']); cy.push([t1, row.cy, 'Hold']);
        cum += row.ink;
      });
    };
    const sweepKeys = (ph) => {
      // the light's index n·smooth(u) over the characters: at each boundary k the caret is at k's left
      for (let k = 0; k <= ph.N; k += 1) {
        const piece = subCurve(SMOOTH, k / ph.N, Math.min(1, (k + 1) / ph.N));
        const t = ph.sweepFrom + (k === 0 ? 0 : subCurve(SMOOTH, 0, k / ph.N).xb) * ph.sweep;
        const p = k === ph.N ? (() => { const r = ph.rows[ph.rows.length - 1]; return { x: r.left + r.ink, y: r.cy }; })() : at(ph, k);
        const prevY = cy[cy.length - 1][1];
        if (Math.abs(prevY - p.y) > 0.5) { cx.push([t - EPS, cx[cx.length - 1][1], 'Hold']); cy.push([t - EPS, prevY, 'Hold']); }
        if (k < ph.N) { cx.push([t, p.x, 'Custom', piece.bezier]); cy.push([t, p.y, 'Hold']); } else { cx.push([t, p.x, 'Linear']); cy.push([t, p.y, 'Hold']); }
      }
    };
    phrases.forEach((ph, i) => {
      typingKeys(ph);
      // hold at the end; the light sweeps from the start of the line (the caret jumps back with it)
      cx.push([ph.sweepFrom - EPS, cx[cx.length - 1][1], 'Hold']); cy.push([ph.sweepFrom - EPS, cy[cy.length - 1][1], 'Hold']);
      sweepKeys(ph);
      const next = phrases[i + 1];
      if (next) {
        // glide to the next line's start: ease out cubic over min(0.38, the gap); the row switches half way
        const dur = Math.min(CARRY_GLIDE, next.typeStart - ph.eraseEnd);
        const dest = at(next, 0);
        const half = subCurve(CUBIC_OUT, 0, 0.5);
        cx.push([ph.eraseEnd, cx[cx.length - 1][1], 'Custom', CUBIC_OUT]);
        cx.push([ph.eraseEnd + dur, dest.x, 'Linear']);
        cy.push([ph.eraseEnd + dur * half.xb, dest.y, 'Hold']);
      }
    });

    // ── the caret's visibility: grow-in, solid while busy, MotionFast's blink otherwise ──
    const vis = [[0, 0.12 + 0.88 * 0.0135, 'Custom', GROW_PIECE], [P.startDelay, 1, 'Hold']];
    const blink = (anchor, from, to) => {
      // visible while ((t − anchor) × Hz) mod 1 < 0.55
      const per = 1 / P.blinkHz;
      let k = Math.floor((from - anchor) / per);
      for (; anchor + k * per < to; k += 1) {
        const on = anchor + k * per, off = on + 0.55 * per;
        if (off > from && off < to) vis.push([off, 0, 'Hold']);
        if (on + per > from && on + per < to) vis.push([on + per, 1, 'Hold']);
      }
    };
    phrases.forEach((ph, i) => {
      const anchor = ph.typeEnd - 1 / P.cps + BUSY;   // the last keystroke + the busy time
      blink(anchor, ph.typeEnd + BUSY, ph.sweepFrom);
      vis.push([ph.sweepFrom, 1, 'Hold']);
      if (!phrases[i + 1]) blink(anchor, ph.eraseEnd, D);
    });
    vis.sort((a, b) => a[0] - b[0]);
    const bw = Math.max(2, px * P.caretW), bh = px * P.caretH;

    // ── the beam: the palette as five bands of letters behind the caret (ahead of it during the sweep), each a Fill
    // in its colour mixed by MotionFast's weight there (1 − smoothstep(0.55, 1, s)) × the palette's alpha, with a Glow
    // in the same colour (the original's bloom of the tinted letters). Text Animators take 6 gradient colours at most,
    // spread over the whole line: too coarse for a palette 4.2 em long, so the bands are Fills.
    const STOP_S = [0, 0.18, 0.4, 0.62, 0.82];
    const bandsOf = (len) => STOP_S.map((s0, k) => {
      const lo = k === 0 ? 0 : (STOP_S[k - 1] + s0) / 2, hi = k + 1 < STOP_S.length ? (s0 + STOP_S[k + 1]) / 2 : 0.96;
      const sc = (lo + hi) / 2;
      const w = 1 - smoothstep(0.55, 1, sc);
      const c = paletteAt(sc);
      return { lo: lo * len, hi: hi * len, color: hex(paletteAt(s0).rgb), mix: Math.max(0, Math.min(1, w * P.tint * c.a)) * 100 };
    });
    const trailBands = bandsOf(trail);
    const BAND_NAMES = ['Beam core', 'Beam warm', 'Beam hot', 'Beam violet', 'Beam cool'];

    const layers = [];
    phrases.forEach((ph) => {
      const L = ph.eraseEnd - ph.typeStart;
      const lt = (t) => t - ph.typeStart;             // the layer's own clock
      // the character coordinate (0…N, fractional) at x px on the line (single-row lines; a wrapped line takes its
      // caret's row by distance along the rows)
      const bounds = Array.from({ length: ph.N + 1 }, (_, k) => at(ph, k).x + (at(ph, k).row ? 1e6 * at(ph, k).row : 0));
      const charAt = (x) => {
        if (x <= bounds[0]) return (x - bounds[0]) / 50;
        for (let k = 0; k < ph.N; k += 1) if (x <= bounds[k + 1]) return k + (x - bounds[k]) / Math.max(1e-6, bounds[k + 1] - bounds[k]);
        return ph.N + (x - bounds[ph.N]) / 50;
      };
      // Type: the edge over the characters on the typing's sweep (keys at every word start and row end)
      const swept = sweepRows(ph.rows, measure, font, ph.text.length);
      const points = swept.flatMap((r) => r.points);
      const typed = sweepTrack(points, { curve: CURVE[AE_SMOOTH], t0: lt(ph.typeStart), t1: lt(ph.typeEnd), value: (p) => (ph.cp(p.c) / ph.N) * 100 });
      const u = 100 / ph.N;
      // the edge's x at the typing's keys (word starts), and at the sweep's word starts (the light's index on Smooth)
      const typedX = sweepTrack(points, { curve: CURVE[AE_SMOOTH], t0: lt(ph.typeStart), t1: lt(ph.typeEnd), value: (p) => bounds[Math.min(ph.N, ph.cp(p.c))] });
      const wordStarts = [0, ...[...ph.text.matchAll(/ \S/g)].map((m) => ph.cp(m.index + 1)), ph.N];
      const sweptX = wordStarts.map((c, j) => {
        const y = c / ph.N, ny = j + 1 < wordStarts.length ? wordStarts[j + 1] / ph.N : null;
        const t = lt(ph.sweepFrom) + (y <= 0 ? 0 : subCurve(SMOOTH, 0, y).xb) * ph.sweep;
        return ny != null ? [t, bounds[c], 'Custom', subCurve(SMOOTH, y, ny).bezier] : [t, bounds[c], 'Linear'];
      });
      // the beam's envelope: in over 0.22 s, out over 0.45 s
      const envKeys = [
        [0, 0, 'Smooth'], [0.22, 100, 'Hold'], [lt(ph.typeEnd) + 0.1, 100, 'Smooth'], [lt(ph.typeEnd) + 0.1 + P.beamFade, 0, 'Hold'],
        [lt(ph.sweepFrom), 0, 'Smooth'], [lt(ph.sweepFrom) + 0.22, 100, 'Hold'], [Math.min(L, lt(ph.sweepFrom + ph.sweep) + 0.1), 100, 'Linear'],
      ].sort((a, b) => a[0] - b[0]);
      // Erase: the dying edge = the light's index − ½ (a letter starts fading once the light is past it) and the gone
      // edge the same 0.14 s later
      const sweepEdge = (delay) => [[lt(ph.sweepFrom + delay), -0.5 - (delay ? 0.001 : 0), 'Custom', SMOOTH], [lt(ph.sweepFrom + ph.sweep + delay), ph.N - 0.5 - (delay ? 0.001 : 0), 'Linear']];
      layers.push({
        key: `line${ph.pi + 1}`, type: 'text', name: `Line ${ph.pi + 1}`, track: 'lines', freeStart: r4(ph.typeStart), trimEnd: r4(L),
        panY: r4((baseDrop / H) * 100),
        textContent: ph.text, textColor: P.textColor, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
        textFontSizeUnit: 'px', textFontSize: r4(px), textLineHeight: P.lineHeight, textAlign: 'center',
        textWidthUnit: 'px', textWidthPx: r4(maxW),
        textAnimators: [
          {
            aid: 'a1', name: 'Type', enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 0, end: r4(u), offset: r4(-u), shape: 'rampUp' },
            effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }],
          },
          // hard band edges (a letter takes the band its centre is in; a soft edge let the nearer band wash over the next)
          ...trailBands.map((b, k) => ({ b, k })).reverse().map(({ b, k }) => ({
            aid: `b${k}`, name: BAND_NAMES[k], enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 0, end: 0, offset: 0, shape: 'square', smooth: 0 },
            effects: [
              { pid: `f${k}`, type: 'fill', enabled: true, color: b.color, mix: r4(b.mix) },
              { pid: `g${k}`, type: 'glow', enabled: true, color: b.color, size: r4(px * 0.11), strength: r4(P.bloom * 35 * (b.mix / 100)) },
            ],
          })),
          ...(ph.rows.length === 2 && ph.rows[0].width - ph.rows[0].ink > 0.5 ? [{
            aid: 'a5', name: 'Row align', enabled: true,
            range: { drive: 'range', basedOn: 'lines', units: 'index', start: 0, end: 1, offset: 0, shape: 'square', smooth: 0 },
            effects: [{ pid: 'p5', type: 'position', enabled: true, x: r4((ph.rows[0].width - ph.rows[0].ink) / 2), y: 0, z: 0 }],
          }] : []),
          {
            aid: 'a4', name: 'Erase', enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'index', start: -1.5, end: -0.5, offset: 0, shape: 'rampDown' },
            effects: [{ pid: 'p4', type: 'opacity', enabled: true, opacity: 0 }],
          },
        ],
        propertyKeyframes: {
          'txa:a1:offset': track(L, [...typed.map(([t, v, e, b]) => [t, v - u, e, b]), [Math.min(L, lt(ph.typeEnd) + 0.1), 100 + u / 2, 'Linear']]),
          // the bands ride the caret: behind it while typing, and behind the light while it sweeps (the letters being
          // erased carry the trail's colours as they fade; MotionFast's 1.6 em lead ahead of the light is narrower than
          // a letter per band, so the five bands go to the trail, which is what reads). Their ends are the
          // characters at the band's px distances from the edge (the line's real letter widths), keyed where the
          // edge passes each word start, on the typing's (or the sweep's) curve between
          ...Object.fromEntries(trailBands.flatMap((b, k) => {
            const ends = (lo, hi, sign) => {
              const startK = [], endK = [];
              const add = (t, x, e, bz) => {
                const c1 = charAt(x - sign * (sign > 0 ? hi : lo)), c2 = charAt(x - sign * (sign > 0 ? lo : hi));
                startK.push([t, Math.max(0, c1) * u, e, bz]); endK.push([t, Math.max(0, c2) * u, e, bz]);
              };
              return { startK, endK, add };
            };
            const tr = ends(b.lo, b.hi, 1), ld = ends(b.lo, b.hi, 1);
            typedX.forEach(([t, x, e, bz]) => tr.add(t, x, e, bz));
            sweptX.forEach(([t, x, e, bz]) => ld.add(t, x, e, bz));
            return [
              [`txa:b${k}:start`, track(L, [...tr.startK, [lt(ph.sweepFrom) - EPS, tr.startK[tr.startK.length - 1][1], 'Hold'], ...ld.startK])],
              [`txa:b${k}:end`, track(L, [...tr.endK, [lt(ph.sweepFrom) - EPS, tr.endK[tr.endK.length - 1][1], 'Hold'], ...ld.endK])],
              [`txa:b${k}:amount`, track(L, envKeys)],
            ];
          })),
          'txa:a4:start': track(L, [[0, -1.501, 'Hold'], ...sweepEdge(P.charOut)]),
          'txa:a4:end': track(L, [[0, -0.5, 'Hold'], ...sweepEdge(0)]),
        },
      });
    });
    layers.push({
      key: 'caret', type: 'null', name: 'Caret',
      propertyKeyframes: {
        translateX: track(D, cx.map(([t, v, e, b]) => [t, v - W / 2 - 0.2 * bw + bw / 2, e, b])),
        translateY: lean(track(D, cy.map(([t, v, e]) => [t, v - H / 2, e]))),
      },
    }, {
      key: 'caretGlow', type: 'shape', name: 'Caret glow', keyframeParenting: { parentItemId: 'caret', type: 'additive' },
      shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(px * 0.8), shapeHeightPx: r4(bh * 1.4), shapeFillColor: 'rgba(255,255,255,0)',
      shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: `radial-gradient(ellipse, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0) ${r4(100 / Math.SQRT2)}%, rgba(255,255,255,0) 100%)` },
      propertyKeyframes: {
        translateX: track(D, [[0, 0.2 * bw - bw / 2, 'Linear']]),
        opacity: track(D, vis.map(([t, v, e, b]) => [t, v * P.caretGlow * 0.7, e, b])),
        scaleY: track(D, [[0, 0.1, 'Custom', GROW_PIECE], [P.startDelay, 1, 'Linear']]),
      },
    }, {
      key: 'caretBar', type: 'shape', name: 'Caret bar', keyframeParenting: { parentItemId: 'caret', type: 'additive' },
      shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(bw), shapeHeightPx: r4(bh), borderRadius: r4(bw / 2), shapeFillColor: P.caretColor,
      propertyKeyframes: {
        opacity: track(D, vis),
        scaleY: track(D, [[0, 0.1, 'Custom', GROW_PIECE], [P.startDelay, 1, 'Linear']]),
      },
    });
    const warnings = [];
    if (all.length > MAX_LINES) warnings.push(`Advanced Typewriter types the first ${MAX_LINES} lines.`);
    if (est.n) warnings.push('No text metrics from the host: the caret follows estimated widths.');
    return { duration: D, layers, warnings };
  },
};
