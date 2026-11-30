// Comment Card (MotionFast `comment-card`): one social comment on a plate (YouTube / Instagram / X flavours) that builds
// itself: the plate grows in, the handle and the comment type (or come in word by word), an optional highlight wipes
// across the words marked *like this*, the like ticks over, and the card leaves with a small anticipation.
//
// Built from ordinary layers, every word a user would retype a TEXT layer and a field:
//   Card           a null at the card's centre: the card's in and out (Scale X / Y = the entrance, Scale = the
//                  landing overshoot that settles and the outro; a slide on Position). Everything hangs off it.
//   Shadow / Plate the rounded plate (MotionFast fills a black copy with the canvas shadow under it: kept as its own
//                  layer when the plate is not opaque), its Glass rake, Speech-bubble tail and Border.
//   Avatar         the photo slot (media 0), cut round / rounded / square by its box; an example disc without one.
//   Handle / Time  text layers typed by a Time-drive Opacity animator (or faded / slid), the verified seal a picture.
//   Highlight i    one shape per run of *marked* words, its width wiping in on MotionFast's curve.
//   Comment        ONE text layer for the whole comment (lines broken where MotionFast breaks them), typed or brought in
//                  word by word by Text Animators (the original's per-word moves, its curves).
//   Actions        the icon row: icons are small pictures, labels (likes, Reply, counts) text layers; the like pops,
//                  turns colour, the count ticks, a "+1" floats off.
// When the card fades (Pop / Slide / Flip / Fade in or out) every layer carries the card's opacity in a short ƒx
// (opacity is not inherited through parenting).
//
// Text widths: the card is as wide as its longest line, header or action row, so the script asks the host to measure
// (measure(): every distinct word of the comment and a space at the comment's font, the handle, the time and the
// action labels at theirs) and build() reads `metrics`; the lines break where MotionFast's word wrap breaks them.
// Without metrics (node tools) an estimate of 0.55 em a letter is used, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/commentCard.js).
const REF_H = 1080;
const WEIGHTS = [{ value: 400, label: 'Regular' }, { value: 600, label: 'Semibold' }, { value: 700, label: 'Bold' }, { value: 800, label: 'Extra Bold' }, { value: 900, label: 'Black' }];
const D0 = {
  handle: 'Username', timeText: '9 hours ago', text: 'Write Your Comment Here!', likes: '1.2K', replyLabel: 'Reply',
  replyCount: '128', shareCount: '1.4K', verified: false,
  skin: 'solid', actions: 'youtube', avatarShape: 'circle', contentIn: 'withCard',
  cardColor: '#0d0d0d', cardColor2: '#2a2140', cardOpacity: 100, cardRadius: 118, borderColor: '#ffffff', borderOpacity: 0,
  borderWidth: 8, shadow: 55, shadowSoftness: 128, shadowLift: 44,
  textColor: '#ffffff', handleColor: '#ffffff', mutedColor: '#a3a3a3', iconColor: '#ffffff', accent: '#3ea6ff',
  heartColor: '#ff2b4d', avatarColor: '#9cc0f5', highlightColor: '#2f6feb',
  fontFamily: 'Roboto, Inter, sans-serif', fontWeight: 400, handleWeight: 700, textSize: 56, lineHeight: 136, maxWidth: 1180,
  padX: 140, padY: 100, avatarScale: 100, fitWidth: 88, fitHeight: 86, offsetX: 0, offsetY: 0,
  cardIn: 'expand', introDur: 0.65, introEase: 'power2InOut', overshoot: 5, cardOut: 'shrink', outroDur: 0.62, anticipate: 30,
  hold: 1.4, speed: 1,
  textAnim: 'typewriter', textDelay: 0.42, charSpeed: 25, wordStagger: 0.085, wordDur: 0.5, cursor: false,
  headerAnim: 'typewriter', headerDelay: 0.55, headerSpeed: 33,
  highlight: 'none', highlightGap: 0.15, highlightDur: 0.55,
  likeAction: true, likeGap: 0.3, likeBump: '+1',
};
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const select = (key, label, options) => ({ key, type: 'select', label, default: D0[key], options });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const text = (key, label) => ({ key, type: 'text', label, default: D0[key] });
const sw = (key, label) => ({ key, type: 'switch', label, default: D0[key] });
const fields = [
  { type: 'group', key: 'gContent', label: 'Content' },
  text('handle', 'Handle'),
  text('timeText', 'Time'),
  { key: 'text', type: 'textarea', label: 'Comment — *marked* words get the highlight', default: D0.text, rows: 3 },
  text('likes', 'Likes'),
  text('replyLabel', 'Reply label'),
  text('replyCount', 'Replies (X row)'),
  text('shareCount', 'Reposts (X row)'),
  sw('verified', 'Verified badge'),
  { key: 'media', type: 'media', label: 'Avatar', slots: { from: 'media', max: 1 }, accept: 'image', ifFewer: 'keep' },
  { type: 'group', key: 'gStyle', label: 'Style' },
  select('skin', 'Card style', opt([['solid', 'Solid plate'], ['glass', 'Glass'], ['outline', 'Outline'], ['bubble', 'Speech bubble'], ['gradient', 'Gradient'], ['none', 'No plate']])),
  select('actions', 'Action row', opt([['youtube', 'YouTube'], ['likes', 'YouTube + like count'], ['instagram', 'Instagram'], ['x', 'X / Twitter'], ['none', 'None']])),
  select('avatarShape', 'Avatar shape', opt([['circle', 'Circle'], ['rounded', 'Rounded square'], ['square', 'Square'], ['none', 'None']])),
  select('contentIn', 'Furniture', opt([['withCard', 'Scales with the card'], ['stagger', 'Lands after the card']])),
  { type: 'group', key: 'gCard', label: 'Card' },
  color('cardColor', 'Card'),
  color('cardColor2', 'Card 2 (gradient)'),
  range('cardRadius', 'Roundness', 0, 300, 2, { suffix: '%' }),
  range('cardOpacity', 'Card opacity', 0, 100, 1, { suffix: '%' }),
  color('borderColor', 'Border'),
  range('borderOpacity', 'Border opacity', 0, 100, 1, { suffix: '%' }),
  range('borderWidth', 'Border width', 0, 40, 1, { suffix: '%' }),
  range('shadow', 'Shadow', 0, 100, 1, { suffix: '%' }),
  range('shadowSoftness', 'Shadow blur', 0, 400, 4, { suffix: '%' }),
  range('shadowLift', 'Shadow drop', -150, 250, 2, { suffix: '%' }),
  { type: 'group', key: 'gColor', label: 'Colours' },
  color('textColor', 'Comment'),
  color('handleColor', 'Handle colour'),
  color('mutedColor', 'Muted'),
  color('iconColor', 'Icons'),
  color('accent', 'Accent'),
  color('heartColor', 'Heart'),
  color('avatarColor', 'Avatar colour'),
  color('highlightColor', 'Highlight'),
  { type: 'group', key: 'gType', label: 'Typeface' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  select('fontWeight', 'Weight', WEIGHTS),
  select('handleWeight', 'Handle weight', WEIGHTS),
  range('textSize', 'Text size', 18, 140, 1),
  range('lineHeight', 'Line height', 100, 190, 2, { suffix: '%' }),
  { type: 'group', key: 'gLayout', label: 'Layout' },
  range('maxWidth', 'Wrap width', 300, 2000, 20),
  range('padX', 'Pad X', 40, 400, 5, { suffix: '%' }),
  range('padY', 'Pad Y', 20, 340, 5, { suffix: '%' }),
  range('avatarScale', 'Avatar size', 40, 180, 5, { suffix: '%' }),
  range('fitWidth', 'Fit width', 30, 100, 1, { suffix: '%' }),
  range('fitHeight', 'Fit height', 30, 100, 1, { suffix: '%' }),
  range('offsetX', 'Offset X', -45, 45, 1, { suffix: '%' }),
  range('offsetY', 'Offset Y', -45, 45, 1, { suffix: '%' }),
  { type: 'group', key: 'gCardMotion', label: 'Card Motion' },
  range('speed', 'Speed', 0.4, 2.5, 0.05),
  select('cardIn', 'Card in', opt([['expand', 'Expand (reference)'], ['pop', 'Pop'], ['slideUp', 'Slide up'], ['slideLeft', 'Slide in from left'], ['flip', 'Flip in'], ['unroll', 'Unroll'], ['fade', 'Fade'], ['none', 'None']])),
  range('introDur', 'In time', 0.15, 2, 0.05, { suffix: 's' }),
  select('introEase', 'In easing', opt([['power2InOut', 'Power2 in-out (reference)'], ['aeSmooth', 'AE Smooth'], ['aeOut', 'AE Out'], ['expoOut', 'Expo out'], ['power2Out', 'Power2 out'], ['linear', 'Linear']])),
  range('overshoot', 'Overshoot', 0, 20, 1, { suffix: '%' }),
  select('cardOut', 'Card out', opt([['shrink', 'Shrink (reference)'], ['pop', 'Pop out'], ['slideDown', 'Slide down'], ['fade', 'Fade'], ['none', 'None']])),
  range('outroDur', 'Out time', 0.15, 2, 0.05, { suffix: 's' }),
  range('anticipate', 'Anticipation', 0, 70, 5, { suffix: '%' }),
  range('hold', 'Hold', 0, 6, 0.1, { suffix: 's' }),
  { type: 'group', key: 'gTextAnim', label: 'Comment Animation' },
  select('textAnim', 'Comment animation', opt([['typewriter', 'Typewriter (per letter)'], ['charPop', 'Letters pop in'], ['pop', 'Words pop in'], ['slideUp', 'Words slide up'], ['fadeBlur', 'Words fade + blur'], ['scaleIn', 'Words scale in'], ['wave', 'Words wave in'], ['flipUp', 'Words flip up'], ['maskUp', 'Words wipe up (mask)'], ['dropIn', 'Words drop in'], ['none', 'None (all visible)']])),
  range('textDelay', 'Comment delay', 0, 3, 0.02, { suffix: 's' }),
  range('charSpeed', 'Type speed', 6, 80, 1, { suffix: 'c/s' }),
  range('wordStagger', 'Word stagger', 0.01, 0.4, 0.005, { suffix: 's' }),
  range('wordDur', 'Word time', 0.15, 1.5, 0.05, { suffix: 's' }),
  sw('cursor', 'Caret'),
  { type: 'group', key: 'gHeadAnim', label: 'Handle Animation' },
  select('headerAnim', 'Handle animation', opt([['typewriter', 'Typewriter'], ['fade', 'Fade'], ['slideDown', 'Slide down'], ['none', 'None']])),
  range('headerDelay', 'Handle delay', 0, 3, 0.02, { suffix: 's' }),
  range('headerSpeed', 'Handle speed', 6, 90, 1, { suffix: 'c/s' }),
  { type: 'group', key: 'gHighlight', label: 'Highlight' },
  select('highlight', 'Highlight', opt([['none', 'None'], ['marker', 'Marker pen'], ['selection', 'Selection'], ['underline', 'Underline'], ['box', 'Box outline'], ['glow', 'Glow']])),
  range('highlightGap', 'Highlight delay', 0, 2, 0.05, { suffix: 's' }),
  range('highlightDur', 'Highlight wipe', 0.1, 2, 0.05, { suffix: 's' }),
  { type: 'group', key: 'gLike', label: 'Like' },
  sw('likeAction', 'Like fires'),
  range('likeGap', 'Like delay', 0, 3, 0.05, { suffix: 's' }),
  text('likeBump', 'Like float label'),
];
// MotionFast shows nothing for an empty string; an empty field reads as its default here, so "none" is a space
const OPTIONAL_TEXT = ['timeText', 'likes', 'replyCount', 'shareCount', 'likeBump', 'handle'];

// ── small helpers (a built-in imports nothing) ─────────────────────────────────────────────────────────────────────
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const fx = (code) => ({ type: 'custom', params: { code } });
// a key at t seconds on a layer `D` seconds long
const key = (t, D, value, easing = 'Linear', bezier = null) => {
  const k = { position: r4(Math.max(0, Math.min(100, (t / D) * 100))), value: typeof value === 'number' ? String(r4(value)) : String(value), easing };
  if (easing === 'Custom' && bezier) k.bezier = bezier.map((v) => r4(v));
  return k;
};
const track = (D, entries) => {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
};
// MotionFast's curves as the app's: backOut(t, c) is the cubic bezier [1/3, (c + 3)/3, 2/3, 1] exactly; easeOutQuad too
const BACK = (c) => [1 / 3, (c + 3) / 3, 2 / 3, 1];
const QUAD_OUT = [1 / 3, 2 / 3, 2 / 3, 1];
const AE_SMOOTH = [0.882083327, 0, 0.2445833683, 1];
const EASE_NAME = { power2InOut: 'Smooth', aeSmooth: 'AE Smooth', aeOut: 'AE Out (leave)', expoOut: 'Expo Out', power2Out: 'Ease Out', linear: 'Linear' };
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
// colours
const rgbOf = (input) => {
  const s = String(input == null ? '#000' : input).trim();
  if (s.startsWith('#')) {
    const h = s.slice(1);
    const full = (h.length === 3 || h.length === 4) ? h.split('').map((c) => c + c).join('') : h;
    const v = parseInt(full.slice(0, 6), 16) || 0;
    return { c: [(v >> 16) & 255, (v >> 8) & 255, v & 255], a: full.length >= 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1 };
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) { const q = m[1].split(',').map(parseFloat); return { c: [q[0] | 0, q[1] | 0, q[2] | 0], a: q.length > 3 ? clamp01(q[3]) : 1 }; }
  return { c: [0, 0, 0], a: 1 };
};
const withAlpha = (input, alpha) => { const { c, a } = rgbOf(input); return `rgba(${c.join(',')},${r4(clamp01(alpha) * a)})`; };
const mixColor = (a, b, t) => { const A = rgbOf(a).c, B = rgbOf(b).c; return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

// MotionFast's icons (24-unit box; the person glyph 100-unit)
const ICON = {
  thumbPalm: 'M7.4 20.2V10.9l3.5-6.5c.52-.97 2-.62 2 .46v4.75h4.9c1.24 0 2.17 1.13 1.92 2.34l-1.18 5.66a1.95 1.95 0 0 1-1.92 1.55z',
  thumbWrist: 'M3.3 10.9h4.1v9.3H3.3z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  bubble: 'M12 3.2c-5 0-9.1 3.2-9.1 7.1 0 2.2 1.3 4.2 3.4 5.5-.2.9-.9 2.3-1.7 3.4 1.8-.3 3.8-1.1 5.1-2 .7.1 1.5.2 2.3.2 5 0 9.1-3.2 9.1-7.1S17 3.2 12 3.2z',
  plane: 'M21.6 2.4L2.6 9.9l7.7 2.9 2.9 7.7 8.4-18.1zM10.9 12.3l6.4-6.4',
  retweet: 'M5.2 9.8V7.7a2.4 2.4 0 0 1 2.4-2.4h9.5M14.9 2.6l3.7 2.7-3.7 2.7M18.8 14.2v2.1a2.4 2.4 0 0 1-2.4 2.4H6.9M9.1 21.4l-3.7-2.7 3.7-2.7',
  chart: 'M4 20.2V10.6h3.1v9.6H4zm6.4 0V3.8h3.1v16.4h-3.1zm6.5 0v-6.8H20v6.8h-3.1z',
  person: 'M50 31a12 12 0 1 0 0 24 12 12 0 0 0 0-24z M20 82c2-15 14-23 30-23s28 8 30 23z',
};
const SS = 2;   // pictures drawn at 2× and shown at ½ (sharp under the card's grow)
// an icon as a picture `px` wide (frame px): MotionFast's drawIcon (filled, or stroked 1.7 units with round joins)
function iconPicture(name, px, col, filled) {
  const paint = filled ? `fill="${esc(col)}"` : `fill="none" stroke="${esc(col)}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"`;
  let body;
  if (name === 'thumbUp' || name === 'thumbDown') {
    body = `<g${name === 'thumbDown' ? ' transform="rotate(180 12 12)"' : ''} ${paint}><path d="${ICON.thumbPalm}"/><path d="${ICON.thumbWrist}"/></g>`;
  } else body = `<path d="${ICON[name]}" ${paint}/>`;
  // a stroke reaches 0.85 units past the box: a 1-unit margin
  return svgUrl(px * SS * (26 / 24), px * SS * (26 / 24), '-1 -1 26 26', body);
}
// the verified seal (MotionFast drawVerified): a 16-point star of radius r and r × 0.86, a white tick
function sealPicture(px, col) {
  const pts = [];
  for (let i = 0; i < 16; i += 1) { const a = (i / 16) * Math.PI * 2; const rad = 50 * (i % 2 ? 0.86 : 1); pts.push(`${r4(Math.cos(a) * rad)},${r4(Math.sin(a) * rad)}`); }
  return svgUrl(px * SS * 1.04, px * SS * 1.04, '-52 -52 104 104',
    `<polygon points="${pts.join(' ')}" fill="${esc(col)}"/><path d="M-21 0L-4 18L23 -17" fill="none" stroke="#ffffff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`);
}
// the example avatar (MotionFast's placeholder): a pastel disc shaded corner to corner, the person glyph in a darker
// shade of the avatar colour. Drawn at its box's size: the host fits a `data:` picture as if it had the box's shape.
function avatarPicture(px, avatarColor) {
  return svgUrl(px, px, '0 0 100 100',
    `<rect width="100" height="100" fill="url(#g)"/><path d="${ICON.person}" fill="${mixColor(avatarColor, '#101c38', 0.62)}"/>`,
    `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mixColor(avatarColor, '#ffffff', 0.14)}"/><stop offset="1" stop-color="${mixColor(avatarColor, '#1a2b52', 0.16)}"/></linearGradient>`);
}

// ── MotionFast's content parse: `*marked*` runs carry the highlight ─────────────────────────────────────────────────
function parseRich(src) {
  const out = [];
  String(src == null ? '' : src).split(/\r?\n/).forEach((line, li) => {
    let hi = false;
    const words = [];
    line.split('*').forEach((chunk, i) => {
      if (i) hi = !hi;
      chunk.split(/\s+/).filter(Boolean).forEach((w) => words.push({ text: w, hi }));
    });
    if (words.length || !out.length || li) out.push(words);
  });
  return out.length ? out : [[]];
}
const clean = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim();

// what measure() and build() both read
function inputs(settings) {
  const p = { ...D0, ...settings };
  for (const k of OPTIONAL_TEXT) p[k] = clean(p[k]);
  p.replyLabel = clean(p.replyLabel) || 'Reply';
  const ts = Math.max(6, num(p.textSize, 56));
  const family = String(p.fontFamily || D0.fontFamily);
  const paras = parseRich(p.text);
  const words = [];
  const seen = new Map();
  let chars = 1;
  for (const para of paras) for (const w of para) {
    if (seen.has(w.text)) continue;
    const len = Array.from(w.text).length;
    const ok = words.length + 12 < 128 && len <= 256 && chars + len <= 3600;
    seen.set(w.text, ok ? `w[${words.length}]` : null);
    if (ok) { words.push(w.text); chars += len; }
  }
  return { p, ts, family, paras, words, keyOf: seen };
}
// the action row as MotionFast describes it (actionItems): icons, gaps and labels, in reference px
function actionItems(p, ts) {
  const kind = p.actions;
  if (kind === 'none') return [];
  const G = ts * 0.62, icon = ts * 1.10, count = ts * 0.62;
  const it = [];
  const ic = (name, filled, k) => it.push({ t: 'icon', name, filled, key: k, w: icon });
  const gap = (w) => it.push({ t: 'gap', w });
  const label = (str, weight, colorKey, k) => it.push({ t: 'text', str, size: count, weight, colorKey, key: k });
  if (kind === 'youtube' || kind === 'likes') {
    ic('thumbUp', true, 'like');
    if (kind === 'likes') { gap(G * 0.7); label(p.likes, 500, 'text', 'count'); }
    gap(G * 2.4); ic('thumbDown', false); gap(G * 3.0);
    it.push({ t: 'heartBadge', w: icon });
    gap(G * 3.65); label(p.replyLabel, 600, 'text');
  } else if (kind === 'instagram') {
    ic('heart', false, 'like'); gap(G * 1.4); ic('bubble', false); gap(G * 1.4); ic('plane', false); gap(G * 1.9);
    label(`${p.likes} likes`, 500, 'muted', 'count'); gap(G * 1.2); label(p.replyLabel, 600, 'muted');
  } else if (kind === 'x') {
    ic('bubble', false); gap(G * 0.6); label(p.replyCount, 400, 'muted'); gap(G * 1.7);
    ic('retweet', false); gap(G * 0.6); label(p.shareCount, 400, 'muted'); gap(G * 1.7);
    ic('heart', false, 'like'); gap(G * 0.6); label(p.likes, 400, 'muted', 'count'); gap(G * 1.7);
    ic('chart', true);
  }
  it.filter((x) => x.t === 'text').forEach((x, i) => { x.mk = `act[${i}]`; });
  return it;
}

export default {
  id: 'comment-card',
  name: 'Comment Card',
  category: 'UI Animation',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && d.type !== 'media' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    for (const k of OPTIONAL_TEXT) if (typeof settings[k] === 'string' && !settings[k].trim()) settings[k] = ' ';
    // MotionFast's avatarImages (it shows the first); a generic `images` list the same way
    const list = Array.isArray(params.avatarImages) && params.avatarImages.length ? params.avatarImages : (Array.isArray(params.images) ? params.images : []);
    const media = list.filter((u) => typeof u === 'string' && u).map((url) => ({ url }));
    return { settings, media };
  },
  // every distinct word of the comment and a space at its font; the handle, the time, the action labels, the +1
  measure({ settings }) {
    const I = inputs(settings);
    const { p, ts, family } = I;
    const out = [{ key: 'sp', text: ' ', font: family, size: ts, weight: Number(p.fontWeight) || 400 }];
    I.words.forEach((w, k) => out.push({ key: `w[${k}]`, text: w, font: family, size: ts, weight: Number(p.fontWeight) || 400 }));
    const one = (k, s, size, weight) => { if (s && Array.from(s).length <= 256) out.push({ key: k, text: s, font: family, size, weight }); };
    one('handle', p.handle, ts * 0.70, Number(p.handleWeight) || 700);
    one('when', p.timeText, ts * 0.66, 400);
    for (const it of actionItems(p, ts)) if (it.t === 'text') one(it.mk, it.str, it.size, it.weight);
    one('bump', p.likeBump, ts * 0.62 * 1.1, 700);
    return out;
  },
  build({ settings, frame, metrics }) {
    const I = inputs(settings);
    const { p, ts, family } = I;
    const { W, H } = frame;
    const warnings = [];
    const M = metrics || {};
    let estimated = 0;
    // a text's metrics as the host measured them, else 0.55 em a letter and a font box
    const metric = (k, s, size) => {
      const m = k && M[k];
      if (m && Number.isFinite(m.width)) return { width: m.width, ascent: num(m.ascent, size * 0.93), descent: num(m.descent, size * 0.24), middle: num(m.middle, size * 0.3) };
      if (s) estimated += 1;
      return { width: Array.from(String(s || '')).length * 0.55 * size, ascent: size * 0.93, descent: size * 0.24, middle: size * 0.3 };
    };
    // the canvas 'middle' line at y: a one-line text layer (centred on its font box) sits this far below it
    const dropOf = (m) => m.middle - (m.ascent - m.descent) / 2;
    const fw = Number(p.fontWeight) || 400, hw = Number(p.handleWeight) || 700;

    // ── timeline (MotionFast timeline(): a pure function of the settings) ──
    const s = 1 / Math.max(0.1, num(p.speed, 1));
    let nWords = 0, nChars = 0;
    I.paras.forEach((ws) => ws.forEach((w) => { nWords += 1; nChars += w.text.length; }));
    const U = { words: Math.max(1, nWords), chars: Math.max(1, nChars + Math.max(0, nWords - 1)) };
    const isType = p.textAnim === 'typewriter' || p.textAnim === 'charPop';
    const T = {};
    T.inDur = p.cardIn === 'none' ? 0 : Math.max(0.01, num(p.introDur, 0.65)) * s;
    T.inEnd = T.inDur;
    T.headStart = num(p.headerDelay, 0.55) * s;
    const headChars = p.handle.length + p.timeText.length + 1;
    const headRate = Math.max(1, num(p.headerSpeed, 33));
    T.headEnd = p.headerAnim === 'none' ? T.headStart : p.headerAnim === 'typewriter' ? T.headStart + (headChars / headRate) * s : T.headStart + 0.45 * s;
    T.textStart = num(p.textDelay, 0.42) * s;
    const rate = Math.max(1, num(p.charSpeed, 25));
    T.textEnd = p.textAnim === 'none' ? T.textStart
      : isType ? T.textStart + (U.chars / rate) * s
        : T.textStart + (U.words - 1) * num(p.wordStagger, 0.085) * s + num(p.wordDur, 0.5) * s;
    T.hasHi = p.highlight !== 'none';
    T.hiStart = T.textEnd + num(p.highlightGap, 0.15) * s;
    T.hiEnd = T.hasHi ? T.hiStart + Math.max(0.05, num(p.highlightDur, 0.55)) * s : T.textEnd;
    T.likeAt = Math.max(T.hiEnd, T.textEnd) + num(p.likeGap, 0.3) * s;
    T.likeEnd = p.likeAction ? T.likeAt + 0.75 * s : T.likeAt;
    T.settled = Math.max(T.inEnd, T.headEnd, T.textEnd, T.hiEnd, p.likeAction ? T.likeEnd : 0);
    T.outDur = p.cardOut === 'none' ? 0 : Math.max(0.01, num(p.outroDur, 0.62)) * s;
    T.outStart = T.settled + Math.max(0, num(p.hold, 1.4)) * s;
    T.total = T.outStart + T.outDur;
    const D = r4(Math.max(0.5, T.total));

    // ── layout in reference px (MotionFast metrics() / buildLayout()) ──
    const padX = ts * num(p.padX, 140) / 100;
    const R = {
      ts, avatar: p.avatarShape === 'none' ? 0 : ts * 2.55 * (num(p.avatarScale, 100) / 100), gapX: p.avatarShape === 'none' ? 0 : ts * 1.45,
      padL: padX, padR: padX * 1.5, padY: ts * num(p.padY, 100) / 100, handle: ts * 0.70, when: ts * 0.66, headH: ts * 0.95,
      headGap: ts * 0.42, lineH: ts * (num(p.lineHeight, 136) / 100), actGap: ts * 1.05, icon: ts * 1.10, count: ts * 0.62,
      radius: ts * num(p.cardRadius, 118) / 100, border: ts * num(p.borderWidth, 8) / 100,
      shBlur: ts * num(p.shadowSoftness, 128) / 100, shLift: ts * num(p.shadowLift, 44) / 100,
    };
    const spaceW = metric('sp', ' ', ts).width;
    const bodyM = metric('sp', ' ', ts);
    const maxW = Math.max(ts * 4, num(p.maxWidth, 1180));
    const lines = [];
    let wi = 0;
    for (const para of I.paras) {
      let cur = [], curW = 0;
      const flush = () => { lines.push({ words: cur, w: curW }); cur = []; curW = 0; };
      for (const w of para) {
        const ww = metric(I.keyOf.get(w.text), w.text, ts).width;
        if (cur.length && curW + spaceW + ww > maxW) flush();
        const x = curW + (cur.length ? spaceW : 0);
        cur.push({ ...w, x, w: ww, wi: wi++ });
        curW = x + ww;
      }
      flush();
    }
    if (p.highlight !== 'none' && !lines.some((l) => l.words.some((w) => w.hi))) lines.forEach((l) => l.words.forEach((w) => { w.hi = true; }));
    const handleM = metric('handle', p.handle, R.handle);
    const handleW = p.handle ? handleM.width : 0;
    const badgeW = p.verified ? R.handle * 1.25 : 0;
    const whenM = metric('when', p.timeText, R.when);
    const whenW = p.timeText ? whenM.width : 0;
    const headW = handleW + badgeW + (whenW ? ts * 0.32 + whenW : 0);
    const items = actionItems(p, ts);
    let actW = 0;
    for (const it of items) {
      if (it.t === 'text') { it.m = metric(it.mk, it.str, it.size); it.w = it.str ? it.m.width : 0; }
      actW += it.w;
    }
    const bodyW = Math.max(headW, actW, ...lines.map((l) => l.w));
    const cardW = R.padL + R.avatar + R.gapX + bodyW + R.padR;
    const headTop = R.padY;
    const textTop = headTop + R.headH + R.headGap;
    const textH = Math.max(R.lineH, lines.length * R.lineH);
    const actTop = textTop + textH + R.actGap;
    const contentH = actTop + (items.length ? R.icon : -R.actGap);
    const cardH = Math.max(contentH, R.padY + R.avatar) + R.padY;
    const s0 = H / REF_H;
    const k = Math.min(1, (W * clamp01(num(p.fitWidth, 88) / 100)) / Math.max(1, cardW * s0), (H * clamp01(num(p.fitHeight, 86) / 100)) / Math.max(1, cardH * s0));
    const S = s0 * k;
    const bodyX = R.padL + R.avatar + R.gapX;
    // a place in the card (reference px from its top-left) → Pan X / Y on the card null (% of the frame)
    const at = (u, v) => ({ panX: r6(((u - cardW / 2) * S / W) * 100), panY: r6(((v - cardH / 2) * S / H) * 100) });
    const cx = W / 2 + W * num(p.offsetX, 0) / 100, cy = H / 2 + H * num(p.offsetY, 0) / 100;

    // ── the card's opacity (MotionFast cardState().a) as an expression of the template's time, or null when 1 ──
    const a = clamp01(num(p.anticipate, 30) / 100);
    const ov = num(p.overshoot, 5) / 100;
    const leave0 = T.outStart + a * T.outDur, leaveD = Math.max(1e-4, (1 - a) * T.outDur);
    const eio = (X) => `(${X}<0.5?4*${X}*${X}*${X}:1-pow(2-2*${X},3)/2)`;
    // (extra: more factors of the same time, e.g. the action row's own fade-up)
    const alphaExpr = (f, extra = []) => {
      const tt = f > 0 ? `(time+${n(f)})` : 'time';
      const part = [];
      const lin = (t0, d) => `clamp((${tt}-${n(t0)})/${n(Math.max(1e-4, d))},0,1)`;
      for (const e of extra) part.push(e(lin));
      if (T.inDur > 0) {
        const share = { pop: 0.35, slideUp: 0.5, slideLeft: 0.5, flip: 0.4, unroll: 0.18 }[p.cardIn];
        if (share) part.push(lin(0, T.inDur * share));
        else if (p.cardIn === 'fade') part.push(`(1-pow(1-${lin(0, T.inDur)},3))`);
      }
      if (T.outDur > 0) {
        if (p.cardOut === 'pop' && a < 1) part.push(`(1-${eio(lin(leave0, leaveD))})`);
        else if (p.cardOut === 'slideDown' && a < 1) part.push(`(1-${lin(leave0, leaveD * 0.8)})`);
        else if (p.cardOut === 'fade') part.push(`(1-${eio(lin(T.outStart, T.outDur))})`);
      }
      return part.length ? part.join('*') : null;
    };
    // a layer's own opacity keys (or none) with the card's opacity multiplied in by a ƒx
    const withAlphaFx = (ly, f = 0, Dl = D, extra = []) => {
      const ex = alphaExpr(f, extra);
      if (!ex) return ly;
      const pk = ly.propertyKeyframes || {};
      ly.propertyKeyframes = { ...pk, opacity: pk.opacity || track(Dl, [[0, 1]]) };
      ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), opacity: fx(`value*${ex}`) };
      return ly;
    };
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const span = (t0, t1) => {
      const a0 = Math.max(0, Math.min(D - 0.1, Math.floor(t0 * 1e4) / 1e4));
      const a1 = Math.min(D, Math.max(a0 + 0.1, Math.ceil(t1 * 1e4) / 1e4));
      return a1 >= D - 1e-9 ? { freeStart: a0 } : { freeStart: a0, trimEnd: r4(a1 - a0) };
    };
    const lenOf = (ly) => (ly.trimEnd !== undefined ? ly.trimEnd : D - (ly.freeStart || 0));
    const layers = [];
    const push = (ly, extra = []) => { layers.push(withAlphaFx(ly, ly.freeStart || 0, lenOf(ly), extra)); return ly; };
    const textLayer = (o) => ({
      type: 'text', textContent: o.text, textColor: o.color, textFontFamily: family, textFontWeight: o.weight,
      textFontSizeUnit: 'px', textFontSize: r4(o.size * S), textAlign: o.align || 'center', textLineHeight: o.lineHeight || 1,
      ...(o.width ? { textWidthUnit: 'px', textWidthPx: r4(o.width * S) } : { textNoWrap: true }),
    });

    // ── the card null: in, overshoot, out ──
    const card = { key: 'card', type: 'null', name: 'Card', panX: r6(((cx - W / 2) / W) * 100), panY: r6(((cy - H / 2) / H) * 100), propertyKeyframes: {}, propertyKeyframeFx: {} };
    const ckf = card.propertyKeyframes, cfx = card.propertyKeyframeFx;
    const inEase = EASE_NAME[p.introEase] || 'Smooth';
    // keyed values past a property's range: the keys hold value / m, a ƒx multiplies back
    const moveTrack = (prop, entries) => {
      const big = Math.max(...entries.map((e) => Math.abs(e[1])));
      if (big <= 1150) { ckf[prop] = track(D, entries); return; }
      const m = Math.ceil(big / 1150);
      ckf[prop] = track(D, entries.map(([t, v, e, b]) => [t, v / m, e, b]));
      cfx[prop] = fx(`value*${m}`);
    };
    const decays = ov > 0 && (p.cardIn === 'expand' || p.cardIn === 'unroll');
    if (T.inDur > 0) {
      if (p.cardIn === 'expand') {
        // Scale X / Y run 0 → 1 on the In easing (keys hold 1 + the value: a scale key stops at 0.1)
        ckf.scaleX = track(D, [[0, 1, inEase], [T.inDur, 2]]);
        ckf.scaleY = track(D, [[0, 1, inEase], [T.inDur, 2]]);
        cfx.scaleX = fx('value-1'); cfx.scaleY = fx('value-1');
      } else if (p.cardIn === 'unroll') {
        ckf.scaleX = track(D, [[0, 1, inEase], [T.inDur * 0.62, 2]]);
        ckf.scaleY = track(D, [[0, 1, 'Hold'], [T.inDur * 0.34, 1, inEase], [T.inDur, 2]]);
        cfx.scaleX = fx('value-1'); cfx.scaleY = fx('value-1');
      } else if (p.cardIn === 'pop') {
        ckf.scaleX = track(D, [[0, 0.55, 'Back Out'], [T.inDur, 1]]);
        ckf.scaleY = track(D, [[0, 0.55, 'Back Out'], [T.inDur, 1]]);
      } else if (p.cardIn === 'slideLeft') {
        moveTrack('translateX', [[0, -cardW * 0.7 * S, 'AE Out (leave)'], [T.inDur, 0]]);
      } else if (p.cardIn === 'flip') {
        // MotionFast fakes the turn: a squash cos(x) and the near edge's gain 1 / (1 − |sin x| × 0.22); the keys hold
        // 1 + x / 100 (x the turn in degrees on backOut 1.1), the ƒx gives the squash
        const ks = [[0, 1 - 0.78, 'Custom', BACK(1.1)], [T.inDur, 1]];
        ckf.scaleX = track(D, ks); ckf.scaleY = track(D, ks);
        const x = `(value-1)*${n(Math.PI * 100 / 180)}`;
        cfx.scaleX = fx(`1/(1-abs(sin(${x}))*0.22)`);
        cfx.scaleY = fx(`cos(${x})/(1-abs(sin(${x}))*0.22)`);
      }
    }
    // the out: keys hold 1 + MotionFast's anticipation × leave; the ƒx multiplies the overshoot that settles
    // the slides: up in (aeOut), down out (aeIn over the leave)
    const ty = [];
    if (T.inDur > 0 && p.cardIn === 'slideUp') ty.push([0, cardH * 0.55 * S, 'AE Out (leave)'], [T.inDur, 0, 'Hold']);
    if (T.outDur > 0 && p.cardOut === 'slideDown' && a < 1) {
      if (!ty.length) ty.push([0, 0, 'Hold']);
      ty.push([leave0, 0, 'AE In (arrive)'], [T.outStart + T.outDur, cardH * 0.8 * S]);
    }
    if (ty.length) moveTrack('translateY', ty);
    if (T.outDur > 0 && (p.cardOut === 'shrink' || p.cardOut === 'pop')) {
      const o0 = T.outStart, oA = T.outStart + a * T.outDur, o1 = T.outStart + T.outDur;
      const end = p.cardOut === 'shrink' ? 0 : p.cardOut === 'pop' ? 1.25 * (a > 0 ? 1 + ov : 1) : null;   // (no anticipation: no swell)
      if (end !== null) {
        const ent = [[0, 2, 'Hold']];
        if (a > 0) ent.push([o0, 2, 'Custom', QUAD_OUT], [oA, 2 + ov, a < 1 ? (p.cardOut === 'pop' ? 'Ease Out' : 'Smooth') : 'Linear']);
        else ent.push([o0, 2, p.cardOut === 'pop' ? 'Ease Out' : 'Smooth']);
        if (a < 1) ent.push([o1, 1 + end]);
        ckf.scale = track(D, ent);
        cfx.scale = fx(decays ? `(value-1)*(time<${n(T.inEnd)}?${n(1 + ov)}:1+${n(ov)}*exp(-(time-${n(T.inEnd)})/${n(1.6 * s)}))` : 'value-1');
      }
    }
    if (decays && !ckf.scale) {
      ckf.scale = track(D, [[0, 1]]);
      cfx.scale = fx(`time<${n(T.inEnd)}?${n(1 + ov)}:1+${n(ov)}*exp(-(time-${n(T.inEnd)})/${n(1.6 * s)})`);
    }
    if (!Object.keys(cfx).length) delete card.propertyKeyframeFx;
    if (!Object.keys(ckf).length) delete card.propertyKeyframes;
    layers.push(card);

    // ── plate ──
    if (p.skin !== 'none') {
      const op = clamp01(num(p.cardOpacity, 100) / 100);
      const sh = clamp01(num(p.shadow, 55) / 100);
      const rect = (w, h, r) => ({ shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(w * S), shapeHeightPx: r4(h * S), borderRadius: r4(Math.max(0, Math.min(r, Math.min(w, h) / 2)) * S) });
      const shadowOf = () => [{ x: 0, y: r4(R.shLift * S), blur: r4(Math.max(0, R.shBlur) * S), spread: 0, color: `rgba(0,0,0,${r4(sh)})`, inset: false }];
      // CSS linear-gradient for MotionFast's canvas gradient from (x0, y0) to (x1, y1) in the box (w × h, from its top-left)
      const cssLinear = (w, h, x0, y0, x1, y1, stops) => {
        const vx = x1 - x0, vy = y1 - y0, len = Math.hypot(vx, vy) || 1;
        const deg = (Math.atan2(vx, -vy) * 180) / Math.PI;
        const dx = vx / len, dy = vy / len;
        const L = Math.abs(w * dx) + Math.abs(h * dy);
        const at0 = ((x0 - w / 2) * dx + (y0 - h / 2) * dy) / L + 0.5;
        return `linear-gradient(${r4(deg)}deg, ${stops.map(([o, c]) => `${c} ${r4((at0 + (o * len) / L) * 100)}%`).join(', ')})`;
      };
      const w = cardW, h = cardH;
      let fill = { shapeFillColor: withAlpha(p.cardColor, op) };
      if (p.skin === 'outline') fill = { shapeFillColor: withAlpha(p.cardColor, op * 0.18) };
      else if (p.skin === 'glass') {
        const css = cssLinear(w, h, 0, 0, 0, h, [[0, withAlpha(p.cardColor, op * 0.78)], [1, withAlpha(p.cardColor, op * 0.52)]]);
        fill = { shapeFillColor: withAlpha(p.cardColor, op * 0.65), shapeBackground: { type: 'gradient', solidColor: p.cardColor, gradientCss: css } };
      } else if (p.skin === 'gradient') {
        const css = cssLinear(w, h, 0, 0, w, h, [[0, withAlpha(p.cardColor, op)], [1, withAlpha(p.cardColor2, op)]]);
        fill = { shapeFillColor: withAlpha(p.cardColor, op), shapeBackground: { type: 'gradient', solidColor: p.cardColor, gradientCss: css } };
      }
      const opaque = (p.skin === 'solid' && op >= 1 && rgbOf(p.cardColor).a >= 1) || (p.skin === 'gradient' && op >= 1 && rgbOf(p.cardColor).a >= 1 && rgbOf(p.cardColor2).a >= 1);
      // MotionFast fills a black copy of the plate with the shadow first: under an opaque plate only its shadow shows
      if (sh > 0 && !opaque) push({ key: 'shadow', type: 'shape', name: 'Shadow', ...child('card'), ...at(w / 2, h / 2), ...rect(w, h, R.radius), shapeFillColor: '#000000', shadows: shadowOf() });
      push({ key: 'plate', type: 'shape', name: 'Plate', ...child('card'), ...at(w / 2, h / 2), ...rect(w, h, R.radius), ...fill, ...(sh > 0 && opaque ? { shadows: shadowOf() } : {}) });
      if (p.skin === 'glass') {
        // the light rake across the top third: white 16 % → clear at 55 % of the way to (0.55 w, h)
        const css = cssLinear(w, h, 0, 0, w * 0.55, h, [[0, `rgba(255,255,255,${r4(0.16 * op)})`], [0.55, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]);
        push({ key: 'rake', type: 'shape', name: 'Glass rake', ...child('card'), ...at(w / 2, h / 2), ...rect(w, h, R.radius), shapeFillColor: 'rgba(255,255,255,0)', shapeBackground: { type: 'gradient', solidColor: '#ffffff', gradientCss: css } });
      }
      if (p.skin === 'bubble') {
        // the tail, bottom-left under the avatar column (MotionFast's two quadratic curves), a picture
        const tw = ts * 1.15, th = ts * 0.95;
        const tx = Math.min(w * 0.5, R.padL + R.avatar * 0.4);
        const bx0 = tx - tw * 0.12, bx1 = tx + tw, by0 = h - 1, by1 = h + th;
        const bw = bx1 - bx0, bh = by1 - by0;
        const P = (x, y) => `${r4(x - bx0)} ${r4(y - by0)}`;
        const d = `M${P(tx, h - 1)}L${P(tx + tw, h - 1)}Q${P(tx + tw * 0.35, h + th * 0.35)} ${P(tx - tw * 0.12, h + th)}Q${P(tx + tw * 0.12, h + th * 0.28)} ${P(tx + tw * 0.06, h - 1)}Z`;
        push({ key: 'tail', type: 'image', name: 'Bubble tail', ...child('card'), ...at(bx0 + bw / 2, by0 + bh / 2), zoom: r6(1 / SS),
          src: svgUrl(bw * S * SS, bh * S * SS, `0 0 ${r4(bw)} ${r4(bh)}`, `<path d="${d}" fill="${esc(withAlpha(p.cardColor, op))}"/>`) });
      }
      const bw = R.border, bo = clamp01(num(p.borderOpacity, 0) / 100);
      if (bw > 0 && bo > 0) {
        // MotionFast strokes the plate inset by half the width (inside the plate); the app strokes on the outline
        push({ key: 'border', type: 'shape', name: 'Border', ...child('card'), ...at(w / 2, h / 2), ...rect(w - bw, h - bw, Math.max(0, R.radius - bw / 2)),
          shapeFillColor: 'rgba(0,0,0,0)', borderWidth: r4(bw * S), borderColor: withAlpha(p.borderColor, bo) });
      }
    }

    // ── avatar (media 0; the example disc without one) ──
    const stagger = p.contentIn === 'stagger' && p.cardIn !== 'none';
    const avatarBox = (d) => ({ w: r4(d * S), h: r4(d * S), fit: 'cover', radius: r4((p.avatarShape === 'square' ? 0 : p.avatarShape === 'rounded' ? d * 0.28 : d / 2) * S) });
    const exampleAvatar = (d) => avatarPicture(d * S, p.avatarColor);
    if (R.avatar) {
      const ly = { key: 'avatar', type: 'image', name: 'Avatar', media: 0, src: exampleAvatar(R.avatar), box: avatarBox(R.avatar), photoSlot: { note: 'Avatar' }, ...child('card'), ...at(R.padL + R.avatar / 2, R.padY + R.avatar / 2) };
      if (stagger) {
        const t0 = T.inEnd * 0.55, d = 0.4 * s;
        ly.propertyKeyframes = { scale: track(D, [[0, 0.6, 'Hold'], [t0, 0.6, 'Back Out'], [t0 + d, 1]]), opacity: track(D, [[0, 0, 'Hold'], [t0, 0], [t0 + 0.3 * d, 1]]) };
      }
      push(ly);
    }

    // ── header: handle, seal, time ──
    const headBase = headTop + R.headH * 0.78;
    const headLayers = [];
    if (p.handle) {
      headLayers.push({ key: 'handle', name: 'Handle', ...textLayer({ text: p.handle, color: p.handleColor, weight: hw, size: R.handle }), ...child('card'),
        ...at(bodyX + handleW / 2, headBase - (handleM.ascent - handleM.descent) / 2) });
    }
    if (p.verified) {
      const px = R.handle * 0.92;
      headLayers.push({ key: 'badge', type: 'image', name: 'Verified', src: sealPicture(px * S, p.accent), zoom: r6(1 / SS), ...child('card'), ...at(bodyX + handleW + R.handle * 0.62, headBase - R.handle * 0.34) });
    }
    if (p.timeText) {
      headLayers.push({ key: 'time', name: 'Time', ...textLayer({ text: p.timeText, color: p.mutedColor, weight: 400, size: R.when }), ...child('card'),
        ...at(bodyX + handleW + badgeW + ts * 0.32 + whenW / 2, headBase - (whenM.ascent - whenM.descent) / 2) });
    }
    const hs = T.headStart;
    for (const ly of headLayers) {
      const pk = {};
      if (p.headerAnim === 'typewriter') {
        // nChars = round(headQ × (handle + 1 + time)): character i shows from headStart + (i + ½) / rate
        if (ly.key === 'badge') {
          const tb = hs + Math.max(0, p.handle.length - 0.5) / headRate * s;
          pk.opacity = track(D, [[0, 0, 'Hold'], [Math.max(1e-3, tb - 1e-3), 1]]);
        } else {
          const first = ly.key === 'handle' ? 0.5 : p.handle.length + 1.5;
          ly.textAnimators = [{ aid: 'a1', name: 'Type', enabled: true,
            range: { drive: 'time', animate: 'in', basedOn: 'chars', order: 'forward', delay: r4(hs + (first / headRate) * s), stagger: r4(s / headRate), duration: 0, curve: 'Linear' },
            effects: [{ pid: 'p1', type: 'opacity', enabled: true, opacity: 0 }] }];
        }
      } else if (p.headerAnim === 'fade') {
        pk.opacity = track(D, [[0, 0, 'Hold'], [hs, 0, 'Ease Out'], [hs + 0.45 * s, 1]]);
      } else if (p.headerAnim === 'slideDown') {
        pk.opacity = track(D, [[0, 0, 'Hold'], [hs, 0], [hs + 0.225 * s, 1]]);
        pk.translateY = track(D, [[0, -ts * 0.6 * S, 'Hold'], [hs, -ts * 0.6 * S, 'AE Out (leave)'], [hs + 0.45 * s, 0]]);
      }
      if (ly.key === 'badge' && (p.headerAnim === 'fade' || p.headerAnim === 'slideDown')) {
        // the seal grows lerp(0.6, 1, backOut) over the last 40 % of the header's move
        pk.scale = track(D, [[0, 0.6, 'Hold'], [hs + 0.27 * s, 0.6, 'Back Out'], [hs + 0.45 * s, 1]]);
      }
      if (Object.keys(pk).length) ly.propertyKeyframes = pk;
      push(ly);
    }

    // ── highlight plates (behind the words): one per run of marked words, wiping in on AE Smooth ──
    if (T.hasHi) {
      const runs = [];
      lines.forEach((ln, li) => {
        let cur = null;
        ln.words.forEach((w) => {
          if (w.hi) { if (cur) cur.x1 = w.x + w.w; else cur = { line: li, x0: w.x, x1: w.x + w.w }; } else if (cur) { runs.push(cur); cur = null; }
        });
        if (cur) runs.push(cur);
      });
      const total = runs.reduce((acc, r) => acc + (r.x1 - r.x0), 0) || 1;
      let acc = 0;
      runs.forEach((r) => { r.t0 = acc / total; acc += r.x1 - r.x0; r.t1 = acc / total; });
      const fs = ts;
      const hdur = T.hiEnd - T.hiStart;
      runs.forEach((r, i) => {
        if (layers.length > 380) return;
        const y = textTop + r.line * R.lineH;
        const box = { x: bodyX + r.x0, y, w: r.x1 - r.x0, h: R.lineH };
        const st = p.highlight;
        const b = st === 'marker' ? (() => { const hh = box.h * 0.74; return { x: box.x - fs * 0.22, y: box.y + (box.h - hh) / 2 + fs * 0.06, w: box.w + fs * 0.44, h: hh, r: hh / 2, alpha: 0.92 }; })()
          : st === 'underline' ? { x: box.x - fs * 0.04, y: box.y + box.h - fs * 0.20, w: box.w + fs * 0.08, h: fs * 0.16, r: fs * 0.07 }
            : st === 'box' ? { x: box.x - fs * 0.20, y: box.y + fs * 0.02, w: box.w + fs * 0.40, h: box.h - fs * 0.04, r: fs * 0.24 }
              : st === 'glow' ? { x: box.x - fs * 0.22, y: box.y + fs * 0.02, w: box.w + fs * 0.44, h: box.h - fs * 0.04, r: fs * 0.34 }
                : { x: box.x - fs * 0.05, y: box.y + fs * 0.08, w: box.w + fs * 0.10, h: box.h - fs * 0.16, r: fs * 0.06 };
        // the run's share of the wipe: that piece of AE Smooth, exactly; the plate grows from its left edge
        const sc = subCurve(AE_SMOOTH, r.t0, r.t1);
        const ta = T.hiStart + hdur * sc.xa, tb = T.hiStart + hdur * sc.xb;
        const w0 = 0.05 / S;   // (a hair: MotionFast's plate starts from nothing)
        const wTrack = [[0, w0 * S, 'Hold'], [ta, w0 * S, 'Custom', sc.bezier], [tb, b.w * S]];
        const xTrack = [[0, -(b.w - w0) / 2 * S, 'Hold'], [ta, -(b.w - w0) / 2 * S, 'Custom', sc.bezier], [tb, 0]];
        const ly = {
          key: `hl[${i}]`, type: 'shape', name: `Highlight ${i + 1}`, ...child('card'), ...at(b.x + b.w / 2, b.y + b.h / 2), ...span(ta, D),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(b.w * S), shapeHeightPx: r4(b.h * S), borderRadius: r4(b.r * S),
        };
        const f = ly.freeStart || 0, Dl = lenOf(ly);
        const rel = (e) => e.filter(([t]) => t >= f - 1e-9).map(([t, ...rest]) => [t - f, ...rest]);
        ly.propertyKeyframes = { shapeWidthPx: track(Dl, rel(wTrack)), translateX: track(Dl, rel(xTrack)) };
        if (st === 'box') Object.assign(ly, { shapeFillColor: 'rgba(0,0,0,0)', borderWidth: r4(Math.max(1, fs * 0.075) * S), borderColor: p.highlightColor });
        else if (st === 'glow') Object.assign(ly, { shapeFillColor: withAlpha(p.highlightColor, 0.42), shadows: [{ x: 0, y: 0, blur: r4(fs * 1.5 * S), spread: 0, color: withAlpha(p.highlightColor, 0.9), inset: false }, { x: 0, y: 0, blur: r4(fs * 0.5 * S), spread: 0, color: withAlpha(p.highlightColor, 0.9), inset: false }] });
        else Object.assign(ly, { shapeFillColor: withAlpha(p.highlightColor, b.alpha == null ? 1 : b.alpha) });
        push(ly);
      });
    }

    // ── the comment: one text layer, its lines broken where MotionFast breaks them ──
    // (a break keeps its space at the line's end: Text Animators count it, as MotionFast's typing does)
    const bodyText = lines.map((ln) => ln.words.map((w) => w.text).join(' ')).join(' \n');
    const widest = Math.max(1, ...lines.map((l) => l.w));
    const boxW = widest + spaceW * 2 + ts;   // wider than any line with its trailing space: the layer never wraps again
    if (bodyText.trim()) {
      const nRows = Math.max(1, lines.length);
      // animated, nothing of it shows before the comment's delay: the layer starts there (so a caret waits too)
      const ly = {
        key: 'body', name: 'Comment', ...textLayer({ text: bodyText, color: p.textColor, weight: fw, size: ts, align: 'left', lineHeight: r6(R.lineH / ts), width: boxW }),
        ...child('card'), ...at(bodyX + boxW / 2, textTop + (nRows * R.lineH) / 2 + dropOf(bodyM)),
        ...(p.textAnim !== 'none' && T.textStart > 0 ? span(T.textStart, D) : {}),
      };
      const t0 = T.textStart - (ly.freeStart || 0);   // the animators' delay from the layer's start
      const ws = num(p.wordStagger, 0.085) * s, wd = num(p.wordDur, 0.5) * s;
      const anim = (aid, name, basedOn, delay, stagger, duration, curve, effects, extra = {}) => ({
        aid, name, enabled: true,
        range: { drive: 'time', animate: 'in', basedOn, order: 'forward', delay: r4(delay), stagger: r4(stagger), duration: r4(duration), ...(Array.isArray(curve) ? { curve: 'Custom', bezier: curve.map(r4) } : { curve }), ...extra },
        effects: effects.map((e, i) => ({ pid: `p${i + 1}`, enabled: true, ...e })),
      });
      const fade = (share) => anim('a2', 'Fade', 'words', t0, ws, wd * share, 'Linear', [{ type: 'opacity', opacity: 0 }]);
      const px = (v) => r4(v * S);
      const A = p.textAnim;
      if (A === 'typewriter') {
        ly.textAnimators = [anim('a1', 'Type', 'chars', t0, s / rate, 0, 'Linear', [{ type: 'opacity', opacity: 0 },
          ...(p.cursor ? [{ type: 'caret', style: 'bar', ownColor: true, color: p.accent, width: r4(Math.max(1.5, ts * 0.07) * S), blink: 1 }] : [])])];
      } else if (A === 'charPop') {
        ly.textAnimators = [
          anim('a1', 'Pop', 'chars', t0, s / rate, 0.24 * s, BACK(2.2), [{ type: 'scale', scale: 40, x: 100, y: 100 }]),
          anim('a2', 'Fade', 'chars', t0, s / rate, 0.072 * s, 'Linear', [{ type: 'opacity', opacity: 0 },
            ...(p.cursor ? [{ type: 'caret', style: 'bar', ownColor: true, color: p.accent, width: r4(Math.max(1.5, ts * 0.07) * S), blink: 1 }] : [])]),
        ];
      } else if (A === 'pop') {
        ly.textAnimators = [anim('a1', 'Pop', 'words', t0, ws, wd, 'AE In (arrive)', [{ type: 'position', x: 0, y: px(ts * 0.42), z: 0 }, { type: 'scale', scale: 80, x: 100, y: 100 }, { type: 'blur', amount: px(ts * 0.18) }]), fade(0.45)];
      } else if (A === 'slideUp') {
        ly.textAnimators = [anim('a1', 'Slide', 'words', t0, ws, wd, 'AE Smooth', [{ type: 'position', x: 0, y: px(ts * 1.10), z: 0 }]), fade(0.55)];
      } else if (A === 'fadeBlur') {
        ly.textAnimators = [anim('a1', 'Blur', 'words', t0, ws, wd, 'AE In (arrive)', [{ type: 'scale', scale: 104, x: 100, y: 100 }, { type: 'blur', amount: px(ts * 0.30) }]), fade(0.5)];
      } else if (A === 'scaleIn') {
        ly.textAnimators = [anim('a1', 'Scale', 'words', t0, ws, wd, 'Back Out', [{ type: 'scale', scale: 30, x: 100, y: 100 }]), fade(0.4)];
      } else if (A === 'wave') {
        ly.textAnimators = [anim('a1', 'Wave', 'words', t0, ws, wd, 'Elastic', [{ type: 'position', x: 0, y: px(ts * 0.85), z: 0 }, { type: 'rotation', angle: 6 }]), fade(0.3)];
      } else if (A === 'flipUp') {
        ly.textAnimators = [anim('a1', 'Flip', 'words', t0, ws, wd, BACK(1.4), [{ type: 'scale', scale: 100, x: 100, y: 5 }]), fade(0.25)];
      } else if (A === 'dropIn') {
        ly.textAnimators = [anim('a1', 'Drop', 'words', t0, ws, wd, BACK(1.6), [{ type: 'position', x: 0, y: px(-ts * 1.2), z: 0 }]), fade(0.3)];
      } else if (A === 'maskUp') {
        ly.textAnimators = [anim('a1', 'Wipe up', 'words', t0, ws, wd, 'Expo Out', [{ type: 'position', x: 0, y: px(ts * 1.05), z: 0 }], { mask: true })];
      }
      push(ly);
    }

    // ── the action row ──
    if (items.length) {
      const rowY = actTop + R.icon / 2;
      const likeCol = (p.actions === 'youtube' || p.actions === 'likes') ? p.accent : p.heartColor;
      const liked = !!p.likeAction;
      const la = T.likeAt;
      // "Lands after the card": the row fades up after the plate (power2Out, aeOut over 0.35 s from 75 % of the in)
      const a0 = T.inEnd * 0.75, ad = 0.35 * s;
      let rowParent = 'card';
      if (stagger) {
        layers.push({ key: 'actions', type: 'null', name: 'Actions', ...child('card'), propertyKeyframes: { translateY: track(D, [[0, ts * 0.5 * S, 'Hold'], [a0, ts * 0.5 * S, 'AE Out (leave)'], [a0 + ad, 0]]) } });
        rowParent = 'actions';
      }
      // (its opacity: power2Out of the row's appear, a factor of the layer's opacity ƒx)
      const rowLayer = (ly) => push(ly, stagger && (ly.freeStart || 0) < a0 + ad ? [(lin) => `(1-pow(1-${lin(a0, ad)},3))`] : []);
      let x = bodyX;
      items.forEach((it, i) => {
        if (it.t === 'gap') { x += it.w; return; }
        if (it.t === 'text') {
          if (it.str) {
            const ly = { key: `act[${i}]`, name: it.key === 'count' ? 'Like count' : 'Label', ...textLayer({ text: it.str, color: it.colorKey === 'muted' ? p.mutedColor : p.textColor, weight: it.weight, size: it.size }),
              ...child(rowParent), ...at(x + it.w / 2, rowY + dropOf(it.m)) };
            if (it.key === 'count' && liked) {
              // on the like: the count turns accent, jumps 0.35 em up and settles on backOut, from 1.18× on easeOutCubic
              const q = 0.3 * s;
              ly.propertyKeyframes = {
                textColor: track(D, [[0, ly.textColor, 'Hold'], [la, p.accent]]),
                translateY: track(D, [[0, 0, 'Hold'], [la, -ts * 0.35 * S, 'Back Out'], [la + q, 0]]),
                scale: track(D, [[0, 1, 'Hold'], [la, 1.18, 'Ease Out'], [la + q, 1]]),
              };
            }
            rowLayer(ly);
          }
          x += it.w;
          return;
        }
        const ix = x + it.w / 2;
        if (it.t === 'heartBadge') {
          // the "creator liked this" badge: a mini avatar with a heart at its corner
          // (the avatar's slot: one picture for both, so the badge takes the avatar's box and a Scale down to its size)
          const d = it.w * 0.82;
          const big = R.avatar || d;
          rowLayer({ key: 'badgeAvatar', type: 'image', name: 'Badge avatar', media: 0, src: exampleAvatar(big), box: { w: r4(big * S), h: r4(big * S), fit: 'cover', radius: r4(big / 2 * S) },
            ...child(rowParent), ...at(ix, rowY), propertyKeyframes: { scale: track(D, [[0, d / big]]) } });
          const hp = it.w * 0.62;
          layers.push({ key: 'badgeHeartPop', type: 'null', name: 'Badge heart', ...child(rowParent), ...at(ix + d * 0.34, rowY + d * 0.32),
            ...(liked ? { propertyKeyframes: { scale: track(D, [[0, 1, 'Hold'], [la, 0.5, 'Back Out'], [la + (0.42 / 1.4) * s, 1]]) } } : {}) });
          rowLayer({ key: 'badgeHeart', type: 'image', name: 'Badge heart', src: iconPicture('heart', hp * S, p.heartColor, true), zoom: r6(1 / SS), ...child('badgeHeartPop') });
          x += it.w;
          return;
        }
        // an icon; the like icon pops 1 → 1.32 → 1 (sin) over 0.42 s and swaps to its liked look at the like
        const isLike = it.key === 'like';
        if (isLike && liked) {
          const q = 0.42 * s;
          layers.push({ key: 'likePop', type: 'null', name: 'Like', ...child(rowParent), ...at(ix, rowY),
            propertyKeyframes: { scale: track(D, [[0, 1, 'Hold'], [la, 1, 'Sine Out'], [la + q / 2, 1.32, 'Sine In'], [la + q, 1]]) } });
          rowLayer({ key: `icon[${i}]`, type: 'image', name: 'Like icon', src: iconPicture(it.name, it.w * S, p.iconColor, it.filled), zoom: r6(1 / SS), ...child('likePop'), ...span(0, la) });
          rowLayer({ key: 'liked', type: 'image', name: 'Liked icon', src: iconPicture(it.name, it.w * S, likeCol, true), zoom: r6(1 / SS), ...child('likePop'), ...span(la, D) });
          if (p.likeBump) {
            // the "+1" flicks up and right into the gap, fading (0.7 s)
            const bm = metric('bump', p.likeBump, R.count * 1.1);
            const q2 = 0.7 * s;
            const ly = { key: 'bump', name: 'Like +1', ...textLayer({ text: p.likeBump, color: likeCol, weight: 700, size: R.count * 1.1 }), ...child(rowParent),
              ...at(ix, rowY - R.icon * 0.55 + dropOf(bm)), ...span(la, la + q2) };
            const Dl = lenOf(ly);
            ly.propertyKeyframes = {
              translateX: track(Dl, [[0, 0, 'Ease Out'], [q2, ts * 0.72 * S]]),
              translateY: track(Dl, [[0, 0, 'Ease Out'], [q2, -ts * 0.5 * S]]),
              opacity: track(Dl, [[0, 0.95, 'Custom', QUAD_OUT], [q2, 0]]),
            };
            rowLayer(ly);
          }
        } else {
          rowLayer({ key: `icon[${i}]`, type: 'image', name: isLike ? 'Like icon' : 'Icon', src: iconPicture(it.name, it.w * S, p.iconColor, it.filled), zoom: r6(1 / SS), ...child(rowParent), ...at(ix, rowY) });
        }
        x += it.w;
      });
    }

    if (estimated) warnings.push('No text metrics from the host: the card is laid out from an estimate (0.55 em a letter); words may overlap or gap.');
    return { duration: D, layers, warnings };
  },
};
