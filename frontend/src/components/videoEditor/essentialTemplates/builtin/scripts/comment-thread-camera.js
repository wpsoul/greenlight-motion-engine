// Comment Thread Camera (MotionFast `comment-thread-camera`): a camera flies down a thread of comments while each one
// fades and slides in, and lands on the last comment, which is emphasised by a shape wiping across its lines, by its words
// (or letters) coming in, or both.
//
// Built from ordinary layers, every word a user would retype a TEXT layer and a field (the `comments` list: one line a
// comment, `@handle | time | text | likes`; the Reply label):
//   Camera / World / Turn   the sequence's own camera is a lens of MotionFast's perspective (1900 px at 1080p: Zoom
//                  P / lens, the World null × lens / P); the Turn null is MotionFast's CSS rotateX · rotateY · rotateZ of
//                  the thread about the frame centre (Rotate X / Y / Z keys): the thread is filmed in true perspective.
//   Zoom / Outro / Scroll   the thread's place in its own plane: the camera preset's zoom (Scale), the scroll down the
//                  thread (Scroll: Position Y on AE Smooth, as MotionFast's journey), the outro drift and the sideways
//                  moves (Outro). Everything hangs off Scroll.
//   Comment i      a null per comment (its slide up as it comes in), with its Avatar (photo slot i), Handle, Time,
//                  Comment text (ONE text layer, broken into lines where MotionFast's wrap breaks them), Likes, Reply,
//                  the action icons (one small picture: thumbs up / down and the heart) and the "liked by" mini avatar.
//                  Each fades in on the entrance easing (opacity is not inherited: every layer carries it).
//   Emphasis i     on the last comment: a shape per line wiping in on AE Smooth (selection / marker / underline / box /
//                  invert: invert also shows the text in its own colour inside the plates), its words popping in (Text
//                  Animators, MotionFast's per-word moves and curves) or typed letter by letter.
//   Camera blur    MotionFast's motion blur: a vertical smear as strong as the scroll is fast (an adjustment layer with
//                  a vertical Fast Blur box, keyed to MotionFast's own blur amount).
// A layer lives only while its comment can be seen (from its entrance until it has left the frame for good).
//
// Text widths: the lines break where MotionFast's word wrap breaks them and the header / action row follow their words,
// so the script asks the host to measure (measure(): every distinct word and a space at the comment font, the handles,
// times, like counts and the Reply label at theirs) and build() reads `metrics`. Without metrics (node tools) an
// estimate of 0.55 em a letter, with a warning.
//
// MotionFast draws each piece of text under the LOCAL affine of the perspective at its anchor (a word's centre, the
// header's left end); the layers here are filmed in true perspective (as the HTML preview MotionFast was ported from):
// a long handle's far end and the time after it sit where the true perspective puts them.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/commentThreadCamera.js).
const REF_H = 1080;
const TM = { LEAD_IN: 0.12, TRAVEL: 2.10, HOLD_OUT: 1.10, ENTER_DUR: 0.45, WORD_DUR: 0.46, TEXT_TO_SHAPE: 0.18, EMPH_AFTER_ENTER: 0.55, LETTER_RATIO: 0.35 };
const VIEW_AHEAD = 4;
const LAY = { FOCUS_Y: 0.48, PERSPECTIVE: 1900, TOP_MARGIN: 0.06, ENTER_SLIDE: 28 };
const CAMERAS = {
  orbitTilt: { travel: 1.05, scale: [0.88, 1.02, 1.18], rotX: [10.0, 5.0, 1.5], rotY: [-14.0, -3.0, 8.0], rotZ: [-2.0, -0.6, 0.8], blurK: 0.90, outroFrom: 'emphasis',
    outro: { scale: 1.32, rotX: 0.2, rotY: 15.0, rotZ: 1.5, dy: 24 } },
  smoothPan: { travel: 1.00, scale: [1.00, 1.00, 1.00], rotX: [4.0, 4.0, 4.0], rotY: [-5.0, -5.0, -5.0], rotZ: [-1.0, -1.0, -1.0], blurK: 1.00, outroFrom: 'emphasis',
    outro: { scale: 1.11, rotX: 3.0, rotY: -3.4, rotZ: -0.7, dy: 46 } },
  pushIn: { travel: 1.15, scale: [0.74, 0.95, 1.28], rotX: [2.0, 2.0, 0.8], rotY: [0, 0, 0], rotZ: [0, 0, 0], blurK: 0.80,
    outro: { scale: 1.42, rotX: 0.3, rotY: 0, rotZ: 0, dy: 16 } },
  wipeTrack: { travel: 1.05, scale: [0.92, 1.05, 1.42], rotX: [6.0, 3.0, 0.6], rotY: [-8.0, -3.0, 1.0], rotZ: [-1.2, -0.4, 0.2], blurK: 0.85,
    wipePan: 160, outroEase: 'softInOut', outro: { scale: 1.48, rotX: 0.3, rotY: 2.0, rotZ: 0.3, dy: 10, x: 0 } },
  punchIn: { travel: 0.95, scale: [1.00, 1.02, 1.06], rotX: [4.0, 3.0, 1.5], rotY: [-4.0, -2.0, 0.5], rotZ: [-0.8, -0.3, 0.1], blurK: 1.00, outroEase: 'aeIn', outroFrom: 'emphasis',
    outro: { scale: 1.45, rotX: 0.6, rotY: 2.5, rotZ: 0.4, dy: 20 } },
  swingBy: { travel: 1.10, scale: [0.86, 1.04, 1.20], rotX: [7.0, 3.0, 1.0], rotY: [13.0, 1.0, -11.0], rotZ: [1.6, 0.2, -1.1], x: [-70, 0, 60], blurK: 0.90, outroFrom: 'emphasis', outroEase: 'softInOut',
    outro: { scale: 1.38, rotX: -1.5, rotY: -22.0, rotZ: -2.6, dy: 34, x: 120 } },
};
const BLUR_PER_PX_PER_SEC = 0.0022;

const D0 = {
  comments: [
    '@reshmamohite6494 | 5 hours ago | You are my inspo twin of apple style editing keep making | 26K',
    "@Brez007 | 9 hours ago | Ayyyy he's back | 115",
    '@sSGGraphics | 15 hours ago | Nah dog these videos are actually unreal | 135',
    '@YounessFlame | 12 hours ago | storyboarding video would be legendary gng | 178',
    '@matrixff2850 | 18 hours ago | How is this guy so handsome? | 233',
    '@zerocontext-d7x | 22 hours ago | This is awesome. You nailed it | 254',
    '@Gilbertaep | 9 hours ago | A sound design tutorial would be massive, keep going bro | 155',
    '@tegah | 1 hour ago | Can you show us how to storyboard your videos? | 365',
  ].join('\n'),
  replyLabel: 'Reply', showActions: true,
  camera: 'orbitTilt', tilt: 100, motionBlur: true, speed: 1,
  emphasis: 'both:marker:pop', shapeColor: '#2f6feb', shapeWipe: 0.85, wordStagger: 0.115, emphasisLead: 0.95,
  entrance: 'fadeUp', entranceEase: 'power2InOut', commentStagger: 0.11,
  textColor: '#ffffff', mutedColor: '#9aa0aa', likeColor: '#ef2b4d', invertPlateColor: '#f5f7fa', invertTextColor: '#14161b',
  fontFamily: 'Inter, sans-serif', fontWeight: 400, textSize: 40,
};
const WEIGHTS = [{ value: 400, label: 'Regular' }, { value: 600, label: 'Semibold' }, { value: 700, label: 'Bold' }, { value: 800, label: 'Extra Bold' }, { value: 900, label: 'Black' }];
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const select = (key, label, options) => ({ key, type: 'select', label, default: D0[key], options });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const sw = (key, label) => ({ key, type: 'switch', label, default: D0[key] });
const fields = [
  { type: 'group', key: 'gContent', label: 'Content' },
  { key: 'comments', type: 'textarea', label: 'Comments — handle | time | text | likes', default: D0.comments, rows: 8 },
  { key: 'media', type: 'media', label: 'Avatars (one per comment, in order)', slots: { from: 'media', max: 64 }, accept: 'image', ifFewer: 'reuse' },
  { key: 'replyLabel', type: 'text', label: 'Reply label', default: D0.replyLabel },
  sw('showActions', 'Action row'),
  { type: 'group', key: 'gType', label: 'Typeface' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  select('fontWeight', 'Weight', WEIGHTS),
  range('textSize', 'Text size', 22, 64, 1),
  { type: 'group', key: 'gColor', label: 'Colours' },
  color('textColor', 'Text'),
  color('mutedColor', 'Timestamps'),
  color('likeColor', 'Heart'),
  color('invertPlateColor', 'Invert plate'),
  color('invertTextColor', 'Invert text'),
  { type: 'group', key: 'gCamera', label: 'Camera' },
  select('camera', 'Camera preset', opt([['orbitTilt', 'Orbit tilt'], ['smoothPan', 'Smooth pan'], ['pushIn', 'Push in'], ['wipeTrack', 'Zoom + track highlight'], ['punchIn', 'Snap punch'], ['swingBy', 'Swing by']])),
  range('tilt', 'Tilt', 0, 200, 5, { suffix: '%' }),
  sw('motionBlur', 'Motion blur'),
  { type: 'group', key: 'gEnter', label: 'Entrance' },
  select('entrance', 'Comment entrance', opt([['fadeUp', 'Fade + slide up'], ['fade', 'Fade only'], ['none', 'None (all visible)']])),
  select('entranceEase', 'Entrance easing', opt([['power2InOut', 'Power2 in-out (GSAP)'], ['power1InOut', 'Power1 in-out'], ['power3InOut', 'Power3 in-out'], ['power2Out', 'Power2 out'], ['aeSmooth', 'AE Smooth']])),
  range('commentStagger', 'Comment stagger', 0.03, 0.4, 0.01, { suffix: 's' }),
  range('wordStagger', 'Word stagger', 0.03, 0.3, 0.005, { suffix: 's' }),
  { type: 'group', key: 'gEmph', label: 'Emphasis' },
  select('emphasis', 'Last comment type', opt([['shape:selection', 'Shape — selection highlight'], ['shape:marker', 'Shape — marker pen'], ['shape:underline', 'Shape — underline'], ['shape:box', 'Shape — box outline'], ['shape:invert', 'Shape — invert plate'], ['text:pop', 'Text — words pop in'], ['text:slideUp', 'Text — words slide up'], ['text:fadeBlur', 'Text — words fade + blur'], ['text:scaleIn', 'Text — words scale in'], ['text:typewriter', 'Text — typewriter (per letter)'], ['both:selection:pop', 'Words pop in → selection'], ['both:marker:pop', 'Words pop in → marker']])),
  color('shapeColor', 'Shape colour'),
  range('shapeWipe', 'Shape wipe', 0.25, 1.8, 0.05, { suffix: 's' }),
  range('emphasisLead', 'Emphasis lead', 0, 2, 0.05, { suffix: 's' }),
  { type: 'group', key: 'gTiming', label: 'Timing' },
  range('speed', 'Speed', 0.5, 2, 0.05),
];

// ── small helpers (a built-in imports nothing) ─────────────────────────────────────────────────────────────────────
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fx = (code) => ({ type: 'custom', params: { code } });
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
// a key at t seconds on a layer `D` seconds long; a track from [t, value, easing?, bezier?] (t on the template's clock,
// f the layer's start; a later key at the same place replaces an earlier one)
const key = (t, D, value, easing = 'Linear', bezier = null) => {
  const k = { position: r4(Math.max(0, Math.min(100, (t / D) * 100))), value: typeof value === 'number' ? String(r4(value)) : String(value), easing };
  if (easing === 'Custom' && bezier) k.bezier = bezier.map((v) => r4(v));
  return k;
};
const track = (D, entries, f = 0) => {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t - f, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
};
// cubic-bezier timing curves: `bezierJ` is the app's (and MotionFast's) solver, bisection stopped at 1e-4 of x, for the
// timeline MotionFast computes with it; `bezierFn` solves to the end, for the smooth curves the keys are fitted to
const bezierJ = (b) => {
  const bx = (t) => 3 * b[0] * t * (1 - t) * (1 - t) + 3 * b[2] * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * b[1] * t * (1 - t) * (1 - t) + 3 * b[3] * t * t * (1 - t) + t * t * t;
  return (x) => {
    x = clamp01(x);
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i += 1) { const cx = bx(t); if (Math.abs(cx - x) < 1e-4) break; if (cx < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return by(t);
  };
};
const bezierFn = (b) => (u) => {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const cx = (q) => 3 * (1 - q) * (1 - q) * q * b[0] + 3 * (1 - q) * q * q * b[2] + q * q * q;
  let lo = 0, hi = 1;
  for (let i = 0; i < 48; i += 1) { const m = (lo + hi) / 2; if (cx(m) < u) lo = m; else hi = m; }
  const q = (lo + hi) / 2;
  return 3 * (1 - q) * (1 - q) * q * b[1] + 3 * (1 - q) * q * q * b[3] + q * q * q;
};
const AE_SMOOTH = [0.882083327, 0, 0.2445833683, 1];
const AE_IN = [0.3141666673, 0, 0.0875000209, 1];
const SOFT = [0.45, 0, 0.55, 1];
const powerInOut = (k) => (t) => { t = clamp01(t); return t < 0.5 ? Math.pow(2, k - 1) * Math.pow(t, k) : 1 - Math.pow(-2 * t + 2, k) / 2; };
// MotionFast's EASE table: the smooth curves (for fitted values) and the app's key easing that plays each one
const EASE = {
  aeIn: bezierFn(AE_IN), aeSmooth: bezierFn(AE_SMOOTH), power1InOut: powerInOut(2), power2InOut: powerInOut(3), power3InOut: powerInOut(4),
  power2Out: (t) => 1 - Math.pow(1 - clamp01(t), 3), linear: (t) => clamp01(t), softInOut: bezierFn(SOFT),
};
const EASE_J = { aeIn: bezierJ(AE_IN), aeSmooth: bezierJ(AE_SMOOTH), softInOut: bezierJ(SOFT) };
const easeJ = (name) => EASE_J[name] || EASE[name] || EASE.aeSmooth;
const EASE_KEY = { aeIn: ['AE In (arrive)'], aeSmooth: ['AE Smooth'], power2InOut: ['Smooth'], power2Out: ['Ease Out'], linear: ['Linear'], softInOut: ['Custom', SOFT] };
// the part of a bezier timing curve between progress ya and yb: the times (0–1) it passes them and the Custom bezier
// that plays exactly that part (de Casteljau)
function subCurve(bez, ya, yb) {
  const P = [[0, 0], [bez[0], bez[1]], [bez[2], bez[3]], [1, 1]];
  const at = (Q, u) => [0, 1].map((i) => { const m = 1 - u; return m * m * m * Q[0][i] + 3 * m * m * u * Q[1][i] + 3 * m * u * u * Q[2][i] + u * u * u * Q[3][i]; });
  const uAt = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (at(P, m)[1] < y) lo = m; else hi = m; } return (lo + hi) / 2; };
  const lp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const split = (Q, u) => { const a = lp(Q[0], Q[1], u), b = lp(Q[1], Q[2], u), c = lp(Q[2], Q[3], u), d = lp(a, b, u), e = lp(b, c, u), f = lp(d, e, u); return [[Q[0], a, d, f], [f, e, c, Q[3]]]; };
  const ua = ya <= 0 ? 0 : uAt(ya), ub = yb >= 1 ? 1 : uAt(yb);
  const right = split(P, ua)[1];
  const Q = split(right, ua >= 1 ? 0 : (ub - ua) / (1 - ua))[0];
  const dx = Math.max(1e-9, Q[3][0] - Q[0][0]), dy = Math.max(1e-9, Q[3][1] - Q[0][1]);
  const nn = (p) => [Math.max(0, Math.min(1, (p[0] - Q[0][0]) / dx)), (p[1] - Q[0][1]) / dy];
  return { xa: Q[0][0], xb: Q[3][0], bezier: [...nn(Q[1]), ...nn(Q[2])] };
}
// a move from v0 (at t0) to v1 (at t1) on MotionFast's ease `name`, as track entries: the app's curve that plays it
// exactly where there is one; Power1 in-out is two quadratic halves (each a Custom bezier, exact); Power3 in-out is fitted
function easeEntries(name, t0, t1, v0, v1) {
  const k = EASE_KEY[name];
  if (k) return [[t0, v0, ...k], [t1, v1]];
  const tm = (t0 + t1) / 2, vm = (v0 + v1) / 2;
  if (name === 'power1InOut') return [[t0, v0, 'Custom', [1 / 3, 0, 2 / 3, 1 / 3]], [tm, vm, 'Custom', [1 / 3, 2 / 3, 2 / 3, 1]], [t1, v1]];
  const e = EASE[name] || EASE.power2InOut;
  return fitKeys((t) => lerp(v0, v1, e((t - t0) / (t1 - t0))), t0, t1, [tm], Math.max(1e-4, Math.abs(v1 - v0) * 2e-4));
}
// any function of time as keys, cut at the kinks first. A piece that is ONE eased move (a driver: its span, its curve,
// the app's key easing for it) with the function affine in it is one key pair on that curve; any other piece is Custom
// cubic pieces (Hermite: x handles ⅓ / ⅔, y from the slopes), split until within tol. A run of held values is one pair.
function fitKeys(f, t0, t1, kinks, tol, drivers = []) {
  const cuts = [...new Set([t0, ...kinks.filter((k) => k > t0 + 1e-6 && k < t1 - 1e-6), t1].map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  const out = [];
  const piece = (a, b, depth) => {
    const va = f(a), vb = f(b), d = b - a, e = Math.min(1e-4, d / 50);
    const da = (f(a + e) - va) / e, db = (vb - f(b - e)) / e;
    const h = (u) => { const m = 1 - u; return m * m * m * va + 3 * m * m * u * (va + (da * d) / 3) + 3 * m * u * u * (vb - (db * d) / 3) + u * u * u * vb; };
    let ok = true;
    for (let i = 1; i < 8 && ok; i += 1) if (Math.abs(h(i / 8) - f(a + (d * i) / 8)) > tol) ok = false;
    const canSplit = depth < 10 && d > 1 / 480;
    if (!ok && canSplit) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
    const y1 = Math.abs(vb - va) < 1e-7 ? 0 : (da * d) / 3 / (vb - va), y2 = Math.abs(vb - va) < 1e-7 ? 0 : 1 - (db * d) / 3 / (vb - va);
    // (a turn inside the piece: its handles leave the curve's range; split it rather than key a straight line)
    if (Math.abs(vb - va) < 1e-7 || Math.abs(y1) > 3 || Math.abs(y2) > 3) {
      if (canSplit && (Math.abs(f((a + b) / 2) - va) > tol || Math.abs(vb - va) >= 1e-7)) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
      out.push([a, va, 'Linear']); return;
    }
    out.push([a, va, 'Custom', [1 / 3, y1, 2 / 3, y2]]);
  };
  const affine = (a, b) => {
    for (const dv of drivers) {
      if (Math.abs(dv.a - a) > 1e-5 || Math.abs(dv.b - b) > 1e-5 || !dv.key) continue;
      const va = f(a), vb = f(b);
      let ok = true;
      for (let i = 1; i < 12 && ok; i += 1) { const t = a + ((b - a) * i) / 12; if (Math.abs(va + (vb - va) * dv.fn((t - dv.a) / (dv.b - dv.a)) - f(t)) > tol) ok = false; }
      if (ok) return dv.key;
    }
    return null;
  };
  const flat = (a, b) => { const v = f(a); for (let i = 1; i <= 8; i += 1) if (Math.abs(f(a + ((b - a) * i) / 8) - v) > 1e-7) return false; return true; };
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i], b = cuts[i + 1];
    if (flat(a, b)) { out.push([a, f(a), 'Linear']); continue; }
    const k = affine(a, b);
    if (k) out.push([a, f(a), ...k]); else piece(a, b, 0);
  }
  out.push([t1, f(t1), 'Linear']);
  return out.filter((k, i) => !(i > 0 && i < out.length - 1 && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && Math.abs(k[1] - out[i - 1][1]) < 1e-7 && Math.abs(k[1] - out[i + 1][1]) < 1e-7));
}
// colours
const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
const hsl = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (q) => (q + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (q) => l - a * Math.max(-1, Math.min(k(q) - 3, Math.min(9 - k(q), 1)));
  return `#${hex2(f(0) * 255)}${hex2(f(8) * 255)}${hex2(f(4) * 255)}`;
};

// MotionFast's icons (24-unit box; the person glyph 100-unit)
const ICON = {
  thumbPalm: 'M7.4 20.2V10.9l3.5-6.5c.52-.97 2-.62 2 .46v4.75h4.9c1.24 0 2.17 1.13 1.92 2.34l-1.18 5.66a1.95 1.95 0 0 1-1.92 1.55z',
  thumbWrist: 'M3.3 10.9h4.1v9.3H3.3z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  person: 'M50 31a12 12 0 1 0 0 24 12 12 0 0 0 0-24z M20 82c2-15 14-23 30-23s28 8 30 23z',
};
const SS = 2;   // the icons are drawn at 2× and shown at ½ (sharp under the camera's push)
// MotionFast's placeholder avatar: a disc shaded corner to corner in the handle's hue, a darker person glyph. Drawn at its
// box's size (the host fits a data: picture as if it had the box's shape).
function avatarPicture(px, hue) {
  return svgUrl(px, px, '0 0 100 100',
    `<rect width="100" height="100" fill="url(#g)"/><path d="${ICON.person}" fill="#000000" fill-opacity="0.36"/>`,
    `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hsl(hue, 58, 74)}"/><stop offset="1" stop-color="${hsl((hue + 45) % 360, 42, 38)}"/></linearGradient>`);
}

// ── MotionFast's content parse ───────────────────────────────────────────────────────────────────────────────────
function parseComments(text) {
  const rows = String(text == null ? '' : text).split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const c = line.split('|').map((s) => s.trim());
    return { handle: c[0] || '@user', when: c[1] || '', text: c[2] || '', likes: c[3] || '' };
  });
  return rows.length ? rows : [{ handle: '@user', when: '', text: '', likes: '' }];
}
const wordsOf = (s) => String(s || '').split(/\s+/).filter(Boolean);
const hashHue = (s) => { let h = 0; for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };
function parseEmphasis(value) {
  const p = String(value || 'text:pop').split(':');
  if (p[0] === 'shape') return { shape: p[1], text: null };
  if (p[0] === 'both') return { shape: p[1], text: p[2] };
  return { shape: null, text: p[1] };
}
function aspectOf(W, H) {
  if (H > W) return { design: 0.72, threadW: 720 };
  if (W === H) return { design: 1.15, threadW: 760 };
  return { design: 1.00, threadW: 1240 };
}

// ── the timeline: MotionFast's buildTimeline (a pure function of the settings) ───────────────────────────────────
function timeline(p, comments) {
  const cam = CAMERAS[p.camera] || CAMERAS.orbitTilt;
  const emph = parseEmphasis(p.emphasis);
  const s = 1 / (Number(p.speed) || 1);
  const nC = comments.length;
  const tl = { s, cam, emph, comments };
  tl.travelStart = TM.LEAD_IN * s;
  tl.travelEnd = tl.travelStart + TM.TRAVEL * cam.travel * s;
  const ease = EASE_J.aeSmooth;
  const easeInv = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 22; i += 1) { const m = (lo + hi) / 2; if (ease(m) < y) lo = m; else hi = m; } return (lo + hi) / 2; };
  const travelDur = tl.travelEnd - tl.travelStart;
  const stagger = (Number(p.commentStagger) || D0.commentStagger) * s;
  tl.enter = [];
  let prev = -Infinity;
  for (let i = 0; i < nC; i += 1) {
    const j = clamp01((i - VIEW_AHEAD) / Math.max(1, nC - 1));
    let te = tl.travelStart + travelDur * easeInv(j);
    te = Math.max(te, prev + stagger);
    prev = te;
    tl.enter.push(te);
  }
  const words = wordsOf(comments[nC - 1].text);
  tl.isTypewriter = emph.text === 'typewriter';
  tl.units = tl.isTypewriter ? words.reduce((a, w) => a + w.length, 0) : words.length;
  tl.unitStagger = (Number(p.wordStagger) || 0.115) * (tl.isTypewriter ? TM.LETTER_RATIO : 1);
  const minStart = tl.enter[nC - 1] + TM.EMPH_AFTER_ENTER * TM.ENTER_DUR * s;
  const lead = (Number(p.emphasisLead) || 0) * s;
  tl.emphStart = Math.max(tl.travelStart, minStart, tl.travelEnd - lead);
  tl.wordsStart = tl.emphStart;
  tl.wordsEnd = emph.text ? tl.wordsStart + Math.max(0, tl.units - 1) * tl.unitStagger * s + TM.WORD_DUR * s : tl.emphStart;
  const wipe = (Number(p.shapeWipe) || 0.85) * s;
  tl.shapeStart = emph.shape ? (emph.text ? tl.wordsEnd + TM.TEXT_TO_SHAPE * s : tl.emphStart) : tl.emphStart;
  tl.shapeEnd = emph.shape ? tl.shapeStart + wipe : tl.shapeStart;
  tl.emphEnd = Math.max(tl.wordsEnd, tl.shapeEnd);
  tl.total = Math.max(tl.emphEnd, tl.travelEnd) + TM.HOLD_OUT * s;
  tl.outroStart = cam.outroFrom === 'emphasis' ? tl.emphStart : tl.travelEnd;
  return tl;
}

// the camera at t (MotionFast's cameraAt, smooth curves): the journey j, the thread's place (x, y in thread units), its
// scale, the turn (degrees, × Tilt)
function cameraAt(t, tl, stops, tiltMul) {
  const cam = tl.cam;
  const j = t <= tl.travelStart ? 0 : t >= tl.travelEnd ? 1 : EASE.aeSmooth((t - tl.travelStart) / (tl.travelEnd - tl.travelStart));
  const K = (vals) => (j <= 0.5 ? lerp(vals[0], vals[1], j / 0.5) : lerp(vals[1], vals[2], (j - 0.5) / 0.5));
  let y = lerp(stops[0], stops[1], j);
  let x = cam.x ? K(cam.x) : 0;
  let scale = K(cam.scale), rotX = K(cam.rotX), rotY = K(cam.rotY), rotZ = K(cam.rotZ);
  if (t > tl.outroStart) {
    const o = cam.outro;
    const k = (EASE[cam.outroEase] || EASE.linear)(clamp01((t - tl.outroStart) / Math.max(0.001, tl.total - tl.outroStart)));
    y += o.dy * k;
    if (o.x != null) x = lerp(x, o.x, k);
    scale = lerp(scale, o.scale, k); rotX = lerp(rotX, o.rotX, k); rotY = lerp(rotY, o.rotY, k); rotZ = lerp(rotZ, o.rotZ, k);
  }
  if (cam.wipePan && tl.shapeEnd > tl.shapeStart) {
    const w = EASE.softInOut(clamp01((t - tl.shapeStart) / Math.max(0.001, tl.total - tl.shapeStart)));
    x += lerp(cam.wipePan / 2, -cam.wipePan / 2, w);
  }
  return { j, x, y, scale, rotX: rotX * tiltMul, rotY: rotY * tiltMul, rotZ: rotZ * tiltMul };
}
// MotionFast's CSS projection (perspective · rotateX · rotateY · rotateZ about the frame centre): plane px → frame px
function projector(c, persp, cx, cy) {
  const D = Math.PI / 180, rx = c.rotX * D, ry = c.rotY * D, rz = c.rotZ * D;
  const cX = Math.cos(rx), sX = Math.sin(rx), cY = Math.cos(ry), sY = Math.sin(ry), cZ = Math.cos(rz), sZ = Math.sin(rz);
  const a00 = cY * cZ, a01 = -cY * sZ, a10 = sZ, a11 = cZ, a20 = -sY * cZ, a21 = sY * sZ;
  const m10 = cX * a10 - sX * a20, m11 = cX * a11 - sX * a21, m20 = sX * a10 + cX * a20, m21 = sX * a11 + cX * a21;
  const proj = (u, v) => { const Z = u * m20 + v * m21; const k = persp / (persp - Z); return Z >= persp - 1 ? null : [cx + (u * a00 + v * a01) * k, cy + (u * m10 + v * m11) * k]; };
  // the plane point a frame point shows (the projection of a plane is a homography: two linear equations)
  proj.inv = (X, Y) => {
    const x = X - cx, y = Y - cy, P = persp;
    const a = P * a00 + x * m20, b = P * a01 + x * m21, c = P * m10 + y * m20, d = P * m11 + y * m21, det = a * d - b * c;
    return [(x * P * d - b * y * P) / det, (a * y * P - c * x * P) / det];
  };
  return proj;
}

// what measure() and build() both read
function inputs(settings) {
  const p = { ...D0, ...settings };
  const comments = parseComments(p.comments);
  const ts = Number(p.textSize) || 40;
  const family = String(p.fontFamily || D0.fontFamily);
  const fw = Number(p.fontWeight) || 400;
  const reply = String(p.replyLabel == null ? '' : p.replyLabel).replace(/[\r\n]+/g, ' ').trim();
  // the strings measured per style: { weight, size (thread px), strings }
  const styles = {
    body: { weight: fw, size: ts, strings: [] }, handle: { weight: 600, size: ts * 0.75, strings: [] },
    when: { weight: 400, size: ts * 0.70, strings: [] }, count: { weight: 400, size: ts * 0.675, strings: [] },
    reply: { weight: 600, size: ts * 0.675, strings: reply ? [reply] : [] },
  };
  const seen = { body: new Set(), handle: new Set(), when: new Set(), count: new Set() };
  const add = (st, s) => { if (s && !seen[st].has(s)) { seen[st].add(s); styles[st].strings.push(s); } };
  for (const c of comments) { add('handle', c.handle); add('when', c.when); add('count', c.likes); for (const w of wordsOf(c.text)) add('body', w); }
  // packed into requests of whole strings joined by a space (≤ 250 characters; a string's width is read from the
  // offsets), the caps kept: what does not fit is estimated (with a warning)
  const requests = [{ key: 'sp', text: ' ', font: family, size: ts, weight: fw }];
  const where = new Map();   // `${style}\u0000${string}` → { key, start, len }
  let chars = 1, dropped = 0;
  for (const [st, S] of Object.entries(styles)) {
    let cur = null;
    for (const s of S.strings) {
      const cp = Array.from(s);
      if (cp.length > 250 || chars + cp.length + 1 > 4000) { dropped += 1; continue; }
      if (!cur || Array.from(cur.text).length + 1 + cp.length > 250) {
        if (requests.length >= 120) { dropped += 1; continue; }
        cur = { key: `${st}[${requests.filter((r) => r.key.startsWith(`${st}[`)).length}]`, text: '', font: family, size: S.size, weight: S.weight };
        requests.push(cur);
      }
      const start = cur.text ? Array.from(cur.text).length + 1 : 0;
      cur.text = cur.text ? `${cur.text} ${s}` : s;
      chars += cp.length + 1;
      where.set(`${st}\u0000${s}`, { key: cur.key, start, len: cp.length });
    }
  }
  return { p, comments, ts, family, fw, reply, styles, requests, where, dropped };
}

export default {
  id: 'comment-thread-camera',
  name: 'Comment Thread Camera',
  category: 'UI Animation',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && d.type !== 'media' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    const list = Array.isArray(params.avatarImages) && params.avatarImages.length ? params.avatarImages : (Array.isArray(params.images) ? params.images : []);
    return { settings, media: list.filter((u) => typeof u === 'string' && u).map((url) => ({ url })) };
  },
  measure({ settings }) {
    return inputs(settings).requests;
  },
  build({ settings, media, frame, metrics }) {
    const I = inputs(settings);
    const { p, comments, ts, family, fw } = I;
    const { W, H } = frame;
    const warnings = [];
    const M = metrics || {};
    let estimated = I.dropped;
    // a string's width (thread px) and its style's font box, as the host measured them, else 0.55 em a letter
    const fontBox = (st) => {
      const k = st === 'body' ? 'sp' : I.requests.find((r) => r.key.startsWith(`${st}[`))?.key;
      const m = k && M[k];
      const size = I.styles[st].size;
      return m && Number.isFinite(m.ascent) ? { ascent: m.ascent, descent: num(m.descent, size * 0.24), middle: num(m.middle, size * 0.3) } : { ascent: size * 0.93, descent: size * 0.24, middle: size * 0.3 };
    };
    const widthOf = (st, s) => {
      if (!s) return 0;
      const at = I.where.get(`${st}\u0000${s}`);
      const m = at && M[at.key];
      if (m && Array.isArray(m.offsets) && m.offsets.length > at.start + at.len) return m.offsets[at.start + at.len] - m.offsets[at.start];
      estimated += 1;
      return Array.from(s).length * 0.55 * I.styles[st].size;
    };
    let spaceW = 0.27 * ts;
    if (M.sp && Number.isFinite(M.sp.width)) spaceW = M.sp.width; else estimated += 1;
    const FB = { body: fontBox('body'), handle: fontBox('handle'), when: fontBox('when'), count: fontBox('count'), reply: fontBox('reply') };
    // the canvas 'middle' line at y: a one-line text layer (centred on its font box) sits this far below it
    const dropOf = (m) => m.middle - (m.ascent - m.descent) / 2;

    const tl = timeline(p, comments);
    const { s, cam, emph } = tl;
    const D = r4(Math.max(1, tl.total));
    const nC = comments.length;
    const lastI = nC - 1;
    const tiltMul = num(p.tilt, 100) / 100;
    const A = aspectOf(W, H);
    const ss = (H / REF_H) * A.design;   // thread px → frame px
    const ED = TM.ENTER_DUR * s;

    // ── layout in thread px (MotionFast buildLayout) ──
    const R = { ts, avatar: ts * 1.70, gapX: ts * 0.65, handle: ts * 0.75, when: ts * 0.70, lineH: ts * 1.34, headH: ts * 0.90, headGap: ts * 0.225, actGap: ts * 0.40, icon: ts * 0.90, count: ts * 0.675, padB: ts * 1.10 };
    const bodyX = R.avatar + R.gapX;
    const textW = A.threadW - bodyX;
    const showActions = p.showActions !== false;
    const wrap = (text) => {
      const lines = [];
      let cur = [], curW = 0;
      for (const w of wordsOf(text)) {
        const ww = widthOf('body', w);
        if (cur.length && curW + spaceW + ww > textW) { lines.push({ words: cur, w: curW }); cur = []; curW = 0; }
        const x = curW + (cur.length ? spaceW : 0);
        cur.push({ text: w, x, w: ww });
        curW = x + ww;
      }
      if (cur.length || !lines.length) lines.push({ words: cur, w: curW });
      return lines;
    };
    const rows = [];
    let yAcc = 0;
    comments.forEach((c) => {
      const lines = wrap(c.text);
      const textTop = R.headH + R.headGap;
      const textH = Math.max(R.lineH, lines.length * R.lineH);
      const actTop = textTop + textH + R.actGap;
      const bodyH = actTop + (showActions ? R.icon : 0);
      const h = Math.max(R.avatar, bodyH) + R.padB;
      rows.push({ top: yAcc, h, lines, textTop, textH, actTop, hue: hashHue(c.handle) });
      yAcc += h;
    });
    const lastRow = rows[lastI];
    const lastY = lastRow.top + lastRow.textTop + lastRow.textH / 2;
    const startY = Math.min(lastY, (H * (LAY.FOCUS_Y - LAY.TOP_MARGIN)) / (ss * cam.scale[0]));
    const stops = [startY, lastY];
    const camAt = (t) => cameraAt(t, tl, stops, tiltMul);
    const persp = LAY.PERSPECTIVE * ss;

    // ── layer budget: 9 a comment at most (null, avatar, handle, time, text, likes, reply, icons, mini avatar) ──
    const perComment = (c) => 2 + (c.handle ? 1 : 0) + (c.when ? 1 : 0) + (c.text.trim() ? 1 : 0) + (showActions ? 3 + (c.likes ? 1 : 0) : 0);
    const lastLines = lastRow.lines.filter((ln) => ln.words.length).length;
    const fixed = 6 + (p.motionBlur !== false ? 1 : 0) + (emph.shape ? lastLines * (emph.shape === 'invert' ? 3 : 1) : 0);
    const keep = new Array(nC).fill(true);
    let used = fixed + comments.reduce((a, c) => a + perComment(c), 0);
    if (used > 400) {
      // the middle of the thread goes first (it is on screen the shortest, under the fastest scroll and the blur)
      const order = Array.from({ length: nC - 1 }, (_, i) => i).sort((a, b) => Math.abs(a - (nC - 1) / 2) - Math.abs(b - (nC - 1) / 2));
      let left = 0;
      for (const i of order) { if (used <= 400) break; keep[i] = false; used -= perComment(comments[i]); left += 1; }
      warnings.push(`Too many comments for one template: ${left} in the middle of the thread are left out (400 layers at most, up to 9 a comment).`);
    }

    // ── when each comment can be seen: from its entrance until it has left the frame for good ──
    const entEase = EASE[p.entranceEase] ? p.entranceEase : 'power2InOut';
    const entOf = (i, t) => {
      if (p.entrance === 'none') return { dy: 0, a: 1 };
      const e = EASE[entEase](clamp01((t - tl.enter[i]) / ED));
      return { dy: p.entrance === 'fade' ? 0 : lerp(LAY.ENTER_SLIDE, 0, e), a: e };
    };
    const rowRight = A.threadW + ts * 6;
    const views = [];
    for (let k = 0; k <= Math.ceil(D * 60); k += 1) {
      const t = Math.min(D, k / 60), c = camAt(t), S = c.scale * ss;
      views.push({ t, proj: projector(c, persp, W / 2, H / 2), U: (tx) => (tx + c.x - A.threadW / 2) * S, V: (ty) => H * (LAY.FOCUS_Y - 0.5) + (ty - c.y) * S });
    }
    const seenUntil = rows.map((row, i) => {
      let last = -1;
      const margin = 60;
      for (const { t, proj, U, V } of views) {
        const dy = entOf(i, t).dy;
        const pts = [[-ts, row.top + dy - ts], [rowRight, row.top + dy - ts], [-ts, row.top + dy + row.h + ts], [rowRight, row.top + dy + row.h + ts]].map(([a, b]) => proj(U(a), V(b)));
        if (pts.some((q) => !q)) { last = t; continue; }
        const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
        if (Math.max(...xs) > -margin && Math.min(...xs) < W + margin && Math.max(...ys) > -margin && Math.min(...ys) < H + margin) last = t;
      }
      return last < 0 ? 0 : Math.min(D, last + 1 / 30);
    });

    // MotionFast's header: drawn under the local affine J0 of the projection at the handle's left end (on its baseline).
    // The plane similarity (scale, turn, shift) that best maps the true layout of a label's glyph points onto the plane
    // points MotionFast's affine shows → the label's own Position / Rotation / Scale (layer px, about its centre)
    const camMemo = new Map();
    const camOf = (t) => { let v = camMemo.get(t); if (!v) { v = camAt(t); camMemo.set(t, v); } return v; };
    const headerFit = (i, t, pts, cxo, cyo, base) => {
      const c = camOf(t), S = c.scale * ss;
      const proj = projector(c, persp, W / 2, H / 2);
      const a0 = [(bodyX + c.x - A.threadW / 2) * S, H * (LAY.FOCUS_Y - 0.5) + (rows[i].top + entOf(i, t).dy + base - c.y) * S];
      const p0 = proj(...a0), pu = proj(a0[0] + 1, a0[1]), pv = proj(a0[0], a0[1] + 1);
      if (!p0 || !pu || !pv) return { tx: 0, ty: 0, rot: 0, sc: 1 };
      const J = [pu[0] - p0[0], pu[1] - p0[1], pv[0] - p0[0], pv[1] - p0[1]];
      const src = pts.map(([dx, dy]) => [a0[0] + dx * S, a0[1] + dy * S]);
      const dst = pts.map(([dx, dy]) => proj.inv(p0[0] + (J[0] * dx + J[2] * dy) * S, p0[1] + (J[1] * dx + J[3] * dy) * S));
      const mean = (q) => [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length];
      const sm = mean(src), dm = mean(dst);
      let a = 0, b = 0, s2 = 0;
      src.forEach((q, k) => {
        const sx = q[0] - sm[0], sy = q[1] - sm[1], dx = dst[k][0] - dm[0], dy = dst[k][1] - dm[1];
        a += sx * dx + sy * dy; b += sx * dy - sy * dx; s2 += sx * sx + sy * sy;
      });
      const sig = Math.hypot(a, b) / s2, th = Math.atan2(b, a), cs = Math.cos(th) * sig, sn = Math.sin(th) * sig;
      const pc = [a0[0] + cxo * S, a0[1] + cyo * S];
      const q = [cs * (pc[0] - sm[0]) - sn * (pc[1] - sm[1]) + dm[0], sn * (pc[0] - sm[0]) + cs * (pc[1] - sm[1]) + dm[1]];
      return { tx: (q[0] - pc[0]) / c.scale, ty: (q[1] - pc[1]) / c.scale, rot: (th * 180) / Math.PI, sc: sig };
    };

    // ── layer helpers ──
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    // a place (thread px) → Pan X / Y (% of the frame) under a parent whose origin is the thread / row origin
    const at = (x, y) => ({ panX: r6(((x * ss) / W) * 100), panY: r6(((y * ss) / H) * 100) });
    const span = (t0, t1) => {
      const a0 = Math.max(0, Math.min(D - 0.1, Math.floor(t0 * 1e4) / 1e4));
      const a1 = Math.min(D, Math.max(a0 + 0.1, Math.ceil(t1 * 1e4) / 1e4));
      return a1 >= D - 1e-9 ? { freeStart: a0 } : { freeStart: a0, trimEnd: r4(a1 - a0) };
    };
    const lenOf = (ly) => (ly.trimEnd !== undefined ? ly.trimEnd : D - (ly.freeStart || 0));
    const textLayer = (o) => ({
      type: 'text', textContent: o.text, textColor: o.color, textFontFamily: family, textFontWeight: o.weight,
      textFontSizeUnit: 'px', textFontSize: r4(o.size * ss), textAlign: o.align || 'center', textLineHeight: o.lineHeight || 1,
      ...(o.width ? { textWidthUnit: 'px', textWidthPx: r4(o.width * ss) } : { textNoWrap: true }),
    });
    const layers = [];

    // ── the thread's place in its plane: Zoom (the preset's scale about the focus line) → Outro (the drift down and the
    // sideways moves) → Scroll (the journey down the thread, AE Smooth), whose origin is the thread's top-left ──
    const tS = tl.travelStart, tE = tl.travelEnd, tO = tl.outroStart, tT = tl.total;
    const xHalf = (() => { let lo = 0, hi = 1; for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (EASE.aeSmooth(m) < 0.5) lo = m; else hi = m; } return (lo + hi) / 2; })();
    const tHalf = tS + (tE - tS) * xHalf;
    const sub0 = subCurve(AE_SMOOTH, 0, 0.5), sub1 = subCurve(AE_SMOOTH, 0.5, 1);
    const outroEase = cam.outroEase || 'linear';
    const drivers = [
      { a: tS, b: tHalf, fn: (u) => EASE.aeSmooth(u * xHalf) / 0.5, key: ['Custom', sub0.bezier] },
      { a: tHalf, b: tE, fn: (u) => (EASE.aeSmooth(xHalf + u * (1 - xHalf)) - 0.5) / 0.5, key: ['Custom', sub1.bezier] },
      { a: tO, b: tT, fn: EASE[outroEase], key: EASE_KEY[outroEase] },
      ...(tl.shapeEnd > tl.shapeStart ? [{ a: tl.shapeStart, b: tT, fn: EASE.softInOut, key: EASE_KEY.softInOut }] : []),
    ];
    const kinks = [tS, tHalf, tE, tO, tT, ...(tl.shapeEnd > tl.shapeStart ? [tl.shapeStart] : [])];
    const fitted = (f, tol) => fitKeys(f, 0, D, kinks, tol, drivers);
    // a fitted track past a property's range (±1150 px): keys hold v / m and a ƒx gives v
    const putTrack = (ly, prop, entries) => {
      const big = Math.max(...entries.map((e) => Math.abs(Number(e[1]))));
      const m = big > 1150 ? Math.ceil(big / 1150) : 1;
      ly.propertyKeyframes = { ...(ly.propertyKeyframes || {}), [prop]: track(lenOf(ly), m > 1 ? entries.map(([t, v, e, b]) => [t, v / m, e, b]) : entries, ly.freeStart || 0) };
      if (m > 1) ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx(`value*${m}`) };
    };
    const varies = (f) => { const v0 = f(0); for (let k = 1; k <= 240; k += 1) if (Math.abs(f((D * k) / 240) - v0) > 1e-9) return true; return false; };

    // the turn and the perspective: World (× lens / P, with the camera's Zoom P / lens: MotionFast's perspective P whatever
    // the frame) → Turn (MotionFast's rotateX · rotateY · rotateZ about the frame centre: Rotate X = a, Rotate Y = −b,
    // Rotate = g on the editor's X·Y·Z turn, y up) → Zoom … The sequence camera stays square to the frame (no tilt, no
    // dolly): the editor stacks a sequence's channels 0.1 px apart toward the camera and scales each back about the frame
    // centre, which is exact only for an eye on the axis at the lens distance; a tilted camera saw that stack as a
    // sideways shift (3 px for the 120th layer at a 15° turn).
    const Dist = (H * 0.5) / Math.tan((14 * Math.PI) / 180);
    layers.push({ key: 'world', type: 'null', name: 'World', zoom: r6(Dist / persp) });
    const turnNull = { key: 'turn', type: 'null', name: 'Turn', ...child('world') };
    for (const [prop, f] of [['rotateX', (t) => camAt(t).rotX], ['rotateY', (t) => -camAt(t).rotY], ['rotate', (t) => camAt(t).rotZ]]) {
      if (varies(f)) putTrack(turnNull, prop, fitted(f, 0.002));
      else if (Math.abs(f(0)) > 1e-9) turnNull[prop === 'rotate' ? 'rotateZ' : prop] = r6(f(0));
    }
    layers.push(turnNull);
    const zoom = { key: 'zoom', type: 'null', name: 'Zoom', ...child('turn'), panY: r6((LAY.FOCUS_Y - 0.5) * 100) };
    const scaleF = (t) => camAt(t).scale;
    if (varies(scaleF)) putTrack(zoom, 'scale', fitted(scaleF, 2e-5)); else zoom.zoom = r6(scaleF(0));
    layers.push(zoom);
    const outro = { key: 'outro', type: 'null', name: 'Outro', ...child('zoom') };
    const xF = (t) => camAt(t).x * ss;
    if (varies(xF)) putTrack(outro, 'translateX', fitted(xF, 0.01)); else if (Math.abs(xF(0)) > 1e-9) outro.panX = r6((xF(0) / W) * 100);
    if (cam.outro.dy) putTrack(outro, 'translateY', [[tO, 0, ...EASE_KEY[outroEase]], [tT, -cam.outro.dy * ss]]);
    layers.push(outro);
    const scroll = { key: 'scroll', type: 'null', name: 'Scroll', ...child('outro'), panX: r6(((-A.threadW / 2) * ss / W) * 100), panY: r6(((-startY * ss) / H) * 100) };
    if (Math.abs(lastY - startY) > 1e-9) putTrack(scroll, 'translateY', [[tS, 0, 'AE Smooth'], [tE, -(lastY - startY) * ss]]);
    layers.push(scroll);

    // ── per comment ──
    const avatarBox = { w: r4(R.avatar * ss), h: r4(R.avatar * ss), fit: 'cover', radius: r4((R.avatar / 2) * ss) };
    const nMedia = Array.isArray(media) ? media.length : 0;
    const alphaKeys = (ly, i) => {
      if (p.entrance === 'none') return;
      const te = tl.enter[i];
      const f = ly.freeStart || 0, end = f + lenOf(ly);
      if (f >= te + ED - 1e-9) return;
      // (a layer that starts after the entrance began, or leaves the frame before it ends: the part of it on its span)
      const entries = f <= te + 1e-9 && end >= te + ED - 1e-9 ? easeEntries(entEase, te, te + ED, 0, 1)
        : fitKeys((t) => EASE[entEase](clamp01((t - te) / ED)), f, Math.min(end, te + ED), [te], 0.002);
      ly.propertyKeyframes = { ...(ly.propertyKeyframes || {}), opacity: track(lenOf(ly), entries, f) };
    };
    comments.forEach((c, i) => {
      if (!keep[i]) return;
      const row = rows[i];
      const t0 = p.entrance === 'none' ? 0 : tl.enter[i];
      const life = span(t0, Math.max(t0 + 0.1, seenUntil[i]));
      const isLast = i === lastI;
      const nul = { key: `c[${i}]`, type: 'null', name: `Comment ${i + 1}`, ...child('scroll'), ...at(0, row.top) };
      if (p.entrance === 'fadeUp') nul.propertyKeyframes = { translateY: track(D, easeEntries(entEase, tl.enter[i], tl.enter[i] + ED, LAY.ENTER_SLIDE * ss, 0)) };
      layers.push(nul);
      const own = (ly) => { const out = { ...ly, ...child(`c[${i}]`), ...life }; alphaKeys(out, i); layers.push(out); return out; };

      // avatar (photo slot i: the list cycles as MotionFast's does; the example a disc in the handle's hue)
      const slot = nMedia ? i % nMedia : i;
      own({ key: `c[${i}].avatar`, type: 'image', name: `Avatar ${i + 1}`, media: slot, src: avatarPicture(R.avatar * ss, row.hue), box: avatarBox, photoSlot: { note: `Avatar ${i + 1}` }, ...at(R.avatar / 2, R.avatar / 2) });
      // header: handle and time on one baseline. MotionFast draws both under the local affine of the handle's left end
      // (the time carried along it), not in true perspective: each is kept on that affine by its own in-plane move,
      // turn and scale (keys fitted to the plane similarity that best maps the true layout onto MotionFast's)
      const hw = widthOf('handle', c.handle);
      const base = R.headH * 0.72;
      const header = (ly, x0, w, size, fb) => {
        const cxo = x0 + w / 2, cyo = -(fb.ascent - fb.descent) / 2;   // the layer's centre from the anchor (thread px)
        const pts = [];
        for (const fxp of [0, 0.5, 1]) for (const fy of [0, -0.7]) pts.push([x0 + w * fxp, size * fy]);
        const out = own(ly);
        if (!tiltMul || !w) return;
        const memo = new Map();
        const fit = (t) => { let v = memo.get(t); if (!v) { v = headerFit(i, t, pts, cxo, cyo, base); memo.set(t, v); } return v; };
        const f = out.freeStart || 0, Dl = lenOf(out);
        const kk = [...kinks, tl.enter[i], tl.enter[i] + ED].filter((k) => k > f && k < f + Dl);
        const tracks = [['translateX', (t) => fit(t).tx, 0.02], ['translateY', (t) => fit(t).ty, 0.02], ['rotate', (t) => fit(t).rot, 0.002], ['scale', (t) => fit(t).sc, 1e-5]];
        for (const [prop, g, tol] of tracks) {
          const ent = fitKeys(g, f, f + Dl, kk, tol);
          if (ent.every((e) => Math.abs(e[1] - (prop === 'scale' ? 1 : 0)) < 1e-6)) continue;
          out.propertyKeyframes = { ...(out.propertyKeyframes || {}), [prop]: track(Dl, ent, f) };
        }
      };
      if (c.handle) header({ key: `c[${i}].handle`, name: `Handle ${i + 1}`, ...textLayer({ text: c.handle, color: p.textColor, weight: 600, size: R.handle }), ...at(bodyX + hw / 2, base - (FB.handle.ascent - FB.handle.descent) / 2) }, 0, hw, R.handle, FB.handle);
      if (c.when) {
        const ww = widthOf('when', c.when);
        header({ key: `c[${i}].time`, name: `Time ${i + 1}`, ...textLayer({ text: c.when, color: p.mutedColor, weight: 400, size: R.when }), ...at(bodyX + hw + ts * 0.3 + ww / 2, base - (FB.when.ascent - FB.when.descent) / 2) }, hw + ts * 0.3, ww, R.when, FB.when);
      }

      // the emphasis plates (behind the words): one path a line, wiping in on AE Smooth, its leading edge square
      const lines = row.lines;
      const plateLines = [];
      if (isLast && emph.shape) {
        const boxes = lines.map((ln, k) => (ln.words.length ? { k, x: ln.words[0].x, y: k * R.lineH, w: ln.w, h: R.lineH } : null)).filter(Boolean);
        const total = boxes.reduce((a, b) => a + b.w, 0) || 1;
        let acc = 0;
        for (const b of boxes) {
          const fs = ts;
          const st = emph.shape;
          const pl = st === 'marker' ? { x: b.x - fs * 0.12, y: b.y + fs * 0.02, w: b.w + fs * 0.24, h: b.h - fs * 0.02, r: fs * 0.26 }
            : st === 'underline' ? { x: b.x - fs * 0.04, y: b.y + b.h - fs * 0.22, w: b.w + fs * 0.08, h: fs * 0.17, r: fs * 0.07 }
              : st === 'box' ? { x: b.x - fs * 0.18, y: b.y - fs * 0.02, w: b.w + fs * 0.36, h: b.h + fs * 0.04, r: fs * 0.22 }
                : st === 'invert' ? { x: b.x - fs * 0.14, y: b.y, w: b.w + fs * 0.28, h: b.h, r: fs * 0.10 }
                  : { x: b.x - fs * 0.05, y: b.y + fs * 0.03, w: b.w + fs * 0.10, h: b.h - fs * 0.08, r: fs * 0.06 };
          plateLines.push({ ...pl, k: b.k, t0: acc / total, t1: (acc + b.w) / total });
          acc += b.w;
        }
      }
      const bodyText = lines.map((ln) => ln.words.map((w) => w.text).join(' ')).join('\n');
      const widest = Math.max(1, ...lines.map((l) => l.w));
      const boxW = widest + spaceW * 2 + ts;   // wider than any line: the layer never wraps again
      const bodyCx = bodyX + boxW / 2, bodyCy = row.textTop + (lines.length * R.lineH) / 2 + dropOf(FB.body);
      const bodyPlace = at(bodyCx, bodyCy);
      const wipeD = Math.max(0.001, tl.shapeEnd - tl.shapeStart);
      // A plate shares the comment text's centre (its outline drawn off-centre in a box around it): inside a sequence
      // the editor orders layers by the depth of their CENTRES under its camera, so under a tilt a plate centred on itself
      // could sort over the words; two layers on one centre keep their stacking order.
      const plateLayer = (pl, idx, extra) => {
        const w = pl.w * ss, h = pl.h * ss, R0 = Math.min(pl.r, pl.h / 2) * ss;
        const L0 = (bodyX + pl.x - bodyCx) * ss, T0 = (row.textTop + pl.y - bodyCy) * ss;
        const Wb = 2 * (Math.max(Math.abs(L0), Math.abs(L0 + w)) + ts * ss), Hb = 2 * (Math.max(Math.abs(T0), Math.abs(T0 + h)) + ts * ss);
        // the outline at progress q (its width w·q from the left), square on the right while it wipes (MotionFast's
        // flatRight), every anchor linear in q on each side of q0 (where the left corners reach their radius)
        const KAP = 0.5523;
        const outline = (q, round) => {
          const x1 = w * q, rad = Math.min(R0, x1 / 2), rr = round ? rad : 0, kl = KAP * rad, kr = KAP * rr;
          const P = (x, y, hi, ho) => ({ x: r6((L0 + x) / Wb), y: r6((T0 + y) / Hb), hIn: { x: r6(hi[0] / Wb), y: r6(hi[1] / Hb) }, hOut: { x: r6(ho[0] / Wb), y: r6(ho[1] / Hb) }, manual: true });
          return [
            P(rad, 0, [-kl, 0], [0, 0]), P(x1 - rr, 0, [0, 0], [kr, 0]), P(x1, rr, [0, -kr], [0, 0]), P(x1, h - rr, [0, 0], [0, kr]),
            P(x1 - rr, h, [kr, 0], [0, 0]), P(rad, h, [0, 0], [-kl, 0]), P(0, h - rad, [0, kl], [0, 0]), P(0, rad, [0, 0], [0, -kl]),
          ];
        };
        const q0 = Math.min(1, (2 * R0) / w);
        const wa = pl.t0 + q0 * (pl.t1 - pl.t0);
        const A1 = subCurve(AE_SMOOTH, pl.t0, wa), A2 = q0 < 1 ? subCurve(AE_SMOOTH, wa, pl.t1) : null;
        const tA = tl.shapeStart + wipeD * A1.xa, tM = tl.shapeStart + wipeD * A1.xb, tB = tl.shapeStart + wipeD * (A2 ? A2.xb : A1.xb);
        const ly = {
          key: `hl[${idx}]${extra.suffix}`, type: 'shape', name: `${extra.name} ${idx + 1}`, ...child(`c[${i}]`), ...span(tA, D),
          ...bodyPlace,
          shapeType: 'path', shapeSizeUnit: 'px', shapeWidthPx: r4(Wb), shapeHeightPx: r4(Hb), shapePath: { points: outline(1, true), closed: true },
          ...extra.look,
        };
        const J = (pts) => JSON.stringify(pts);
        const entries = [[tA, J(outline(0, false)), 'Custom', A1.bezier]];
        if (A2) entries.push([tM, J(outline(q0, false)), 'Custom', A2.bezier]);
        entries.push([tB, J(outline(1, false)), 'Hold'], [Math.min(D, tB + 1e-3), J(outline(1, true))]);
        ly.propertyKeyframes = { shapePath: track(lenOf(ly), entries, ly.freeStart) };
        alphaKeys(ly, i);
        layers.push(ly);
        return ly;
      };
      plateLines.forEach((pl, idx) => {
        const st = emph.shape;
        if (st === 'box') plateLayer(pl, idx, { suffix: '', name: 'Box', look: { shapePathRenderMode: 'stroke', lineWidth: r4(0.075 * ts * ss), lineCap: 'butt', lineJoin: 'miter', shapeFillColor: p.shapeColor } });
        else plateLayer(pl, idx, { suffix: '', name: 'Highlight', look: { shapeFillColor: st === 'invert' ? p.invertPlateColor : p.shapeColor } });
      });

      // the comment: one text layer, its lines broken where MotionFast's wrap breaks them (placed below, after its plates)
      const bodyLook = (col) => textLayer({ text: bodyText, color: col, weight: fw, size: ts, align: 'left', lineHeight: r6(R.lineH / ts), width: boxW });
      if (bodyText.trim()) {
        const ly = { key: `c[${i}].text`, name: `Comment text ${i + 1}`, ...bodyLook(p.textColor), ...bodyPlace };
        if (isLast && emph.text) {
          // the words (or letters) come in: MotionFast's per-word moves on their curves, its fades linear
          const t0w = tl.wordsStart - life.freeStart, st = tl.unitStagger * s, wd = TM.WORD_DUR * s;
          const anim = (aid, name, basedOn, duration, curve, effects) => ({
            aid, name, enabled: true,
            range: { drive: 'time', animate: 'in', basedOn, order: 'forward', delay: r4(t0w), stagger: r4(st), duration: r4(duration), ...(Array.isArray(curve) ? { curve: 'Custom', bezier: curve.map(r4) } : { curve }) },
            effects: effects.map((e, k) => ({ pid: `p${k + 1}`, enabled: true, ...e })),
          });
          const fade = (share) => anim('a2', 'Fade', 'words', wd * share, 'Linear', [{ type: 'opacity', opacity: 0 }]);
          const T = emph.text;
          if (T === 'typewriter') ly.textAnimators = [anim('a1', 'Type', 'charsNoSpace', 0, 'Linear', [{ type: 'opacity', opacity: 0 }])];
          else if (T === 'slideUp') ly.textAnimators = [anim('a1', 'Slide', 'words', wd, 'AE Smooth', [{ type: 'position', x: 0, y: r4(ts * 1.10 * ss), z: 0 }]), fade(0.55)];
          else if (T === 'fadeBlur') ly.textAnimators = [anim('a1', 'Scale', 'words', wd, 'AE In (arrive)', [{ type: 'scale', scale: 104, x: 100, y: 100 }]), fade(0.5)];
          else if (T === 'scaleIn') ly.textAnimators = [anim('a1', 'Scale', 'words', wd, 'Back Out', [{ type: 'scale', scale: 30, x: 100, y: 100 }]), fade(0.4)];
          else ly.textAnimators = [anim('a1', 'Pop', 'words', wd, 'AE In (arrive)', [{ type: 'position', x: 0, y: r4(ts * 0.42 * ss), z: 0 }, { type: 'scale', scale: 80, x: 100, y: 100 }]), fade(0.45)];
        }
        own(ly);
      }
      // invert: the text again in its own colour, inside each revealed plate (a matte copy of the plate)
      if (emph.shape === 'invert' && plateLines.length && bodyText.trim()) {
        plateLines.forEach((pl, idx) => {
          const mat = plateLayer(pl, idx, { suffix: '.matte', name: 'Invert matte', look: { shapeFillColor: '#ffffff' } });
          const ly = { key: `hl[${idx}].text`, name: `Invert text ${idx + 1}`, ...bodyLook(p.invertTextColor), ...bodyPlace, ...child(`c[${i}]`), ...span(mat.freeStart, D), trackMatte: { sourceId: `hl[${idx}].matte`, mode: 'alpha' } };
          alphaKeys(ly, i);
          layers.push(ly);
        });
      }

      // the action row: like count, the mini avatar (the creator's heart), one picture of the icons over it, Reply
      if (showActions) {
        const av = row.actTop + R.icon / 2;
        const countW = widthOf('count', c.likes);
        const xU = bodyX + R.icon / 2;
        const cx0 = xU + R.icon / 2 + ts * 0.35;
        const xD = cx0 + countW + ts * 0.9 + R.icon / 2;
        const xM = xD + R.icon / 2 + ts * 1.15 + R.icon / 2;
        const xR = xM + R.icon / 2 + ts * 1.35;
        if (c.likes) own({ key: `c[${i}].likes`, name: `Likes ${i + 1}`, ...textLayer({ text: c.likes, color: p.textColor, weight: 400, size: R.count }), ...at(cx0 + countW / 2, av + dropOf(FB.count)) });
        own({ key: `c[${i}].mini`, type: 'image', name: `Liked by ${i + 1}`, media: slot, src: avatarPicture(R.avatar * ss, row.hue), box: avatarBox, ...at(xM, av),
          propertyKeyframes: { scale: track(D, [[0, R.icon / R.avatar]]) } });
        // the icons: thumbs up / down (stroked 1.55 units) and the heart (0.64 icon) at MotionFast's places, one picture
        const m = R.icon / 24;
        const hx = xM + R.icon * 0.42, hy = av + R.icon * 0.36, hk = (R.icon * 0.64) / 24;
        // (the picture is centred on the mini avatar, its box padded to it: two layers on one centre keep their stacking
        // order under the sequence camera's tilt, so the heart stays on the avatar)
        const ex = Math.max(xM - (bodyX - m), Math.max(xD + R.icon / 2, hx + R.icon * 0.32) + m - xM), ey = hy + R.icon * 0.32 + m - av;
        const x0 = xM - ex, x1 = xM + ex, y0 = av - ey, y1 = av + ey;
        const g = (cx, cy, k, rot, inner) => `<g transform="translate(${r4(cx - x0)} ${r4(cy - y0)})${rot ? ' rotate(180)' : ''} scale(${r4(k)}) translate(-12 -12)">${inner}</g>`;
        const thumb = `<g fill="none" stroke="${esc(p.textColor)}" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"><path d="${ICON.thumbPalm}"/><path d="${ICON.thumbWrist}"/></g>`;
        const body = g(xU, av, R.icon / 24, false, thumb) + g(xD, av, R.icon / 24, true, thumb) + g(hx, hy, hk, false, `<path d="${ICON.heart}" fill="${esc(p.likeColor)}"/>`);
        own({ key: `c[${i}].icons`, type: 'image', name: `Icons ${i + 1}`, src: svgUrl((x1 - x0) * ss * SS, (y1 - y0) * ss * SS, `0 0 ${r4(x1 - x0)} ${r4(y1 - y0)}`, body), zoom: r6(1 / SS), ...at((x0 + x1) / 2, (y0 + y1) / 2) });
        if (I.reply) {
          const rw = widthOf('reply', I.reply);
          own({ key: `c[${i}].reply`, name: `Reply ${i + 1}`, ...textLayer({ text: I.reply, color: p.textColor, weight: 600, size: R.count }), ...at(xR + rw / 2, av + dropOf(FB.reply)) });
        }
      }
    });

    // ── the camera blur: MotionFast smears the frame up and down by ±b px (five copies) while the thread moves; a
    // vertical box of the same spread (variance), as strong as MotionFast's b at every moment ──
    if (p.motionBlur !== false && cam.blurK) {
      const dt = 1 / 60;
      const bOf = (t) => {
        const a = camAt(Math.max(0, t - dt)), b = camAt(t + dt);
        return Math.min(14, Math.abs((b.y * b.scale - a.y * a.scale) / (2 * dt)) * ss * BLUR_PER_PX_PER_SEC * cam.blurK);
      };
      const rOf = (b) => (b < 0.5 ? 0 : ((-1 + Math.sqrt(1 + 6 * b * b)) / 2) * (REF_H / H));
      const f = (t) => rOf(bOf(t));
      const cuts = [];
      for (const k of kinks) cuts.push(k - dt, k + dt);
      // where it crosses MotionFast's 0.5 px threshold and its 14 px cap
      let prev = bOf(0);
      for (let k = 1; k <= Math.ceil(D * 240); k += 1) {
        const t = Math.min(D, k / 240), b = bOf(t);
        for (const lvl of [0.5, 14]) {
          if ((prev - lvl) * (b - lvl) < 0) {
            let lo = t - 1 / 240, hi = t;
            for (let q = 0; q < 40; q += 1) { const m = (lo + hi) / 2; if ((bOf(m) - lvl) * (prev - lvl) > 0) lo = m; else hi = m; }
            cuts.push(lo, hi);
          }
        }
        prev = b;
      }
      const ly = { key: 'blur', type: 'adjustment', name: 'Camera blur', cameraLocked: true,
        effects: [{ id: 'fastBlur', eid: 'camblur', enabled: true, mix: 100, params: { blurriness: 0, iterations: 1, dimensions: 2, repeatEdges: 1 } }] };
      const entries = fitKeys(f, 0, D, cuts.filter((c) => c > 0 && c < D), 0.03);
      if (entries.some((e) => Math.abs(e[1]) > 1e-6)) {
        ly.propertyKeyframes = { 'fx:camblur:blurriness': track(D, entries.map(([t, v, e, b]) => [t, Math.max(0, v), e, b])) };
        layers.push(ly);
      }
    }

    // ── the camera: a lens of MotionFast's perspective (the World null scales the thread by lens / P) ──
    layers.push({ key: 'camera', type: 'camera', name: 'Camera', propertyKeyframes: { camZoom: track(D, [[0, persp / Dist]]) } });

    if (estimated) warnings.push('No text metrics from the host: the thread is laid out from an estimate (0.55 em a letter); words may overlap or gap.');
    return { duration: D, layers, warnings };
  },
};
