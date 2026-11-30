// Text Cursor Select (MotionFast `text-cursor-select`, its look: Inter 500 at 150 px, Typewriter entrance, the whole
// text selected right to left, the pointer from the bottom right). The field is its words, on one line.
//
// The words type in under a caret with a soft white glow; a macOS pointer slides in, clicks at the end of the line
// (a blue caret grows there) and drags a blue selection back across the text; the glow burns off just before the
// click. As layers:
//   Text           the words, four Text Animators: Type and Caret (one Start riding the typing sweep, keyed at
//                  each word; the letters half a letter behind the caret), Glow (a Glow effect whose Strength is keyed off before the
//                  click) and Select (a Highlight box over a range whose Start is keyed from the end back to 0).
//   Click caret    a blue bar at the end of the line that grows when the pointer lands and goes when the drag starts.
//   Pointer        the arrow picture: slides in (AE In), dips on the click, then rides the selection's front.
// The click caret and the pointer sit at the line's measured ends and the sweeps follow its words: measure() asks the
// host for the line, its words and where each word starts; without metrics (node tools) the widths are estimated, with
// a warning. A line break in the words is a space (the template draws one line).
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Default build = the former ready preset (tests/essential-templates/builtin_presets15.test.mjs).

const P = {
  fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: 150, letterSpacing: -0.005,
  lineHeight: 1.16, textColor: '#ffffff', glow: 0.55, glowColor: '#ffffff', typeSpeed: 17,
  selectionColor: '#0d99ff', cursorSize: 78, holdEnd: 0.85,
};
const TYPE_TAIL = 0.14, HOLD_AFTER_IN = 0.42, CURSOR_TRAVEL = 0.55, PRESS_DUR = 0.07, RELEASE_DUR = 0.16;
const SELECT_DELAY = 0.13, SELECT_DUR = 0.52, GLOW_FADE = 0.45, CLICK_GROW = 0.12;
// Inter's font box (ascent + descent): the height of the carets and of the selection
const ASC = 0.96875, DESC = 0.2421875;

// the macOS arrow (MotionFast's, tip at 0,0 in a 24-unit box), white with a dark rim and a soft drop shadow
const ARROW = [[0, 0], [0, 21.6], [5.55, 16.35], [9.05, 23.6], [12.5, 21.95], [9.0, 14.8], [15.9, 14.45]];
const VB = { x: -3, y: -3, w: 22, h: 30 };   // the picture's box in arrow units (room for the rim and the shadow)

const fields = [
  { type: 'group', key: 'gText', label: 'Text' },
  { key: 'text', type: 'textarea', label: 'Text', default: 'your website', rows: 2, maxLength: 120 },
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

function pointerSvg(k, ss) {
  const d = `M${ARROW.map(([x, y]) => `${x} ${y}`).join(' L')} Z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(VB.w * k * ss)}" height="${r4(VB.h * k * ss)}" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}">`
    + `<defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="${r4(2 / k)}" stdDeviation="${r4(2.5 / k)}" flood-color="#000" flood-opacity="0.4"/></filter></defs>`
    + `<path d="${d}" fill="#ffffff" filter="url(#s)"/>`
    + `<path d="${d}" fill="none" stroke="#000000" stroke-opacity="0.85" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// one line: a line break is a space
const textOf = (settings) => String(settings.text ?? '').replace(/\s*\r?\n\s*/g, ' ');
const fontOf = (frame) => {
  const fs = P.fontSize * (frame.H / 1080);
  return { family: P.fontFamily, size: fs, weight: P.fontWeight, letterSpacing: P.letterSpacing * fs };
};
// the line, its words with their trailing space, and the line up to each word (where the sweeps key)
function wantsOf(text, font) {
  const row = text.trimStart();
  const tokens = row.match(/\S+\s*/g) || [];
  const starts = [...row.matchAll(/\S+\s*/g)].filter((m) => m.index > 0).map((m) => row.slice(0, m.index));
  return [row, ...tokens, ...starts].map((t) => [t, font]);
}

export default {
  id: 'text-cursor-select',
  name: 'Text Cursor Select',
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
    // the Text Animators count characters (code points): a character's place in the text
    const cp = (i) => Array.from(text.slice(0, i)).length;
    const N = cp(text.length);
    const { rows } = layoutText(text, font, { maxWidth: Infinity, lineHeight: P.lineHeight, measure });
    const [row] = sweepRows(rows, measure, font, text.length);
    const w = row.ink;
    const x0 = -w / 2, x1 = w / 2;               // the line's ends, px from the frame's centre
    const boxH = (ASC + DESC) * fs;               // the carets' and the selection's height

    // the timeline (MotionFast's timings at speed 1)
    const typeEnd = N / P.typeSpeed;
    const inDur = typeEnd + TYPE_TAIL;
    const tClick = inDur + HOLD_AFTER_IN + CURSOR_TRAVEL;
    const tDrag = tClick + SELECT_DELAY;
    const tSel = tDrag + SELECT_DUR;
    const D = r4(tSel + P.holdEnd);
    const AE = CURVE['AE Smooth'];

    // typing: one AE Smooth sweep over the line's width from 0 s, keyed at every word
    const typeKeys = sweepTrack(row.points, { curve: AE, t0: 0, t1: typeEnd, value: (p) => (cp(p.c) / N) * 100 });
    const typing = typingAnimators({
      D, N, startKeys: typeKeys, tEnd: typeEnd,
      caret: { ownColor: false, width: r4(Math.max(1.5, fs * 0.035)), blink: 0, hide: true },
    });
    // selection: one AE Smooth sweep from the end back to the start (Start = the first selected character)
    const back = row.points.slice().reverse().map((p) => ({ ...p, y: 1 - p.x / w }));
    const selKeys = sweepTrack(back, { curve: AE, t0: tDrag, t1: tSel, value: (p) => (cp(p.c) / N) * 100 });
    // the glow: on while typing, off over GLOW_FADE ending at the click
    // matched to MotionFast's four shadow passes by the halo's profile beside the letters
    const glowSize = r4(0.055 * fs), glowStrength = Math.round(P.glow * 40);

    // the pointer: the tip at the line's end (a hair right of it, a little under the middle), sliding in from the
    // bottom right on AE In; whole once it is 1/2.6 of the way; a dip on the click; then it rides the selection
    const k = (P.cursorSize * s) / 24;
    const SS = 2;                                  // the picture is drawn at 2× and shown at half: sharp when scaled up
    const tip = { x: x1 + fs * 0.02, y: fs * 0.16 };
    // the picture's centre sits (VB.w/2 + VB.x, VB.h/2 + VB.y) arrow units right of and below the tip
    const off = { x: (VB.w / 2 + VB.x) * k, y: (VB.h / 2 + VB.y) * k };
    const tStart = tClick - CURSOR_TRAVEL;
    const whole = subCurve(CURVE['AE In (arrive)'], 0, 1 / 2.6);
    const pointerX = [[tStart, tip.x + 520 * s + off.x, 'AE In (arrive)'], [tClick, tip.x + off.x, 'Linear'],
      [tDrag, tip.x + off.x, 'AE Smooth'], [tSel, x0 + fs * 0.02 + off.x, 'Linear']];
    const pointerY = [[tStart, tip.y + 420 * s + off.y, 'AE In (arrive)'], [tClick, tip.y + off.y, 'Linear']];
    const dip = [[tClick, 1, 'AE In (arrive)'], [tClick + PRESS_DUR, 0.92, 'Back Out'], [tClick + PRESS_DUR + RELEASE_DUR, 1, 'Linear']];

    return {
      duration: D,
      warnings: est.n ? ['No text metrics from the host: the click and the pointer follow estimated widths.'] : [],
      layers: [
        {
          key: 'text', type: 'text', name: 'Text',
          textContent: text, textColor: P.textColor, textFontFamily: P.fontFamily, textFontWeight: P.fontWeight,
          textFontSizeUnit: 'px', textFontSize: r4(fs), textLetterSpacing: r4(font.letterSpacing), textLineHeight: P.lineHeight,
          textAlign: 'center', textNoWrap: true,
          textAnimators: [
            ...typing.animators,
            {
              aid: 'a3', name: 'Glow', enabled: true,
              range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 0, end: 100, offset: 0, shape: 'square', smooth: 100 },
              effects: [{ pid: 'p3', type: 'glow', enabled: true, color: P.glowColor, size: glowSize, strength: glowStrength }],
            },
            {
              aid: 'a4', name: 'Select', enabled: true,
              range: { drive: 'range', basedOn: 'chars', units: 'percent', start: 100, end: 100, offset: 0, shape: 'square', smooth: 100 },
              effects: [{
                pid: 'p4', type: 'box', enabled: true, color: P.selectionColor, behind: 'selected', shape: 'line',
                padX: 0, padY: r4((boxH - fs) / 2), radius: 0, opacity: 100, grow: true,
              }],
            },
          ],
          propertyKeyframes: {
            ...typing.tracks,
            'txa:a3:p3.strength': track(D, [[tClick - GLOW_FADE, glowStrength, 'AE Smooth'], [tClick, 0, 'Linear']]),
            'txa:a4:start': track(D, selKeys),
          },
        },
        {
          key: 'clickCaret', type: 'shape', name: 'Click caret',
          freeStart: r4(tClick), trimEnd: r4(tDrag - tClick),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(Math.max(1.5, fs * 0.035)), shapeHeightPx: r4(boxH),
          shapeFillColor: P.selectionColor, borderRadius: 0,
          panX: r4((x1 / W) * 100), panY: 0,
          propertyKeyframes: { shapeHeightPx: track(tDrag - tClick, [[0, 0, 'AE In (arrive)'], [CLICK_GROW, r4(boxH), 'Linear']]) },
        },
        {
          key: 'pointer', type: 'image', name: 'Pointer', src: pointerSvg(k, SS),
          freeStart: r4(tStart), zoom: 1 / SS,
          keyframeTransformOrigin: `${r4((-VB.x / VB.w) * 100)}% ${r4((-VB.y / VB.h) * 100)}%`,
          propertyKeyframes: {
            translateX: track(D - tStart, pointerX.map(([t, v, e]) => [t - tStart, v, e])),
            translateY: track(D - tStart, pointerY.map(([t, v, e]) => [t - tStart, v, e])),
            opacity: track(D - tStart, [[0, 0, 'Custom', whole.bezier], [whole.xb * CURSOR_TRAVEL, 1, 'Linear']]),
            scale: track(D - tStart, dip.map(([t, v, e]) => [t - tStart, v, e])),
          },
        },
      ],
    };
  },
};
