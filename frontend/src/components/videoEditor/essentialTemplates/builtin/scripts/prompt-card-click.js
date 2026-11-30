// Prompt Card Click (MotionFast `prompt-card-click`, its look: the placeholder logo mark, an 80 %-wide #141414 card,
// Helvetica Neue 700 at 143 px, the cursor from the bottom right, no status after the click). The field is its prompt.
//
// A dark prompt card: a logo pops in top-left, the prompt types itself while the card grows a row at a time, then a
// pointing hand slides in and clicks the send button: the button sinks under a mint bloom and springs back. As layers:
//   Card group           a null at the frame's centre: the entrance (scale 0.955 → 1 on AE In); everything hangs off it.
//   Top left / Bottom left / Bottom right   nulls riding the card's corners (the card grows from its centre).
//   Card                 a rounded rectangle (#141414, hairline border, soft drop shadow), its height keyed: one
//                        AE Smooth leg (0.3 s) per new row, each from where the last had got to.
//   Card matte           the same rectangle, the track matte that keeps the bloom inside the card.
//   Logo pivot / Logo    the logo picture (replace it with yours) popping in from 72 % about its left edge.
//   Prompt               the text, typed a letter at a time (a Time-drive Opacity animator).
//   Plus                 the "+" button (picture).
//   Bloom                a mint radial glow behind the send button at the click, growing and fading, cut to the card
//                        (on the whole clip, invisible until the click: it keeps the card matte hidden).
//   Send / Send button / Arrow   a null carrying the press (scale 1 → 0.62 on AE In, back on Back Out), the white
//                        circle (its fill flushing mint with the press) and the arrow (fading under the press).
//   Pointer / Hand       a null at the fingertip (the slide in on AE In, the dip with the press) and the hand picture.
// The card's rows and the type size that fits it follow the prompt's measured words: measure() asks the host for the
// prompt and its words (a smaller type size scales those widths); without metrics (node tools) the widths are
// estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  logoHeight: 92, cardWidth: 80, cardColor: '#141414', textColor: '#ffffff',
  accentColor: '#33efab', fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif', fontWeight: 700, fontSize: 143,
  letterSpacing: -1.5, typeSeconds: 1.5, holdSeconds: 0.55, endSeconds: 1.3,
};
// MotionFast's geometry (1080-tall reference px, × cs) and timing (s)
const REF_CARD_W = 1536, PAD_X = 78, PAD_TOP = 76, PAD_BOTTOM = 62, CARD_R = 72, LOGO_GAP = 108, TEXT_GAP = 112;
const SEND_R = 68, PLUS_R = 64, LINE_RATIO = 1.06, BASE_IN_BOX = 0.78, CURSOR_H = 158;
const CARD_IN_DUR = 0.55, LOGO_DELAY = 0.14, LOGO_DUR = 0.55, TYPE_START = 0.42, GROW_DUR = 0.3, CURSOR_TRAVEL = 0.8;
const PRESS_DUR = 0.16, RELEASE_DUR = 0.36, BLOOM_DUR = 0.85;
const AE_IN = 'AE In (arrive)', AE_SMOOTH = 'AE Smooth';
// The logo's pop, lerp(0.72, 1, backOut(aeSmooth(u), 1.2)), as two Custom keys split at its overshoot (fitted: within
// 0.7 % of the scale): it peaks at 1.0529 of the way, 57.3 % into the pop
const POP_PEAK_U = 0.573, POP_PEAK = 1.0529;
const POP_RISE = [0.7, -0.082, 0.818, 0.918], POP_SETTLE = [0.1125, 0.4768, 0.2518, 1.0938];

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'typeText', type: 'textarea', label: 'Prompt Text', default: 'Hey Dash, design something cool', rows: 3, maxLength: 200 },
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

const BACK_OUT = backOutCurve();   // MotionFast's backOut(t) (c = 1.70158), exactly
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgba = (c, a) => `rgba(${c.join(',')},${a})`;
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;

// the pointing hand (MotionFast's line-art icon in a 36 × 36 box; the fingertip at 14.5, 2)
const HAND_OUTER = 'M30.74 15.19a13.66 13.66 0 0 0-6.87-3.83 26 26 0 0 0-5.87-.78v-5.3A3.4 3.4 0 0 0 14.5 2 3.4 3.4 0 0 0 11 5.28v10L9.4 13.7a3.77 3.77 0 0 0-5.28 0A3.67 3.67 0 0 0 3 16.33a3.6 3.6 0 0 0 1 2.56l4.66 5.52a11.5 11.5 0 0 0 1.43 4 10.1 10.1 0 0 0 2 2.54v1.92a1.07 1.07 0 0 0 1 1.08H27a1.07 1.07 0 0 0 1-1.08v-2.7a12.8 12.8 0 0 0 3-8.36v-6a1 1 0 0 0-.26-.62Z';
const HAND_INNER = 'M29 21.86a10.72 10.72 0 0 1-2.6 7.26 1.1 1.1 0 0 0-.4.72V32H14.14v-1.48a1 1 0 0 0-.44-.83 7.3 7.3 0 0 1-1.82-2.23 9.1 9.1 0 0 1-1.2-3.52 1 1 0 0 0-.23-.59l-4.92-5.82a1.7 1.7 0 0 1 0-2.42 1.76 1.76 0 0 1 2.47 0l3 3v3.14l2-1V5.28A1.42 1.42 0 0 1 14.5 4 1.42 1.42 0 0 1 16 5.28v11.8l2 .43v-4.92a24 24 0 0 1 2.51.18V18l1.6.35V13c.41.08.83.17 1.26.28a15 15 0 0 1 1.53.49v5.15l1.6.35V14.5a11 11 0 0 1 2.5 1.73Z';

// the prompt on one line (spaces collapsed, as MotionFast types it)
const textOf = (settings) => String(settings.typeText ?? '').replace(/\s+/g, ' ').trim();
const geometryOf = (frame) => {
  const s = frame.H / 1080;
  const cardW = Math.max(260 * s, Math.round(frame.W * (P.cardWidth / 100)));
  const cs = Math.min(s, cardW / REF_CARD_W);   // one factor for everything in the card
  return { s, cardW, cs };
};
const fontAt = (fontSize) => ({ family: P.fontFamily, size: fontSize, weight: P.fontWeight, letterSpacing: fontSize * (P.letterSpacing / 100) });
// at the type's own size (a smaller size scales them): the prompt (its rows are parts of it) and its words with their
// trailing space (what the wrap measures)
const wantsOf = (text, frame) => { const f = fontAt(P.fontSize * geometryOf(frame).cs); return [text, ...(text.match(/\S+\s*/g) || [])].map((t) => [t, f]); };

export default {
  id: 'prompt-card-click',
  name: 'Prompt Card Click',
  category: 'UI Animation',
  v: 1,
  fields,
  measure({ settings, frame }) {
    return requestsFor(wantsOf(textOf(settings), frame));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const text = textOf(settings);
    const { measure, est } = measurerFor(metrics, wantsOf(text, frame));
    const { s, cardW, cs } = geometryOf(frame);
    const accent = hexRgb(P.accentColor);
    const padX = PAD_X * cs, padTop = PAD_TOP * cs, padBottom = PAD_BOTTOM * cs;
    const logoH = P.logoHeight * cs, logoGap = LOGO_GAP * cs;
    const sendR = SEND_R * cs, plusR = PLUS_R * cs, ctrlH = 2 * sendR, textGap = TEXT_GAP * cs;
    const innerW = Math.max(40, cardW - 2 * padX);
    const maxH = H * 0.92;
    // the Text Animator counts characters (code points)
    const cp = (i) => Array.from(text.slice(0, i)).length;
    const N = cp(text.length);
    const typeDur = P.typeSeconds;
    const typeEnd = TYPE_START + typeDur, clickT = typeEnd + P.holdSeconds;
    const D = r4(clickT + Math.max(P.endSeconds, PRESS_DUR + RELEASE_DUR));

    // the type: MotionFast's size, shrunk until the card fits 92 % of the height; rows as the text layer wraps them
    let fontSize = P.fontSize * cs, lineH = 0, laid = null, font = null;
    for (;;) {
      font = fontAt(fontSize);
      lineH = fontSize * LINE_RATIO;
      laid = layoutText(text, font, { maxWidth: innerW, lineHeight: LINE_RATIO, measure });
      const h = padTop + logoH + logoGap + laid.rows.length * lineH + textGap + ctrlH + padBottom;
      if (h <= maxH || fontSize <= 22 * cs) break;
      fontSize -= Math.max(1, 3 * cs);
    }
    const rows = laid.rows.length;
    const heightFor = (n) => padTop + logoH + logoGap + Math.max(1, n) * lineH + textGap + ctrlH + padBottom;
    // a leg each time the typing reaches a new row
    const legs = [];
    let prev = 1;
    for (let k = 1; k <= N; k += 1) {
      const n = Math.max(1, laid.rows.filter((r) => cp(r.from) <= k - 1).length);
      if (n !== prev) { legs.push({ t: TYPE_START + (typeDur * (k - 1)) / N, to: heightFor(n) }); prev = n; }
    }
    const hTrack = legs.length ? chainedTweens(legs, { from: heightFor(1), curve: CURVE[AE_SMOOTH], dur: GROW_DUR }) : [[0, heightFor(1), 'Linear']];
    const half = (sign) => track(D, hTrack.map(([t, v, e, b]) => [t, (sign * v) / 2, e, b]));
    const at = (key, x, y) => ({ translateX: track(D, [[0, x, 'Linear']]), translateY: track(D, [[0, y, 'Linear']]) });
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });

    // the entrance: alpha 2.2 × AE In (full at 0.14 s), the group's scale 0.955 → 1 over 0.55 s
    const inAlpha = subCurve(CURVE[AE_IN], 0, 1 / 2.2);
    const entrance = [[0, 0, 'Custom', inAlpha.bezier], [CARD_IN_DUR * inAlpha.xb, 1, 'Linear']];
    // the press, 0 → 1 → 0: AE In over 0.16 s, back on backOut over 0.36 s (from the click)
    const press = (from, to) => [[clickT, from, AE_IN], [clickT + PRESS_DUR, to, 'Custom', BACK_OUT], [clickT + PRESS_DUR + RELEASE_DUR, from, 'Linear']];
    const rowFromBottom = -(padBottom + sendR);      // the controls row's middle, from the card's bottom
    const sendX = -(padX + sendR);                   // the send button's centre, from the card's right

    // pictures (2× for sharpness)
    const SS = 2;
    // the placeholder logo mark: a gradient rounded square with a four-point sparkle
    const L = logoH;
    const logo = svgUrl(L * SS, L * SS, `0 0 ${r4(L)} ${r4(L)}`,
      `<rect width="${r4(L)}" height="${r4(L)}" rx="${r4(L * 0.3)}" fill="url(#lg)"/>`
      + (() => {
        const c = L / 2, a = L * 0.34, b = L * 0.1;
        return `<path d="M${r4(c)} ${r4(c - a)}Q${r4(c + b)} ${r4(c - b)} ${r4(c + a)} ${r4(c)}Q${r4(c + b)} ${r4(c + b)} ${r4(c)} ${r4(c + a)}Q${r4(c - b)} ${r4(c + b)} ${r4(c - a)} ${r4(c)}Q${r4(c - b)} ${r4(c - b)} ${r4(c)} ${r4(c - a)}Z" fill="rgba(255,255,255,0.95)"/>`;
      })(),
      `<linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f9492d"/><stop offset="0.5" stop-color="#1d9bf1"/><stop offset="1" stop-color="${P.accentColor}"/></linearGradient>`);
    const pb = 2 * plusR + 8 * cs;   // the plus button's box
    const plus = svgUrl(pb * SS, pb * SS, `0 0 ${r4(pb)} ${r4(pb)}`,
      `<circle cx="${r4(pb / 2)}" cy="${r4(pb / 2)}" r="${r4(plusR)}" fill="none" stroke="rgba(255,255,255,0.20)" stroke-width="${r4(Math.max(1, 2.2 * cs))}"/>`
      + `<path d="M${r4(pb / 2 - 26 * cs)} ${r4(pb / 2)}H${r4(pb / 2 + 26 * cs)}M${r4(pb / 2)} ${r4(pb / 2 - 26 * cs)}V${r4(pb / 2 + 26 * cs)}" stroke="rgba(255,255,255,0.62)" stroke-width="${r4(Math.max(1, 3.4 * cs))}" stroke-linecap="round"/>`);
    const ab = 2 * sendR;
    const arrow = svgUrl(ab * SS, ab * SS, `${r4(-sendR)} ${r4(-sendR)} ${r4(ab)} ${r4(ab)}`,
      `<path d="M0 ${r4(21 * cs)}V${r4(-21 * cs)}M${r4(-14 * cs)} ${r4(-8 * cs)}L0 ${r4(-22 * cs)}L${r4(14 * cs)} ${r4(-8 * cs)}" fill="none" stroke="rgba(22,22,24,0.92)" stroke-width="${r4(7.5 * cs)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    // the hand: a white silhouette with a soft drop shadow (3.2 px blur, 1.6 px down) and its own line art on top
    const hk = (CURSOR_H * cs) / 32;                 // px per icon unit
    const hb = 40 * hk;                              // the box: the 36-unit icon and 2 units round it for the shadow
    const hand = svgUrl(hb * SS, hb * SS, '-2 -2 40 40',
      `<path d="${HAND_OUTER}" fill="#ffffff" filter="url(#hs)"/><path d="${HAND_OUTER}${HAND_INNER}" fill="#141414" fill-rule="evenodd"/>`,
      `<filter id="hs" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="${r4(1.6 / hk)}" stdDeviation="${r4(1.6 / hk)}" flood-color="#000" flood-opacity="0.5"/></filter>`);

    // the logo: alpha 1.8 × the pop's progress; its scale about its left edge (the pivot)
    const logoAlpha = subCurve(CURVE[AE_SMOOTH], 0, 1 / 1.8);
    const popEnd = LOGO_DELAY + LOGO_DUR;
    // the text: MotionFast's alphabetic rows at (row top + 0.78 em); the layer centres its font box in each row
    const textTop = padTop + logoH + logoGap;
    const drop = BASE_IN_BOX * fontSize - baselineInRow(measure, font, lineH);
    // the arrow fades as the press goes past 0 → 0.87, and comes back from 13 % of the release to full at its crest
    const arrowOut = subCurve(CURVE[AE_IN], 0, 1 / 1.15);
    const arrowBack = subCurve(BACK_OUT, 0.15 / 1.15, 1);
    // the pointer: its tip (10 px left of and 10 px below the button's centre), from 420 × 340 px away on AE In
    const tipX = sendX - 10 * cs, tipY = rowFromBottom + 10 * cs;
    const startT = clickT - CURSOR_TRAVEL;
    const handIn = subCurve(CURVE[AE_IN], 0, 1 / 2.4);
    const btnLight = mix([255, 255, 255], accent, 0.42);
    // the bloom's box: 2 × its radius; the app's radial gradient reaches the box's corners (√2 × the radius), so
    // MotionFast's stops (0, 42 %, 100 % of the radius) sit at 1/√2 of theirs and it is clear at the box's edges
    const bloomBox = 2 * sendR;
    const stop = (f) => `${r4((f / Math.SQRT2) * 100)}%`;
    const lp = (t) => t - startT;                    // the pointer's own clock

    return {
      duration: D,
      warnings: est.n ? ['No text metrics from the host: the card\'s rows follow estimated widths.'] : [],
      layers: [
        { key: 'group', type: 'null', name: 'Card group', propertyKeyframes: { scale: track(D, [[0, 0.955, AE_IN], [CARD_IN_DUR, 1, 'Linear']]) } },
        { key: 'tl', type: 'null', name: 'Top left', ...child('group'), propertyKeyframes: { translateX: track(D, [[0, -cardW / 2, 'Linear']]), translateY: half(-1) } },
        { key: 'bl', type: 'null', name: 'Bottom left', ...child('group'), propertyKeyframes: { translateX: track(D, [[0, -cardW / 2, 'Linear']]), translateY: half(1) } },
        { key: 'br', type: 'null', name: 'Bottom right', ...child('group'), propertyKeyframes: { translateX: track(D, [[0, cardW / 2, 'Linear']]), translateY: half(1) } },
        {
          key: 'card', type: 'shape', name: 'Card', ...child('group'),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(cardW), shapeHeightPx: r4(heightFor(1)),
          shapeFillColor: P.cardColor, borderRadius: r4(CARD_R * cs), borderWidth: r4(Math.max(1, 1.5 * cs)), borderColor: 'rgba(255,255,255,0.07)',
          shadows: [{ x: 0, y: r4(34 * cs), blur: r4(90 * cs), spread: 0, color: 'rgba(0,0,0,0.5)', inset: false }],
          propertyKeyframes: { shapeHeightPx: track(D, hTrack), opacity: track(D, entrance) },
        },
        {
          key: 'cardMatte', type: 'shape', name: 'Card matte', ...child('group'),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(cardW), shapeHeightPx: r4(heightFor(1)),
          shapeFillColor: '#ffffff', borderRadius: r4(CARD_R * cs),
          propertyKeyframes: { shapeHeightPx: track(D, hTrack) },
        },
        {
          key: 'logoPivot', type: 'null', name: 'Logo pivot', ...child('tl'),
          propertyKeyframes: {
            ...at('logoPivot', padX, padTop + logoH / 2),
            scale: track(D, [
              [LOGO_DELAY, 0.72, 'Custom', POP_RISE],
              [LOGO_DELAY + LOGO_DUR * POP_PEAK_U, 0.72 + 0.28 * POP_PEAK, 'Custom', POP_SETTLE],
              [popEnd, 1, 'Linear'],
            ]),
          },
        },
        {
          key: 'logo', type: 'image', name: 'Logo', src: logo, zoom: 1 / SS, ...child('logoPivot'),
          propertyKeyframes: {
            ...at('logo', logoH / 2, 0),
            opacity: track(D, [[LOGO_DELAY, 0, 'Custom', logoAlpha.bezier], [LOGO_DELAY + LOGO_DUR * logoAlpha.xb, 1, 'Linear']]),
          },
        },
        {
          key: 'prompt', type: 'text', name: 'Prompt', freeStart: TYPE_START, ...child('tl'),
          textContent: text, textColor: P.textColor, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
          textFontSizeUnit: 'px', textFontSize: r4(fontSize), textLetterSpacing: r4(font.letterSpacing), textLineHeight: LINE_RATIO,
          textAlign: 'left', textWidthUnit: 'px', textWidthPx: r4(innerW),
          textAnimators: [{
            aid: 'a1', name: 'Type', enabled: true,
            range: { drive: 'time', animate: 'in', basedOn: 'chars', order: 'forward', delay: 0, stagger: r4(typeDur / Math.max(1, N)), duration: 0, curve: 'Linear' },
            effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }],
          }],
          propertyKeyframes: at('prompt', padX + innerW / 2, textTop + (rows * lineH) / 2 + drop),
        },
        {
          key: 'plus', type: 'image', name: 'Plus', src: plus, zoom: 1 / SS, ...child('bl'),
          propertyKeyframes: { ...at('plus', padX + plusR, rowFromBottom), opacity: track(D, entrance) },
        },
        {
          // on the whole clip (held invisible until the click): a track matte's source is hidden only while a layer
          // that uses it is on screen, so the bloom keeps the card matte out of the picture
          key: 'bloom', type: 'shape', name: 'Bloom', ...child('br'),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(bloomBox), shapeHeightPx: r4(bloomBox), shapeFillColor: rgba(accent, 0),
          shapeBackground: { type: 'gradient', solidColor: P.accentColor, gradientCss: `radial-gradient(circle, ${rgba(accent, 0.62)} 0%, ${rgba(accent, 0.34)} ${stop(0.42)}, ${rgba(accent, 0)} ${stop(1)}, ${rgba(accent, 0)} 100%)` },
          trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },
          propertyKeyframes: {
            ...at('bloom', sendX, rowFromBottom),
            scale: track(D, [[clickT, 1.35, AE_IN], [clickT + BLOOM_DUR, 3.1, 'Linear']]),
            opacity: track(D, [[0, 0, 'Hold'], [clickT, 1, AE_SMOOTH], [clickT + BLOOM_DUR, 0, 'Linear']]),
          },
        },
        { key: 'send', type: 'null', name: 'Send', ...child('br'), propertyKeyframes: { ...at('send', sendX, rowFromBottom), scale: track(D, press(1, 0.62)) } },
        {
          key: 'sendButton', type: 'shape', name: 'Send button', ...child('send'),
          shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4(sendR), shapeFillColor: '#ffffff',
          propertyKeyframes: { shapeFill: track(D, press('#ffffff', hex(btnLight))), opacity: track(D, entrance) },
        },
        {
          key: 'arrow', type: 'image', name: 'Arrow', src: arrow, zoom: 1 / SS, ...child('send'),
          propertyKeyframes: {
            ...at('arrow', 0, 0),
            opacity: track(D, [
              ...entrance,
              [clickT, 1, 'Custom', arrowOut.bezier], [clickT + PRESS_DUR * arrowOut.xb, 0, 'Linear'],
              [clickT + PRESS_DUR + RELEASE_DUR * arrowBack.xa, 0, 'Custom', arrowBack.bezier],
              [clickT + PRESS_DUR + RELEASE_DUR * arrowBack.xb, 1, 'Linear'],
            ]),
          },
        },
        {
          key: 'pointer', type: 'null', name: 'Pointer', freeStart: r4(startT), ...child('br'),
          propertyKeyframes: {
            translateX: track(D - startT, [[0, tipX + 420 * cs, AE_IN], [lp(clickT), tipX, AE_IN], [lp(clickT + PRESS_DUR), tipX + 9 * cs, 'Custom', BACK_OUT], [lp(clickT + PRESS_DUR + RELEASE_DUR), tipX, 'Linear']]),
            translateY: track(D - startT, [[0, tipY + 340 * cs, AE_IN], [lp(clickT), tipY, AE_IN], [lp(clickT + PRESS_DUR), tipY + 9 * cs, 'Custom', BACK_OUT], [lp(clickT + PRESS_DUR + RELEASE_DUR), tipY, 'Linear']]),
            scale: track(D - startT, [[lp(clickT), 1, AE_IN], [lp(clickT + PRESS_DUR), 0.93, 'Custom', BACK_OUT], [lp(clickT + PRESS_DUR + RELEASE_DUR), 1, 'Linear']]),
          },
        },
        {
          key: 'hand', type: 'image', name: 'Hand', src: hand, zoom: 1 / SS, freeStart: r4(startT), ...child('pointer'),
          propertyKeyframes: {
            // the box's centre (18, 18) from the fingertip (14.5, 2)
            ...at('hand', 3.5 * hk, 16 * hk),
            opacity: track(D - startT, [[0, 0, 'Custom', handIn.bezier], [CURSOR_TRAVEL * handIn.xb, 1, 'Linear']]),
          },
        },
      ],
    };
  },
};
