// Typewriter Text Frame (MotionFast `typewriter-text-frame`, its look: Inter 500 at 132 px, a blue 3 px frame, 13
// letters a second). The field is its words.
//
// The words type in under a caret inside a blue frame that starts as the caret-only box, widens with the typing and
// opens a new row just before the text wraps. As layers:
//   Typewriter (null)  the entrance: scale 0.94 → 1 over 0.3 s (AE Smooth); Frame and Text hang off it.
//   Frame (shape)      a border-only rectangle; its width and height are keyed to the typing (one pair of keys per
//                      line it widens on, one per new row).
//   Text               the words, typed by two Text Animators on one Start, keyed at every word along the
//                      template's AE Smooth sweep: Type (Opacity 0, half a letter behind) and Caret. Its translateX keeps the
//                      first line centred on what is typed so far; its translateY keeps the block centred while rows open.
// The frame hugs the typing by the words' measured widths: measure() asks the host for every line and every word in
// the layer's font (the rows are cut where the text layer wraps them); without metrics (node tools) the widths are
// estimated, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: 132, letterSpacing: -0.01,
  lineHeight: 1.2, textColor: '#ffffff', maxWidth: 66, typeSpeed: 13, borderColor: '#3b8cff', borderWidth: 3,
  borderRadius: 0, padX: 26, padY: 14, rowGrowTime: 0.34, caretColor: '#ffffff', caretWidth: 5, holdEnd: 1,
};
const BOX_IN = 0.30;      // the entrance (fade + scale)
const TYPE_START = 0.24;  // the sweep starts

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'textarea', label: 'Text', default: 'The new creative studio', rows: 3, maxLength: 240 },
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

const textOf = (settings) => String(settings.text ?? '').replace(/\r/g, '');
const fontOf = (frame) => {
  const fs = P.fontSize * (frame.H / 1080);
  return { family: P.fontFamily, size: fs, weight: P.fontWeight, letterSpacing: P.letterSpacing * fs };
};
// every line (its rows are parts of it) and every word with its trailing space (what the wrap measures)
const wantsOf = (text, font) => text.split('\n').flatMap((line) => [line.trimStart(), ...(line.match(/\S+\s*/g) || [])]).map((t) => [t, font]);

export default {
  id: 'typewriter-text-frame',
  name: 'Typewriter Text Frame',
  category: 'Typography',
  v: 1,
  fields,
  measure({ settings, frame }) {
    return requestsFor(wantsOf(textOf(settings), fontOf(frame)));
  },
  build({ settings, frame, metrics }) {
    const { W, H } = frame;
    const text = textOf(settings);
    if (!text.trim()) return { duration: 1, layers: [{ key: 'empty', type: 'null', name: 'Empty' }], warnings: ['No text.'] };
    const font = fontOf(frame);
    const { measure, est } = measurerFor(metrics, wantsOf(text, font));
    const s = H / 1080;
    const fs = font.size;
    const padX = P.padX * s, padY = P.padY * s;
    const caretW = P.caretWidth * s;
    const caretGap = fs * 0.04;                      // the Caret effect sits 0.04 em right of the typing edge
    const innerW = (W * P.maxWidth) / 100 - 2 * padX;  // the wrap width (the frame's max width less its padding)
    const { rows, lineHeightPx: LG } = layoutText(text, font, { maxWidth: innerW, lineHeight: P.lineHeight, measure });
    const n = rows.length;
    // the Text Animators count characters (code points): a character's place in the text
    const cp = (i) => Array.from(text.slice(0, i)).length;
    const N = cp(text.length);
    const T1 = TYPE_START + N / P.typeSpeed;         // the sweep ends
    const D = r4(T1 + P.holdEnd);

    // The sweep runs one AE Smooth curve over the text's width (MotionFast: a constant pixel rate, eased). The Text
    // Animator reveals characters, so its Start is keyed at every word: each word starts at the pixel time the
    // original reaches it, and the frame and the centring follow the same keys, so the caret stays in the frame.
    const AE = CURVE['AE Smooth'];
    const lines = sweepRows(rows, measure, font, text.length);
    const totalW = lines[0].totalW;
    for (const l of lines) { l.ta = sweepTime(AE, TYPE_START, T1, l.points[0].y); l.tb = sweepTime(AE, TYPE_START, T1, (l.cumW + l.ink) / totalW); }
    const sweep = (points, value) => sweepTrack(points, { curve: AE, t0: TYPE_START, t1: T1, value });

    // Text Animator Start (characters revealed, % of the text)
    const startKeys = sweep(lines.flatMap((l) => l.points), (p) => (cp(p.c) / N) * 100);

    // the frame: width = what is typed (the widest line so far) + caret + padding; height = rows + padding
    const base = caretGap + caretW + 2 * padX;
    const widthKeys = [[0, base, 'Linear']];
    let widest = 0;
    for (const l of lines) {
      if (l.ink <= widest + 0.01) continue;
      const cross = { x: widest, y: (l.cumW + widest) / totalW };
      const pts = [cross, ...l.points.filter((p) => p.x > widest + 0.01)];
      widthKeys.push(...sweep(pts, (p) => base + p.x));
      widest = l.ink;
    }
    // a new row opens over rowGrowTime, ending as the sweep reaches the wrap (never before its line began)
    const heightKeys = [[0, LG + 2 * padY, 'Linear']];
    const panYKeys = [[0, ((n - 1) * LG) / 2, 'Linear']];
    lines.slice(0, -1).forEach((l, i) => {
      const grow = Math.max(0.001, Math.min(P.rowGrowTime, l.tb - l.ta));
      heightKeys.push([l.tb - grow, (i + 1) * LG + 2 * padY, 'Smooth'], [l.tb, (i + 2) * LG + 2 * padY, 'Linear']);
      panYKeys.push([l.tb - grow, ((n - 1 - i) * LG) / 2, 'Smooth'], [l.tb, ((n - 2 - i) * LG) / 2, 'Linear']);
    });
    // the first line stays centred on its typed part and the caret (the draw centres a row on its full width)
    const l0 = lines[0];
    const panXKeys = sweep(l0.points, (p) => (l0.width - p.x - caretGap - caretW) / 2);

    // blink 0.5/s: on through the hold (the caret clock starts with the layer; the original holds it solid)
    const typing = typingAnimators({
      D, N, startKeys, tEnd: T1,
      caret: { ownColor: true, color: P.caretColor, width: r4(caretW), blink: 0.5, hide: false },
    });

    // the entrance: alpha = 1.6 × AE Smooth over 0.3 s, so it is whole at the curve's 62.5 %
    const fade = subCurve(CURVE['AE Smooth'], 0, 1 / 1.6);
    const opacity = track(D, [[0, 0, 'Custom', fade.bezier], [BOX_IN * fade.xb, 1, 'Linear']]);

    return {
      duration: D,
      warnings: est.n ? ['No text metrics from the host: the frame follows estimated widths.'] : [],
      layers: [
        {
          key: 'rig', type: 'null', name: 'Typewriter',
          propertyKeyframes: { scale: track(D, [[0, 0.94, 'AE Smooth'], [BOX_IN, 1, 'Linear']]) },
        },
        {
          key: 'frame', type: 'shape', name: 'Frame',
          keyframeParenting: { parentItemId: 'rig', type: 'additive' },
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(base), shapeHeightPx: r4(LG + 2 * padY),
          shapeFillColor: 'rgba(0,0,0,0)', borderWidth: r4(P.borderWidth * s), borderColor: P.borderColor, borderStyle: 'solid',
          borderRadius: P.borderRadius,
          propertyKeyframes: { opacity, shapeWidthPx: track(D, widthKeys), shapeHeightPx: track(D, heightKeys) },
        },
        {
          key: 'text', type: 'text', name: 'Text',
          keyframeParenting: { parentItemId: 'rig', type: 'additive' },
          textContent: text, textColor: P.textColor, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
          textFontSizeUnit: 'px', textFontSize: r4(fs), textLetterSpacing: r4(font.letterSpacing), textLineHeight: P.lineHeight,
          textAlign: 'center', textWidthUnit: 'px', textWidthPx: r4(innerW),
          textAnimators: typing.animators,
          propertyKeyframes: {
            opacity,
            ...typing.tracks,
            translateX: track(D, panXKeys),
            translateY: track(D, panYKeys),
          },
        },
      ],
    };
  },
};
