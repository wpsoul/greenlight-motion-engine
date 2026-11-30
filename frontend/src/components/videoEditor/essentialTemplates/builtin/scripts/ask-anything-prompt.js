// Ask Anything Prompt (MotionFast `ask-anything-prompt`, its look: a 42 %-wide dark glass card, mint accents,
// Helvetica 40 px). The fields are its words: the placeholder, the question it types and the status line.
//
// A chat prompt pill shows the placeholder, types the question (the card grows a row at a time, kept centred), then
// morphs into a compact pill with a shimmering status line. A dark glass card with a faint fog inside it and thin
// runners circling its border. As layers:
//   Top left / Bottom left / Bottom right   nulls that ride the card's corners; the contents hang off them.
//   Card                 a rounded rectangle (vertical dark gradient, hairline border) whose width and height are
//                        keyed: one eased leg per new row (MotionFast's 0.45 s ease-out, each from where the last had
//                        got to), then the morph (easeInOutQuad, a Custom key).
//   Card matte           the same rectangle, the track matte that keeps the fog and the glows inside the card.
//   Fog grey / Fog mint  two soft radial blobs riding the border round the card once every 8 s (their keys follow
//                        the card's outline as it grows), cut to the card by the matte.
//   Glow grey / Glow mint  wide strokes along the card's outline (a Trim span, Trim offset looping every 8 s),
//                        blurred and cut to the card: the soft light under the runners, never outside the card.
//   Runner grey / Runner mint  1 px strokes on the border itself, fading at both ends (the stroke's Fade in/out),
//                        on the same loop: a grey one and a mint one on opposite sides.
//   Placeholder          the start text, fading as the typing starts.
//   Prompt               the question, typed a letter at a time (a Time-drive Opacity animator) under a mint Caret;
//                        its left and top padding ease from the placeholder's to the card's.
//   Plus, Mic, Wave, Send  the controls row (pictures): the wave fades out and the send button in as the typing starts.
//   Status               the end text fading in through the morph, with a soft mint glow; a light band (Fill on a
//                        Triangle range) crosses it every 2 s and is off the text between passes.
// The card's rows, the type size that fits it and the end pill's width follow the measured words: measure() asks the
// host for the question, its words, the placeholder and the status line (a smaller type size scales those widths);
// without metrics (node tools) the widths are estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  accent: '#33efab', panelWidth: 42, fontFamily: 'Helvetica', fontWeight: 400,
  fontSize: 40, textColor: '#ffffff', intro: 0.8, type: 5.2, hold: 1.2, end: 2.2,
};
const MORPH = 0.6, HEIGHT_TWEEN = 0.45, RUN_DUR = 8;
const GREY = [206, 216, 219], GREY_LINE = [226, 234, 236];

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'startText', type: 'text', label: 'Start Text', default: 'Ask anything', maxLength: 60 },
  {
    key: 'typeText', type: 'textarea', label: 'Typewriter Text', rows: 4, maxLength: 240,
    default: 'Can you make a launch banner for GreenLight Dash V5.3? dark glass card, mint edge glow, bold condensed headline — sized for Pinterest and X',
  },
  { key: 'endText', type: 'text', label: 'End Text', default: 'Generating your banner…', maxLength: 80 },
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

// ── outlines, loops and fitted keys (lib.js) ──
const KAPPA = 0.5523;   // a quarter circle's handle, × its radius

/**
 * A rounded rectangle w × h px (corner r px, centred) as a closed shape path in a bw × bh px shape box (unit-box
 * fractions, +y down), its first anchor where the top edge leaves the top-left corner and its points clockwise on
 * screen: where MotionFast's border paths start, so a Trim of 0 % is theirs. Every coordinate is linear in (w, h),
 * so a `shapePath` track keyed at the card's size keys (same times, same easing) IS the card's outline at every frame.
 */
function roundedRectPath(w, h, r, bw, bh) {
  const k = KAPPA * r;
  const P = (x, y, hi, ho) => ({
    x: r4(x / bw), y: r4(y / bh), hIn: { x: r4(hi[0] / bw), y: r4(hi[1] / bh) }, hOut: { x: r4(ho[0] / bw), y: r4(ho[1] / bh) }, manual: true,
  });
  const L = -w / 2, R = w / 2, T = -h / 2, B = h / 2;
  return [
    P(L + r, T, [-k, 0], [0, 0]), P(R - r, T, [0, 0], [k, 0]),
    P(R, T + r, [0, -k], [0, 0]), P(R, B - r, [0, 0], [0, k]),
    P(R - r, B, [k, 0], [0, 0]), P(L + r, B, [0, 0], [-k, 0]),
    P(L, B - r, [0, k], [0, 0]), P(L, T + r, [0, 0], [0, -k]),
  ];
}

/**
 * A value that rises at `rate` per second from v0 (at t0) and wraps from `hi` back to `lo` each time it gets there
 * (a loop on a closed path's Trim offset, a shimmer that leaves and re-enters): Linear keys, and at each wrap a Hold
 * key a hair before it, so the jump back lands between frames. → [t, value, easing] entries for track().
 */
function wrapRamp(t0, t1, v0, rate, lo, hi, eps = 0.001) {
  const out = [];
  let t = t0, v = v0;
  for (let guard = 0; guard < 200 && t < t1 - 1e-9; guard += 1) {
    const tw = t + (hi - v) / rate;
    out.push([t, v, 'Linear']);
    if (tw >= t1 - 1e-9) { out.push([t1, v + rate * (t1 - t), 'Linear']); return out; }
    out.push([tw - eps, hi - rate * eps, 'Hold']);
    t = tw; v = lo;
  }
  out.push([t1, v, 'Linear']);
  return out;
}

/**
 * The fewest Linear keys that follow a sampled motion: samples [[t, v1, v2, …]] (ascending t) → the samples kept, so
 * that between two kept ones a straight line in time is within `tol` of every sample on every value (Douglas–Peucker
 * on time, not on the curve's shape).
 */
function fitLinear(samples, tol) {
  const n = samples.length;
  if (n <= 2) return samples.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1; keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i += 1) {
      const u = (samples[i][0] - samples[a][0]) / (samples[b][0] - samples[a][0]);
      for (let j = 1; j < samples[i].length; j += 1) {
        const e = Math.abs(samples[i][j] - (samples[a][j] + (samples[b][j] - samples[a][j]) * u));
        if (e > worst) { worst = e; at = i; }
      }
    }
    if (worst > tol && at > a) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return samples.filter((_, i) => keep[i]);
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

const IN_OUT_QUAD = EASE_IN_OUT_QUAD;   // MotionFast's easeInOutQuad (the morph)
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c) => `rgb(${c.join(',')})`;
const rgba = (c, a) => `rgba(${c.join(',')},${a})`;
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;   // animator colours are #rrggbb
const svgUrl = (w, h, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="0 0 ${r4(w)} ${r4(h)}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInOutQuad = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

// MotionFast's point at arc length `dist` along its clockwise rounded-rect border (x, y = the card's top-left)
function pathPoint(x, y, w, h, r, dist) {
  const sw = w - 2 * r, sh = h - 2 * r, arc = (Math.PI * r) / 2;
  const per = 2 * sw + 2 * sh + 4 * arc;
  let d = ((dist % per) + per) % per;
  if (d < sw) return [x + r + d, y];
  d -= sw;
  if (d < arc) { const a = -Math.PI / 2 + d / r; return [x + w - r + r * Math.cos(a), y + r + r * Math.sin(a)]; }
  d -= arc;
  if (d < sh) return [x + w, y + r + d];
  d -= sh;
  if (d < arc) { const a = d / r; return [x + w - r + r * Math.cos(a), y + h - r + r * Math.sin(a)]; }
  d -= arc;
  if (d < sw) return [x + w - r - d, y + h];
  d -= sw;
  if (d < arc) { const a = Math.PI / 2 + d / r; return [x + r + r * Math.cos(a), y + h - r + r * Math.sin(a)]; }
  d -= arc;
  if (d < sh) return [x, y + h - r - d];
  d -= sh;
  const a = Math.PI + d / r;
  return [x + r + r * Math.cos(a), y + r + r * Math.sin(a)];
}

// the words: the question on one line (spaces collapsed, as MotionFast types it); the start and end text on one line
const wordsOf = (settings) => ({
  startText: String(settings.startText ?? '').replace(/\s+/g, ' ').trim(),
  typeText: String(settings.typeText ?? '').replace(/\s+/g, ' ').trim(),
  endText: String(settings.endText ?? '').replace(/\s+/g, ' ').trim(),
});
const fontAt = (sz) => ({ family: P.fontFamily, size: sz, weight: P.fontWeight, letterSpacing: 0 });
const endFace = (sz) => ({ family: P.fontFamily, size: sz, weight: 500, letterSpacing: 0 });
// at the type's own size (a smaller size scales them): the question (its rows are parts of it), its words with and
// without their trailing space, a space's width, the placeholder; the status line at its own size
function wantsOf(T, frame) {
  const s = frame.H / 1080;
  const base = fontAt(P.fontSize * s);
  const text = T.typeText;
  return [
    [text, base], ['a a', base], ['aa', base], [T.startText, base],
    [T.endText, endFace(44 * s)],
    ...text.split(' ').map((w) => [w, base]),
    ...(text.match(/\S+\s*/g) || []).map((t) => [t, base]),
  ];
}

export default {
  id: 'ask-anything-prompt',
  name: 'Ask Anything Prompt',
  category: 'UI Animation',
  v: 1,
  fields,
  measure({ settings, frame }) {
    return requestsFor(wantsOf(wordsOf(settings), frame));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const T = wordsOf(settings);
    const { measure, est } = measurerFor(metrics, wantsOf(T, frame));
    const s = H / 1080;
    const accent = hexRgb(P.accent);
    const t1 = P.intro, t2 = t1 + P.type, t3 = t2 + P.hold, t4 = t3 + MORPH, D = r4(t4 + P.end);
    const cardW = Math.max(140 * s, Math.round(W * (P.panelWidth / 100)));
    const maxH = H * 0.62, padX = 40 * s, padTop = 30 * s, ctrlH = 96 * s, pillH = 96 * s;
    const radius = 48 * s;   // min(h / 2, 48 s): the card is never lower than the pill (96 s)
    const innerW = cardW - 2 * padX;
    const text = T.typeText;
    // the Text Animator counts characters (code points); the wrap walks the text itself
    const cp = (i) => Array.from(text.slice(0, i)).length;
    const N = cp(text.length);
    const words = text.split(' ');

    // MotionFast's layout: the typed prefix wrapped word by word (a word jumps down when it stops fitting), the
    // font shrunk until the whole question fits under 62 % of the height
    let size = P.fontSize * s;
    let lineH = 0;
    const linesOf = (k, sz) => {
      const f = fontAt(sz), space = measure('a a', f) - measure('aa', f);
      let lines = 1, cur = 0, ci = 0, any = false;
      for (const wd of words) {
        if (ci >= k) break;
        const ww = measure(wd.slice(0, Math.min(wd.length, k - ci)), f);
        if (any && cur + space + ww > innerW) { lines += 1; cur = ww; } else { cur = any ? cur + space + ww : ww; any = true; }
        ci += wd.length + 1;
      }
      return lines;
    };
    for (;;) {
      lineH = Math.round(size * 1.45);
      if (padTop + linesOf(text.length, size) * lineH + ctrlH <= maxH || size <= 20 * s) break;
      size -= Math.max(1, 2 * s);
    }
    // the rows as the text layer wraps the WHOLE question (MotionFast wraps the typed part, so a long word starts
    // on its row and jumps down; the layer puts it on the next row from its first letter): the card grows a row when
    // the layer's typing reaches a new row, so no row ever sits below the card
    const laid = layoutText(text, fontAt(size), { maxWidth: innerW, lineHeight: lineH / size, measure });
    const rows = laid.rows.length;
    const rowsTyped = (k) => Math.max(1, laid.rows.filter((r) => cp(r.from) <= k - 1).length);
    // the card's height: a leg at the first letter and at each new row, then the morph
    const legs = [];
    let prev = 0;
    for (let k = 1; k <= N; k += 1) {
      const n = rowsTyped(k);
      if (n !== prev) { legs.push({ t: k === 1 ? t1 : t1 + (P.type * (k - 1)) / N, to: Math.min(maxH, padTop + n * lineH + ctrlH) }); prev = n; }
    }
    const heightKeys = chainedTweens(legs, { from: pillH, curve: CUBIC_OUT, dur: HEIGHT_TWEEN });
    // the height when the morph starts (the last row has settled long before it at the defaults)
    let hNow = pillH;
    { let p = null; for (const [t, v, e] of heightKeys) { if (t > t3) break; p = { t, v, e }; } if (p) hNow = p.v; }
    // the end pill: the status text at 44 px, shrunk until it fits the card with room for the beam's margins
    let endFont = 44 * s;
    let endTextW = measure(T.endText, endFace(endFont));
    while (endTextW + 140 * s > cardW && endFont > 22 * s) { endFont -= Math.max(1, 2 * s); endTextW = measure(T.endText, endFace(endFont)); }
    const endW = Math.max(Math.min(300 * s, cardW), Math.min(cardW, endTextW + 140 * s));
    const hTrack = [...heightKeys.filter(([t]) => t < t3), [t3, hNow, 'Custom', IN_OUT_QUAD], [t4, pillH, 'Linear']];
    const wTrack = [[t3, cardW, 'Custom', IN_OUT_QUAD], [t4, endW, 'Linear']];
    // the corners, from the frame's centre
    const corner = (sx, sy) => ({
      translateX: track(D, wTrack.map(([t, v, e, b]) => [t, (sx * v) / 2, e, b])),
      translateY: track(D, hTrack.map(([t, v, e, b]) => [t, (sy * v) / 2, e, b])),
    });
    // what fades with the card's body in the morph: 1 − 1.8 p (p on easeInOutQuad), gone at p = 0.556
    const bodyOut = subCurve(IN_OUT_QUAD, 0, 1 / 1.8);
    const bodyFade = [[t3, 1, 'Custom', bodyOut.bezier], [t3 + MORPH * bodyOut.xb, 0, 'Linear']];
    const statusIn = subCurve(IN_OUT_QUAD, 0.35, 1);

    // ── the border: its outline keyed with the card, the fog riding it, the loop ──
    // the outline in a fixed shape box (the card at its largest), keyed at the card's height keys (the width only
    // moves in the morph, which is a height key too): same times, same easing → the card's outline at every frame
    const BW = Math.ceil(cardW), BH = Math.ceil(maxH);
    const widthAt = (t) => (t >= t4 - 1e-9 ? endW : cardW);
    const outlineAt = (w, h) => roundedRectPath(w, h, radius, BW, BH);
    const outlineTrack = track(D, hTrack.map(([t, h, e, b]) => [t, JSON.stringify(outlineAt(widthAt(t), h)), e, b]));
    const outlineStart = { points: outlineAt(cardW, pillH), closed: true };
    // MotionFast's size at any time (to place the fog where it draws it)
    const kf = legs.map((l) => ({ ...l, from: pillH }));
    for (let i = 1; i < kf.length; i += 1) kf[i].from = lerp(kf[i - 1].from, kf[i - 1].to, easeOutCubic(clamp01((kf[i].t - kf[i - 1].t) / HEIGHT_TWEEN)));
    const growH = (t) => { let last = null; for (const f of kf) { if (t < f.t) break; last = f; } return last ? lerp(last.from, last.to, easeOutCubic(clamp01((t - last.t) / HEIGHT_TWEEN))) : pillH; };
    const hMorph = growH(t3);
    const sizeAt = (t) => {
      if (t < t3) return [cardW, growH(t)];
      if (t < t4) { const p = easeInOutQuad(clamp01((t - t3) / MORPH)); return [lerp(cardW, endW, p), lerp(hMorph, pillH, p)]; }
      return [endW, pillH];
    };
    // a fog blob: its centre on the border at (t + delay) / 8 s of the way round, sampled and fitted with Linear keys
    const fogKeys = (delay) => {
      const samples = [];
      const step = 1 / 60;
      for (let i = 0; ; i += 1) {
        const t = Math.min(D, i * step);
        const [w, h] = sizeAt(t);
        const per = 2 * (w - 2 * radius) + 2 * (h - 2 * radius) + 2 * Math.PI * radius;
        const [x, y] = pathPoint(-w / 2, -h / 2, w, h, radius, (((t + delay) % RUN_DUR) / RUN_DUR) * per);
        samples.push([t, x, y]);
        if (t >= D) break;
      }
      const kept = fitLinear(samples, 2 * s);
      return { translateX: track(D, kept.map(([t, x]) => [t, x, 'Linear'])), translateY: track(D, kept.map(([t, , y]) => [t, y, 'Linear'])) };
    };
    const FOG = 230 * s;              // MotionFast's blob radius
    const fogBox = FOG * Math.SQRT2;  // the square whose radial gradient (to its corners) has that radius
    const fog = (key, name, c, a0, a1, delay) => ({
      key, type: 'shape', name, shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(fogBox), shapeHeightPx: r4(fogBox),
      shapeFillColor: rgba(c, 0),
      shapeBackground: { type: 'gradient', solidColor: hex(c), gradientCss: `radial-gradient(circle, ${rgba(c, a0)} 0%, ${rgba(c, a1)} 42%, ${rgba(c, 0)} 72%, ${rgba(c, 0)} 100%)` },
      trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },
      propertyKeyframes: fogKeys(delay),
    });
    // the loop: Trim offset +100 % every 8 s (MotionFast's dash offset), wrapping at 100
    const loopKeys = track(D, wrapRamp(0, D, 0, 100 / RUN_DUR, 0, 100));
    // a stroke along the outline: a Trim span centred on `centre` % of the way round at 0 s
    const stroke = (key, name, color, { centre, span, width, opacity, extra = {} }) => ({
      key, type: 'shape', name, shapeType: 'path', shapePathRenderMode: 'stroke', shapePath: outlineStart,
      shapeSizeUnit: 'px', shapeWidthPx: BW, shapeHeightPx: BH, shapeFillColor: color,
      lineWidth: r4(width), lineCap: 'round', lineJoin: 'round',
      lineTrimStart: r4(centre - span / 2), lineTrimEnd: r4(centre + span / 2), lineTrimOffset: 0,
      opacity: r4(opacity * 100),
      ...extra,
      propertyKeyframes: { shapePath: outlineTrack, lineTrimOffset: loopKeys, ...(extra.propertyKeyframes || {}) },
    });
    // the glow under the runners: a 40 % span, 24 / 30 px wide, blurred 22 px, cut to the card
    const glow = (key, name, color, centre, width, opacity) => stroke(key, name, color, {
      centre, span: 40, width: width * s, opacity,
      extra: {
        trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },
        effects: [{ id: 'fastBlur', eid: `${key}-blur`, enabled: true, mix: 100, params: { blurriness: 22, iterations: 3, dimensions: 0, repeatEdges: 0 } }],
      },
    });
    // a runner: MotionFast's eight stacked dashes (6–20 % long, fading out) = one 20 % span, full in its middle,
    // fading to nothing at both ends
    const runner = (key, name, color, centre, opacity) => stroke(key, name, color, {
      centre, span: 20, width: Math.max(1, s), opacity,
      extra: { lineStroke: { paint: { mode: 'fill', fadeIn: 40, fadeOut: 40 } } },
    });

    // the controls row (pictures, 2× for sharpness): centred on its glyph boxes, offsets from the card's corners
    const SS = 2;
    const iconStroke = 'rgba(206,216,219,0.85)';
    const icon = (body, box = 36) => svgUrl(box * s * SS, box * s * SS, `<g transform="scale(${r4(s * SS)})" fill="none" stroke="${iconStroke}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${body}</g>`);
    const plus = icon('<path d="M18 8V28M8 18H28"/>');
    const mic = icon('<rect x="13" y="4" width="10" height="17" rx="5"/><path d="M7 17A11 11 0 0 0 29 17"/><path d="M18 28V33"/>');
    const wave = icon([[6, 14, 8], [12, 9, 18], [18, 13, 10], [24, 6, 24], [30, 12, 12]].map(([x, y, l]) => `<path d="M${x} ${y}V${y + l}"/>`).join(''));
    const light = mix(accent, [255, 255, 255], 0.42), dark = mix(accent, [0, 0, 0], 0.2);
    const sb = 128;   // the send button's box (64 px button + room for its glow)
    const send = svgUrl(sb * s * SS, sb * s * SS,
      `<g transform="scale(${r4(s * SS)})"><circle cx="64" cy="64" r="32" fill="url(#g)" filter="url(#b)"/>`
      + '<path d="M64 73V56M56 63L64 55L72 63" fill="none" stroke="rgb(6,20,14)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></g>',
      `<radialGradient id="g" cx="0.35" cy="0.3" r="0.953" fx="0.35" fy="0.3"><stop offset="0" stop-color="${rgb(light)}"/><stop offset="0.55" stop-color="${P.accent}"/><stop offset="1" stop-color="${rgb(dark)}"/></radialGradient>`
      + `<filter id="b" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow dx="0" dy="0" stdDeviation="11" flood-color="${P.accent}" flood-opacity="0.55"/></filter>`);
    const cy = -48 * s;                             // the row's middle, from the card's bottom
    const pic = (key, name, src, parent, x, y, extra = {}) => ({
      key, type: 'image', name, src, zoom: 1 / SS, keyframeParenting: { parentItemId: parent, type: 'additive' },
      ...extra, propertyKeyframes: { translateX: track(D, [[0, x, 'Linear']]), translateY: track(D, [[0, y, 'Linear']]), ...(extra.propertyKeyframes || {}) },
    });
    const typeIn = 0.3;
    const fadeTrack = (entries) => track(D, entries);

    const placeholderFont = P.fontSize * s;
    const phW = measure(T.startText, fontAt(placeholderFont));
    const lift = middleShift(measure, fontAt(size));   // MotionFast draws each row on the em box's middle

    // the status shimmer: MotionFast's light band (a gradient 3 × the text wide, light at its middle, ±12 % of it =
    // ±36 % of the text) crosses from −50 % to 150 % of the text every 2 s (counted from 0 s): off the text between
    // passes. A Triangle range 72 % wide whose centre is 36 % + Offset.
    const DS = D - t3;
    const beamCentre = (t) => -50 + 200 * ((t % 2) / 2);
    const shimmerKeys = track(DS, wrapRamp(0, DS, beamCentre(t3) - 36, 100, -86, 114));
    const warnings = est.n ? ['No text metrics from the host: the card\'s rows and the end pill follow estimated widths.'] : [];

    return {
      duration: D,
      warnings,
      layers: [
        { key: 'tl', type: 'null', name: 'Top left', propertyKeyframes: corner(-1, -1) },
        { key: 'bl', type: 'null', name: 'Bottom left', propertyKeyframes: corner(-1, 1) },
        { key: 'br', type: 'null', name: 'Bottom right', propertyKeyframes: corner(1, 1) },
        {
          key: 'card', type: 'shape', name: 'Card',
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(cardW), shapeHeightPx: r4(pillH),
          shapeFillColor: 'rgba(17,20,19,0.975)',
          shapeBackground: { type: 'gradient', solidColor: '#111413', gradientCss: 'linear-gradient(180deg, rgba(23,26,25,0.97) 0%, rgba(10,13,12,0.98) 100%)' },
          borderRadius: r4(radius), borderWidth: r4(Math.max(1, s)), borderColor: 'rgba(255,255,255,0.15)',
          propertyKeyframes: { shapeWidthPx: track(D, wTrack), shapeHeightPx: track(D, hTrack) },
        },
        {
          key: 'cardMatte', type: 'shape', name: 'Card matte',
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(cardW), shapeHeightPx: r4(pillH),
          shapeFillColor: '#ffffff', borderRadius: r4(radius),
          propertyKeyframes: { shapeWidthPx: track(D, wTrack), shapeHeightPx: track(D, hTrack) },
        },
        fog('fogGrey', 'Fog grey', GREY, 0.13, 0.043, 1.76),
        fog('fogMint', 'Fog mint', accent, 0.26, 0.1, 5.76),
        glow('glowGrey', 'Glow grey', rgb(GREY), 22, 24, 0.14),
        glow('glowMint', 'Glow mint', P.accent, 72, 30, 0.3),
        runner('runnerGrey', 'Runner grey', rgb(GREY_LINE), 22, 0.88),
        runner('runnerMint', 'Runner mint', P.accent, 72, 1),
        {
          key: 'placeholder', type: 'text', name: 'Placeholder', trimEnd: r4(t1 + 0.25),
          trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },   // MotionFast clips the contents to the card
          keyframeParenting: { parentItemId: 'tl', type: 'additive' },
          textContent: T.startText, textColor: 'rgb(118,129,125)', textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
          textFontSizeUnit: 'px', textFontSize: r4(placeholderFont), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
          propertyKeyframes: {
            translateX: track(t1 + 0.25, [[0, 90 * s + phW / 2, 'Linear']]),
            translateY: track(t1 + 0.25, [[0, 19 * s + placeholderFont * 0.725 - middleShift(measure, fontAt(placeholderFont)), 'Linear']]),
            opacity: track(t1 + 0.25, [[t1, 1, 'Linear'], [t1 + 0.25, 0, 'Linear']]),
          },
        },
        {
          key: 'prompt', type: 'text', name: 'Prompt', freeStart: r4(t1),
          trackMatte: { sourceId: 'cardMatte', mode: 'alpha' },
          keyframeParenting: { parentItemId: 'tl', type: 'additive' },
          textContent: text, textColor: P.textColor, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
          textFontSizeUnit: 'px', textFontSize: r4(size), textLineHeight: r4(lineH / size), textAlign: 'left',
          textWidthUnit: 'px', textWidthPx: r4(innerW),
          textAnimators: [{
            aid: 'a1', name: 'Type', enabled: true,
            range: { drive: 'time', animate: 'in', basedOn: 'chars', order: 'forward', delay: 0, stagger: r4(P.type / Math.max(1, N)), duration: 0, curve: 'Linear' },
            effects: [
              { pid: 'p1', type: 'opacity', enabled: true, opacity: 0 },
              { pid: 'p2', type: 'caret', enabled: true, style: 'bar', ownColor: true, color: P.accent, width: r4(3 * s), blink: 1, hide: true, hideAfter: r4(t3 - t2) },
            ],
          }],
          propertyKeyframes: {
            // the padding eases from the placeholder's (90, 19) to the card's (40, 30) as the typing starts
            translateX: track(D - t1, [[0, 90 * s + innerW / 2, 'Smooth'], [0.35, padX + innerW / 2, 'Linear']]),
            translateY: track(D - t1, [[0, 19 * s + (rows * lineH) / 2 - lift, 'Smooth'], [0.35, padTop + (rows * lineH) / 2 - lift, 'Linear']]),
            opacity: track(D - t1, bodyFade.map(([t, v, e, b]) => [t - t1, v, e, b])),
          },
        },
        pic('plus', 'Plus', plus, 'bl', 32 * s + 18 * s, cy, { propertyKeyframes: { opacity: fadeTrack(bodyFade) } }),
        pic('mic', 'Mic', mic, 'br', -154 * s + 18 * s, cy, { propertyKeyframes: { opacity: fadeTrack(bodyFade) } }),
        pic('wave', 'Wave', wave, 'br', -96 * s + 14 * s + 18 * s, cy, { trimEnd: r4(t1 + typeIn), propertyKeyframes: { opacity: track(t1 + typeIn, [[t1, 1, 'Linear'], [t1 + typeIn, 0, 'Linear']]) } }),
        pic('send', 'Send', send, 'br', -96 * s + 32 * s, cy, {
          freeStart: r4(t1), trimEnd: r4(D - t1),
          propertyKeyframes: { opacity: track(D - t1, [[0, 0, 'Linear'], [typeIn, 1, 'Linear'], [t3 - t1, 1, 'Custom', bodyOut.bezier], [t3 - t1 + MORPH * bodyOut.xb, 0, 'Linear']]) },
        }),
        {
          key: 'status', type: 'text', name: 'Status', freeStart: r4(t3),
          textContent: T.endText, textColor: 'rgb(148,158,154)', textFontFamily: P.fontFamily, textFontWeight: 500,
          textFontSizeUnit: 'px', textFontSize: r4(endFont), textAlign: 'center', textNoWrap: true,
          textShadowColor: rgba(accent, 0.25), textShadowBlur: r4(16 * s), textShadowX: 0, textShadowY: 0,
          panY: r4((-middleShift(measure, endFace(endFont)) / H) * 100),
          textAnimators: [{
            aid: 's1', name: 'Shimmer', enabled: true,
            range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 0, end: 72, offset: r4(beamCentre(t3) - 36), shape: 'triangle' },
            effects: [{ pid: 'sf', type: 'fill', enabled: true, color: hex(mix(accent, [255, 255, 255], 0.82)), mix: 100 }],
          }],
          propertyKeyframes: {
            opacity: track(DS, [[MORPH * statusIn.xa, 0, 'Custom', statusIn.bezier], [MORPH * statusIn.xb, 1, 'Linear']]),
            'txa:s1:offset': shimmerKeys,
          },
        },
      ],
    };
  },
};
