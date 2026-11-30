// Social Post (MotionFast `social-post`): a Threads / X style post card that builds itself: the plate unfurls from a
// small rounded square into a header pill, the header staggers in, then the card opens out to reveal the post's text,
// its picture, the action icons and live reply / like counters; the like is tapped with a burst.
//
// Built from ordinary layers, every retypable word a text layer:
//   Card            a null at the frame's centre (+ offset): the Pop / Slide in and the Out (Scale, Position Y)
//   Plate / Clip    the card (its width and height keyed as it unfurls and opens, its top-left pinned) and a copy of
//                   it that every layer inside uses as its track matte (MotionFast clips the content to the card)
//   Avatar          the photo slot media 0 (round), growing with the card; Picture = media 1 (its rounded box revealed
//                   top-down by a matte); Reply avatar k = media 2 + k
//   Name / Time / Post line k / Counts    TEXT layers; #tags and @mentions are coloured by Fill animators on their
//                   words; the counts are one text layer with two COUNTER tokens (the app counts them)
//   Seal / More / icons     small pictures; the like's burst = a ring, eight dashes and six dots (shapes)
// Everything that moves follows MotionFast's own functions (AE ease / easeOut / AE Smooth, the reveal of each row when
// the opening card uncovers it); a piece that is one eased move is keyed on the app's curve, the rest fitted.
//
// Text widths: the post wraps to the column, the header row places the seal after the name, so the script asks the
// host to measure (measure(): every distinct word of the post and a space, the name, the time) and build() reads
// `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/socialPost.js).
const WEIGHTS = [{ value: 400, label: 'Regular' }, { value: 600, label: 'Semibold' }, { value: 700, label: 'Bold' }, { value: 800, label: 'Extra Bold' }, { value: 900, label: 'Black' }];
const NUM_FORMATS = [{ value: 'plain', label: 'Whole number' }, { value: 'decimal', label: '1 decimal' }, { value: 'compact', label: 'Compact (1.4K / 2.1M)' }];
const D0 = {
  username: 'Chloe Nicole', verified: true, postTime: '15h',
  text: 'Tune into the world of music with our all new wireless headphones. Enjoy your favorite tunes without compromising on quality or comfort Shop now for the best deals  #fashion #dealsandsteals',
  showMedia: true, mediaWidth: 54, mediaHeight: 300, placeholderColor: '#1d9bf1',
  showActions: true, showCounts: true,
  repliesStart: 0, repliesEnd: 128, repliesFormat: 'plain', repliesSuffix: ' replies',
  likesStart: 0, likesEnd: 14500, likesFormat: 'compact', likesSuffix: ' likes',
  countStart: 1.6, countEnd: 3.4, replyAvatars: 1,
  inAnimation: 'grow', growDuration: 1.15, expandStart: 1.7, mediaStart: 1.7, likeTime: 2.8, likeBurst: true, threadLine: true, threadLineExtra: 0,
  outAnimation: false, outDelay: 4.2, holdAfter: 0.8,
  cardWidth: 1330, cardRadius: 44, cardColor: '#ffffff', cardOpacity: 100, strokeSize: 0, strokeColor: '#e6e6e6', strokeOpacity: 100,
  textColor: '#141414', mutedColor: '#9a9a9a', iconColor: '#141414', likeColor: '#f9492d', verifiedColor: '#1d9bf1', linkColor: '#1d9bf1',
  shadow: true, shadowColor: '#000000', shadowOpacity: 18, shadowDirection: 180, shadowDistance: 22, shadowSoftness: 60,
  fontFamily: 'Helvetica', fontWeight: 600, textSize: 33, frameFill: 84, globalScale: 100, posX: 0, posY: 0,
};
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const text = (key, label) => ({ key, type: 'text', label, default: D0[key] });
const sw = (key, label) => ({ key, type: 'switch', label, default: D0[key] });
const fields = [
  { type: 'group', key: 'gPost', label: 'Post' },
  text('username', 'Username'),
  sw('verified', 'Verified badge'),
  text('postTime', 'Post time'),
  { key: 'text', type: 'textarea', label: 'Post text', default: D0.text, rows: 5 },
  { key: 'media', type: 'media', label: 'Avatar, the post\'s picture, reply avatars (in this order)', slots: { from: 'media', max: 5 }, accept: 'media', ifFewer: 'keep' },
  { type: 'group', key: 'gMedia', label: 'Media' },
  sw('showMedia', 'Show media'),
  range('mediaWidth', 'Media width', 10, 100, 1, { suffix: '%' }),
  range('mediaHeight', 'Media height', 0, 900, 5),
  color('placeholderColor', 'Placeholder colour'),
  { type: 'group', key: 'gCounts', label: 'Counts' },
  sw('showActions', 'Action icons'),
  sw('showCounts', 'Counts row'),
  range('repliesStart', 'Replies — start', 0, 100000, 1),
  range('repliesEnd', 'Replies — end', 0, 100000, 1),
  text('repliesSuffix', 'Replies suffix'),
  { key: 'repliesFormat', type: 'select', label: 'Replies format', default: D0.repliesFormat, options: NUM_FORMATS },
  range('likesStart', 'Likes — start', 0, 1000000, 10),
  range('likesEnd', 'Likes — end', 0, 1000000, 10),
  text('likesSuffix', 'Likes suffix'),
  { key: 'likesFormat', type: 'select', label: 'Likes format', default: D0.likesFormat, options: NUM_FORMATS },
  range('countStart', 'Count start', 0, 10, 0.05, { suffix: 's' }),
  range('countEnd', 'Count end', 0, 10, 0.05, { suffix: 's' }),
  range('replyAvatars', 'Reply avatars', 0, 3, 1),
  { type: 'group', key: 'gCard', label: 'Card' },
  range('cardWidth', 'Card width', 600, 2200, 10),
  range('cardRadius', 'Card roundness', 0, 120, 1),
  color('cardColor', 'Card colour'),
  range('cardOpacity', 'Card opacity', 0, 100, 1, { suffix: '%' }),
  range('strokeSize', 'Stroke size', 0, 12, 0.5),
  color('strokeColor', 'Stroke colour'),
  range('strokeOpacity', 'Stroke opacity', 0, 100, 1, { suffix: '%' }),
  { type: 'group', key: 'gColor', label: 'Colours' },
  color('textColor', 'Text'),
  color('mutedColor', 'Muted'),
  color('iconColor', 'Icons'),
  color('likeColor', 'Like'),
  color('verifiedColor', 'Verified'),
  color('linkColor', '#tags / @mentions'),
  { type: 'group', key: 'gShadow', label: 'Shadow' },
  sw('shadow', 'Shadow'),
  color('shadowColor', 'Shadow colour'),
  range('shadowOpacity', 'Shadow opacity', 0, 100, 1, { suffix: '%' }),
  range('shadowDirection', 'Shadow direction', 0, 360, 1, { suffix: '°' }),
  range('shadowDistance', 'Shadow distance', 0, 120, 1),
  range('shadowSoftness', 'Shadow softness', 0, 200, 1),
  { type: 'group', key: 'gType', label: 'Typeface' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  { key: 'fontWeight', type: 'select', label: 'Name weight', default: D0.fontWeight, options: WEIGHTS },
  range('textSize', 'Text size', 20, 70, 1),
  { type: 'group', key: 'gLayout', label: 'Layout' },
  range('frameFill', 'Frame fill', 30, 100, 1, { suffix: '%' }),
  range('globalScale', 'Scale', 20, 220, 1, { suffix: '%' }),
  range('posX', 'Offset X', -960, 960, 2),
  range('posY', 'Offset Y', -960, 960, 2),
  { type: 'group', key: 'gAnim', label: 'Animation' },
  { key: 'inAnimation', type: 'select', label: 'In animation', default: D0.inAnimation, options: [{ value: 'grow', label: 'Grow (build)' }, { value: 'pop', label: 'Pop scale' }, { value: 'slideUp', label: 'Slide up + fade' }, { value: 'fade', label: 'Fade only' }] },
  range('growDuration', 'Grow duration', 0.2, 3, 0.05, { suffix: 's' }),
  range('expandStart', 'Expand start', 0.2, 6, 0.05, { suffix: 's' }),
  range('mediaStart', 'Media reveal', 0, 8, 0.05, { suffix: 's' }),
  range('likeTime', 'Like time', 0, 10, 0.05, { suffix: 's' }),
  sw('likeBurst', 'Like burst'),
  sw('threadLine', 'Thread line'),
  range('threadLineExtra', 'Thread line extra', -200, 200, 2),
  { type: 'group', key: 'gOutro', label: 'Outro' },
  sw('outAnimation', 'Out animation'),
  range('outDelay', 'Out delay', 0, 12, 0.05, { suffix: 's' }),
  range('holdAfter', 'Hold after', 0, 5, 0.1, { suffix: 's' }),
];
const OPTIONAL_TEXT = ['postTime', 'repliesSuffix', 'likesSuffix', 'username'];

// ── helpers (a built-in imports nothing) ─────────────────────────────────────────────────────────────────────────────
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fx = (code) => ({ type: 'custom', params: { code } });
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const svgUrl = (w, h, vb, body, defs = '') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${vb}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`)}`;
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
const bezierFn = (b) => (u) => {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const cx = (q) => 3 * (1 - q) * (1 - q) * q * b[0] + 3 * (1 - q) * q * q * b[2] + q * q * q;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i += 1) { const m = (lo + hi) / 2; if (cx(m) < u) lo = m; else hi = m; }
  const q = (lo + hi) / 2;
  return 3 * (1 - q) * (1 - q) * q * b[1] + 3 * (1 - q) * q * q * b[3] + q * q * q;
};
const easeOutCubic = (t) => { t = clamp01(t); return 1 - Math.pow(1 - t, 3); };
const easeInOutCubic = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const backOut = (t) => { t = clamp01(t); return 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2); };
const aeSmooth = bezierFn([0.882083327, 0, 0.2445833683, 1]);
const K = { smooth: ['Smooth'], out: ['Ease Out'], ae: ['AE Smooth'], back: ['Back Out'], lin: ['Linear'] };
// any function of time as keys (cut at its kinks; a piece that is ONE eased move with the value affine in it is a key
// pair on the app's curve; the rest Custom cubic pieces within tol; a run of held values is one key pair)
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
    if (Math.abs(vb - va) < 1e-7 || Math.abs(y1) > 3 || Math.abs(y2) > 3) {
      if (canSplit && (Math.abs(f((a + b) / 2) - va) > tol || Math.abs(vb - va) >= 1e-7)) { const m = (a + b) / 2; piece(a, m, depth + 1); piece(m, b, depth + 1); return; }
      out.push([a, va, 'Linear']); return;
    }
    out.push([a, va, 'Custom', [1 / 3, y1, 2 / 3, y2]]);
  };
  const flat = (a, b) => { const v = f(a); for (let i = 1; i <= 8; i += 1) if (Math.abs(f(a + ((b - a) * i) / 8) - v) > 1e-7) return false; return true; };
  const affine = (a, b) => {
    for (const dv of drivers) {
      if (Math.abs(dv.a - a) > 1e-5 || Math.abs(dv.b - b) > 1e-5) continue;
      const va = f(a), vb = f(b);
      let ok = true;
      for (let i = 1; i < 12 && ok; i += 1) { const t = a + ((b - a) * i) / 12; if (Math.abs(va + (vb - va) * dv.fn((t - dv.a) / (dv.b - dv.a)) - f(t)) > tol) ok = false; }
      if (ok) return dv.key;
    }
    return null;
  };
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i], b = cuts[i + 1];
    if (flat(a, b)) { out.push([a, f(a), 'Linear']); continue; }
    const k = affine(a, b);
    if (k) out.push([a, f(a), ...k]); else piece(a, b, 0);
  }
  out.push([t1, f(t1), 'Linear']);
  return out.filter((k, i) => !(i > 0 && i < out.length - 1 && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && Math.abs(k[1] - out[i - 1][1]) < 1e-7 && Math.abs(k[1] - out[i + 1][1]) < 1e-7));
}
const withAlpha = (input, alpha) => {
  const a = clamp01(alpha);
  const s = String(input || '#000').trim();
  if (s.startsWith('#')) {
    const h = s.slice(1);
    const full = h.length === 3 || h.length === 4 ? h.split('').map((c) => c + c).join('') : h;
    const v = parseInt(full.slice(0, 6), 16) || 0;
    const ha = full.length >= 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${r4(a * ha)})`;
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) { const q = m[1].split(',').map(parseFloat); return `rgba(${q[0] | 0},${q[1] | 0},${q[2] | 0},${r4(a * (q.length > 3 ? clamp01(q[3]) : 1))})`; }
  return s;
};
const ICON = {
  heart: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z',
  reply: 'M7.9 20A9 9 0 1 0 4 16.1L2 22Z',
  repost: 'M2 9 5 6 8 9 M13 18H7a2 2 0 0 1-2-2V6 M22 15 19 18 16 15 M11 6h6a2 2 0 0 1 2 2v10',
  share: 'M22 2 15 22 11 13 2 9Z M22 2 11 13',
};
const SS = 2;
const iconPic = (name, px, col, filled) => svgUrl(px * SS * 26 / 24, px * SS * 26 / 24, '-1 -1 26 26',
  `<path d="${ICON[name]}" ${filled ? `fill="${esc(col)}"` : `fill="none" stroke="${esc(col)}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"`}/>`);
// the platform default avatar: a grey square with a dark head and shoulders (cut round by the layer's box)
const avatarPic = (px) => svgUrl(px, px, '0 0 1 1', '<rect width="1" height="1" fill="#d4d4d4"/><circle cx="0.5" cy="0.379" r="0.164" fill="#141414"/><ellipse cx="0.5" cy="0.969" rx="0.297" ry="0.258" fill="#141414"/>');
const splitWords = (t) => String(t || '').trim().split(/\s+/).filter(Boolean);
// a COUNTER token from a to b in MotionFast's format: compact counts in K / M on one decimal (to its end's unit)
const counterOf = (a, b, mode, suffix) => {
  const big = Math.max(Math.abs(a), Math.abs(b));
  if (mode === 'compact' && big >= 1e3) {
    const u = big >= 1e6 ? 1e6 : 1e3, c = u === 1e6 ? 'M' : 'K';
    const dec = Math.abs(b / u - Math.round(b / u)) > 1e-9;
    const f = (v) => (dec ? (v / u).toFixed(1) : String(Math.round(v / u)));
    return `{{{COUNTER:${f(a)}-${f(b)}}}}${c}${suffix || ''}`;
  }
  if (mode === 'decimal') return `{{{COUNTER:${a.toFixed(1)}-${b.toFixed(1)}}}}${suffix || ''}`;
  return `{{{COUNTER:${Math.round(a)}-${Math.round(b)}}}}${suffix || ''}`;
};
const clean = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim();

function inputs(settings) {
  const p = { ...D0, ...settings };
  for (const k of OPTIONAL_TEXT) p[k] = k === 'repliesSuffix' || k === 'likesSuffix' ? String(p[k] ?? '').replace(/[\r\n]+/g, ' ') : clean(p[k]);
  // (a suffix of only a space is "none": an empty field reads as its default)
  for (const k of ['repliesSuffix', 'likesSuffix']) if (/^\s+$/.test(p[k])) p[k] = '';
  const ts = Math.max(8, num(p.textSize, 38));
  const family = String(p.fontFamily || 'Helvetica');
  const paras = String(p.text || '').split(/\r?\n/).map((para) => (para.trim() ? para.trim().split(/\s+/) : []));
  const words = [];
  const seen = new Map();
  let chars = 2;
  for (const para of paras) for (const w of para) {
    if (seen.has(w)) continue;
    const len = Array.from(w).length;
    const ok = words.length + 6 < 128 && len <= 256 && chars + len <= 3800;
    seen.set(w, ok ? `w[${words.length}]` : null);
    if (ok) { words.push(w); chars += len; }
  }
  return { p, ts, family, paras, words, keyOf: seen };
}

export default {
  id: 'social-post',
  name: 'Social Post',
  category: 'UI Animation',
  v: 1,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && d.type !== 'media' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    for (const k of OPTIONAL_TEXT) if (typeof settings[k] === 'string' && !settings[k].trim()) settings[k] = ' ';
    const list = (v) => (Array.isArray(v) ? v.filter((u) => typeof u === 'string' && u) : (v ? [v] : []));
    // the media list in the order of its roles: avatar, the post's picture, reply avatars (an empty role keeps its place)
    const av = list(params.avatarImages), md = list(params.mediaImages), rp = list(params.replyImages);
    // (a list has no holes: a missing avatar or picture moves the later roles up one place)
    const roles = [av[0], md[0], ...rp.slice(0, 3)].filter(Boolean);
    if (!roles.length && Array.isArray(params.images)) return { settings, media: params.images.filter((u) => typeof u === 'string' && u).map((url) => ({ url })) };
    return { settings, media: roles.map((url) => ({ url })) };
  },
  measure({ settings }) {
    const I = inputs(settings);
    const { p, ts, family } = I;
    const out = [{ key: 'sp', text: ' ', font: family, size: ts, weight: 400 }];
    I.words.forEach((w, k) => out.push({ key: `w[${k}]`, text: w, font: family, size: ts, weight: 400 }));
    if (p.username) out.push({ key: 'name', text: p.username, font: family, size: Math.round(ts * 1.02), weight: num(p.fontWeight, 600) || 600 });
    if (p.postTime) out.push({ key: 'time', text: p.postTime, font: family, size: Math.round(ts * 0.86), weight: 400 });
    out.push({ key: 'count', text: '0123456789', font: family, size: Math.round(ts * 0.86), weight: 400 });
    return out;
  },
  build({ settings, frame, metrics }) {
    const I = inputs(settings);
    const { p, ts, family } = I;
    const { W, H } = frame;
    const M = metrics || {};
    const warnings = [];
    let estimated = 0;
    const metric = (k, s, size) => {
      const m = k && M[k];
      if (m && Number.isFinite(m.width)) return { width: m.width, ascent: num(m.ascent, size * 0.93), descent: num(m.descent, size * 0.24), middle: num(m.middle, size * 0.3) };
      if (s) estimated += 1;
      return { width: Array.from(String(s || '')).length * 0.55 * size, ascent: size * 0.93, descent: size * 0.24, middle: size * 0.3 };
    };
    // ── MotionFast's layout, in card px (all multiples of the text size) ──
    const PAD = ts * 0.95, PAD_T = ts * 0.72, AVATAR = ts * 1.90, GAP_X = ts * 0.85, lineH = ts * 1.625, iconSize = ts * 1.15, iconStep = ts * 2.50;
    const nameWeight = num(p.fontWeight, 600) || 600;
    const cardW = Math.max(200, num(p.cardWidth, 1330));
    const contentX = PAD + AVATAR + GAP_X;
    const contentW = Math.max(60, cardW - contentX - PAD);
    const showMedia = p.showMedia !== false;
    const mediaHFull = showMedia ? Math.max(0, num(p.mediaHeight, 300)) : 0;
    const mediaW = Math.max(20, contentW * clamp01(num(p.mediaWidth, 54) / 100));
    const replyN = Math.max(0, Math.min(3, Math.round(num(p.replyAvatars, 1))));
    const replyD = AVATAR * 0.85 * (1 - Math.max(0, replyN - 1) * 0.11);
    const spaceW = metric('sp', ' ', ts).width;
    const bodyM = metric('sp', ' ', ts);
    const lines = [];
    for (const para of I.paras) {
      if (!para.length) { lines.push([]); continue; }
      let cur = [], curW = 0;
      for (const word of para) {
        const w = metric(I.keyOf.get(word), word, ts).width;
        const next = cur.length ? curW + spaceW + w : w;
        if (next > contentW && cur.length) { lines.push(cur); cur = [{ word, w }]; curW = w; } else { cur.push({ word, w }); curW = next; }
      }
      if (cur.length) lines.push(cur);
    }
    const nameSize = Math.round(ts * 1.02), timeSize = Math.round(ts * 0.86);
    const nameM = metric('name', p.username, nameSize), timeM = metric('time', p.postTime, timeSize);
    const nameW = p.username ? nameM.width : 0, timeW = p.postTime ? timeM.width : 0;
    const layoutFor = (mediaH) => {
      const textTop = PAD_T + AVATAR / 2 + ts * 0.375 + ts * 0.95;
      let y = textTop + lines.length * lineH;
      const mediaTop = y + ts * 0.30;
      if (showMedia) y = mediaTop + mediaH + ts * 1.37; else y += ts * 0.55;
      const iconTop = y;
      if (p.showActions !== false) y = iconTop + iconSize;
      const countsCenter = y + ts * 2.0;
      return { textTop, mediaTop, iconTop, countsCenter, cardH: countsCenter + Math.max(replyD, ts * 1.2) / 2 + PAD };
    };
    const stage1H = PAD_T * 2 + AVATAR, avatarTop = PAD_T, usernameBase = PAD_T + AVATAR / 2 + ts * 0.375, avCY = avatarTop + AVATAR / 2;
    const grow = Math.max(0.15, num(p.growDuration, 1.15)), bStart = Math.max(grow, num(p.expandStart, 1.7)), bEnd = bStart + 1.0;
    let D = bEnd + 0.3;
    if (showMedia) D = Math.max(D, num(p.mediaStart, 1.7) + 1.3);
    D = Math.max(D, num(p.likeTime, 2.8) + 1.2, num(p.countEnd, 3.4) + 0.5);
    if (p.outAnimation) D = Math.max(D, num(p.outDelay, 4.2) + 0.6);
    D = r4(Math.max(1.5, D + num(p.holdAfter, 0.8)));
    const ms = num(p.mediaStart, 1.7);
    const mediaHNow = (t) => (showMedia ? lerp(0, mediaHFull, easeOutCubic((t - ms) / 1)) : 0);
    const Lfull = layoutFor(mediaHFull);
    const fill = clamp01(num(p.frameFill, 84) / 100);
    const s = Math.min((W * fill) / cardW, (H * fill) / Math.max(1, Lfull.cardH)) * (num(p.globalScale, 100) / 100);
    const radius = Math.max(0, num(p.cardRadius, 44));
    const isGrow = p.inAnimation === 'grow';
    const minSideOf = (cardH) => Math.min(radius * 2, cardW, cardH);
    // the card's size at t (MotionFast render())
    const cardAt = (t) => {
      const L = layoutFor(mediaHNow(t));
      const minSide = minSideOf(L.cardH);
      let w = cardW, h;
      if (isGrow) {
        w = lerp(minSide, cardW, easeInOutCubic(t / grow));
        h = t <= bStart ? lerp(minSide, stage1H, easeInOutCubic(t / grow)) : lerp(stage1H, L.cardH, aeSmooth((t - bStart) / (bEnd - bStart)));
      } else h = L.cardH;
      return { w: Math.max(w, minSide), h: Math.max(h, minSide), L };
    };
    const revealSpan = Lfull.cardH - stage1H;
    const invSmooth = (y) => { let lo = 0, hi = 1; y = clamp01(y); for (let i = 0; i < 28; i += 1) { const m = (lo + hi) / 2; if (aeSmooth(m) < y) lo = m; else hi = m; } return (lo + hi) / 2; };
    const revealT = (y) => (revealSpan > 0 ? bStart + invSmooth(clamp01((y - stage1H) / revealSpan)) * (bEnd - bStart) : bStart);
    // the card's own in / out (its null) and its opacity (on every layer)
    const inAnim = p.inAnimation;
    const outD = num(p.outDelay, 4.2);
    const cardScale = (t) => {
      let sc = inAnim === 'pop' ? lerp(0.55, 1, backOut(t / 0.55)) : 1;
      if (p.outAnimation && t > outD) sc *= lerp(1, 0, easeInOutCubic((t - outD) / 0.5));
      return sc;
    };
    const cardAlpha = (t) => (inAnim === 'pop' ? clamp01(t / 0.25) : inAnim === 'slideUp' ? clamp01(t / 0.35) : inAnim === 'fade' ? easeOutCubic(t / 0.5) : 1);
    const slide = (t) => (inAnim === 'slideUp' ? lerp(180, 0, 1 - Math.pow(1 - clamp01(t / 0.8), 5)) : 0);
    const tEnd = p.outAnimation ? Math.min(D, outD + 0.5) : D;

    // ── kinks and eased moves (drivers) ──
    const kinks = [0, grow, grow * 0.5, bStart, bEnd, ms, ms + 1, 0.25, 0.35, 0.5, 0.55, 0.8, outD, outD + 0.5];
    const drivers = [
      { a: 0, b: grow, fn: easeInOutCubic, key: K.smooth }, { a: bStart, b: bEnd, fn: aeSmooth, key: K.ae }, { a: ms, b: ms + 1, fn: easeOutCubic, key: K.out },
      { a: outD, b: outD + 0.5, fn: easeInOutCubic, key: K.smooth }, { a: 0, b: 0.55, fn: backOut, key: K.back }, { a: 0, b: 0.5, fn: easeOutCubic, key: K.out },
      { a: 0, b: 0.25, fn: clamp01, key: K.lin }, { a: 0, b: 0.35, fn: clamp01, key: K.lin },
    ];
    const layers = [];
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const span = (t0, t1) => {
      const a0 = Math.max(0, Math.min(D - 0.1, Math.floor(t0 * 1e4) / 1e4));
      const a1 = Math.min(D, Math.max(a0 + 0.1, Math.ceil(t1 * 1e4) / 1e4));
      return a1 >= D - 1e-9 ? { freeStart: a0 } : { freeStart: a0, trimEnd: r4(a1 - a0) };
    };
    const lenOf = (ly) => (ly.trimEnd !== undefined ? ly.trimEnd : D - (ly.freeStart || 0));
    const fitTo = (ly, prop, f, tol, extra = null) => {
      const a = ly.freeStart || 0, b = a + lenOf(ly);
      let keys = fitKeys(f, a, b, extra ? [...kinks, ...extra.kinks] : kinks, tol, extra ? [...drivers, ...extra.drivers] : drivers);
      if (prop === 'scale' || prop === 'scaleX' || prop === 'scaleY') {
        if (Math.min(...keys.map((k) => k[1])) < 0.1) { keys = keys.map(([t, v, ...r]) => [t, v + 1, ...r]); ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx('value-1') }; }
      } else if ((prop === 'translateX' || prop === 'translateY') && Math.max(...keys.map((k) => Math.abs(k[1]))) > 1150) {
        const m = Math.ceil(Math.max(...keys.map((k) => Math.abs(k[1]))) / 1150);
        keys = keys.map(([t, v, ...r]) => [t, v / m, ...r]);
        ly.propertyKeyframeFx = { ...(ly.propertyKeyframeFx || {}), [prop]: fx(`value*${m}`) };
      } else if (prop === 'opacity') keys = keys.map(([t, v, ...r]) => [t, Math.max(0, Math.min(1, v)), ...r]);
      ly.propertyKeyframes = { ...(ly.propertyKeyframes || {}), [prop]: track(lenOf(ly), keys, a) };
    };
    const ramp = (a, b, fn = clamp01, k = K.lin) => ({ kinks: [a, b], drivers: [{ a, b, fn, key: k }] });
    // a place in the card (card px from its top-left) → Pan X / Y on the Card null (% of the frame)
    const Lh = Lfull.cardH;
    const at = (u, v) => ({ panX: r6((((u - cardW / 2) * s) / W) * 100), panY: r6((((v - Lh / 2) * s) / H) * 100) });
    // ── the card null ──
    const card = { key: 'card', type: 'null', name: 'Card', panX: r6(((num(p.posX, 0) * s) / W) * 100), panY: r6(((num(p.posY, 0) * s) / H) * 100), ...span(0, tEnd) };
    if (inAnim === 'pop' || p.outAnimation) fitTo(card, 'scale', cardScale, 0.0005);
    // (the slide is a quintic out: no app curve plays it, so it is fitted)
    if (inAnim === 'slideUp') fitTo(card, 'translateY', (t) => slide(t) * s, 0.05, { kinks: [0, 0.8], drivers: [] });
    layers.push(card);
    // every layer in the card: the card's opacity × its own, and the card as its matte (MotionFast clips to it)
    const fades = inAnim !== 'grow';
    const inCard = (ly, own = null, extra = null, matte = 'clip') => {
      Object.assign(ly, child('card'));
      if (!ly.freeStart && ly.trimEnd === undefined) Object.assign(ly, span(0, tEnd));
      if (fades || own) fitTo(ly, 'opacity', (t) => cardAlpha(t) * (own ? own(t) : 1), 0.005, extra);
      if (matte) ly.trackMatte = { sourceId: matte, mode: 'alpha' };
      layers.push(ly);
      return ly;
    };
    // ── the plate (its top-left pinned), its clip copy, its stroke ──
    const plateSize = (ly) => {
      if (!isGrow && !showMedia) return;
      fitTo(ly, 'shapeWidthPx', (t) => cardAt(t).w * s, 0.05);
      fitTo(ly, 'shapeHeightPx', (t) => cardAt(t).h * s, 0.05);
      fitTo(ly, 'translateX', (t) => ((cardAt(t).w - cardW) / 2) * s, 0.03);
      fitTo(ly, 'translateY', (t) => ((cardAt(t).h - Lh) / 2) * s, 0.03);
    };
    const rect = (w, h, r) => ({ shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(w * s), shapeHeightPx: r4(h * s), borderRadius: r4(r * s) });
    const fullCard = cardAt(D);
    const plate = { key: 'plate', type: 'shape', name: 'Card plate', ...at(cardW / 2, Lh / 2), ...rect(fullCard.w, fullCard.h, radius), shapeFillColor: withAlpha(p.cardColor, num(p.cardOpacity, 100) / 100) };
    if (p.shadow && num(p.shadowOpacity, 18) > 0) {
      // (MotionFast's canvas shadow is in frame px, unscaled)
      const a = ((num(p.shadowDirection, 180) - 90) * Math.PI) / 180;
      plate.shadows = [{ x: r4(Math.cos(a) * num(p.shadowDistance, 22)), y: r4(Math.sin(a) * num(p.shadowDistance, 22)), blur: r4(num(p.shadowSoftness, 60)), spread: 0, color: withAlpha(p.shadowColor, num(p.shadowOpacity, 18) / 100), inset: false }];
    }
    Object.assign(plate, span(0, tEnd));
    plateSize(plate);
    inCard(plate, null, null, null);
    const clip = { key: 'clip', type: 'shape', name: 'Card clip', ...at(cardW / 2, Lh / 2), ...rect(fullCard.w, fullCard.h, radius), shapeFillColor: '#ffffff', ...span(0, tEnd) };
    plateSize(clip);
    Object.assign(clip, child('card'));
    layers.push(clip);
    // ── thread line ──
    if (p.threadLine) {
      const lx = PAD + AVATAR / 2, top = avatarTop + AVATAR + ts * 0.42, lw = ts * 0.075;
      const hAt = (t) => { const L = layoutFor(mediaHNow(t)); const maxH = Math.max(0, L.countsCenter - replyD / 2 - ts * 0.2 - top + num(p.threadLineExtra, 0)); return lerp(0, maxH, easeInOutCubic((t - (bStart + 0.1)) / 1.2)); };
      const t1 = bStart + 0.1;
      // (drawn once it is over 1 px)
      let tOn = t1;
      for (let t = t1; t < D; t += 1 / 240) if (hAt(t) > 1) { tOn = t; break; }
      const ly = { key: 'thread', type: 'shape', name: 'Thread line', ...at(lx, top), ...rect(lw, 1, lw / 2), shapeFillColor: withAlpha(p.mutedColor, 0.45), ...span(tOn, tEnd) };
      const ex = { kinks: [t1, bStart + 1.3], drivers: [{ a: t1, b: bStart + 1.3, fn: easeInOutCubic, key: K.smooth }] };
      fitTo(ly, 'shapeHeightPx', (t) => Math.max(1, hAt(t)) * s, 0.05, ex);
      fitTo(ly, 'translateY', (t) => (Math.max(1, hAt(t)) / 2) * s, 0.03, ex);
      inCard(ly);
    }
    // ── the avatar: grows with the card, converging on its place ──
    const avGeo = (t) => { const c = cardAt(t); return { d: Math.max(0, Math.min(AVATAR, c.h - PAD_T * 2)), cx: Math.min(c.w / 2, PAD + AVATAR / 2), cy: Math.min(c.h / 2, avCY) }; };
    let avOn = 0;
    for (let t = 0; t < D; t += 1 / 240) if (avGeo(t).d > 0.5) { avOn = t; break; }
    const avatar = { key: 'avatar', type: 'image', name: 'Avatar', media: 0, src: avatarPic(AVATAR * s), box: { w: r4(AVATAR * s), h: r4(AVATAR * s), fit: 'cover', radius: r4((AVATAR / 2) * s) },
      photoSlot: { note: 'Avatar' }, ...at(PAD + AVATAR / 2, avCY), ...span(avOn, tEnd) };
    if (isGrow) {
      fitTo(avatar, 'translateX', (t) => (avGeo(t).cx - (PAD + AVATAR / 2)) * s, 0.03);
      fitTo(avatar, 'translateY', (t) => (avGeo(t).cy - avCY) * s, 0.03);
      fitTo(avatar, 'scale', (t) => Math.max(0.001, avGeo(t).d / AVATAR), 0.0005);
    }
    inCard(avatar);
    // ── the header row: staggered fade + rise, floored by the card's growing edge ──
    const headerIn = (i, x) => (t) => {
      const edge = clamp01((cardAt(t).w - x) / (ts * 1.2));
      if (!isGrow) return { a: edge, dy: 0 };
      const k = easeOutCubic((t - grow * (0.5 + i * 0.09)) / (grow * 0.4));
      return { a: Math.min(edge, k), dy: (1 - k) * ts * 0.5 };
    };
    const hExtra = (i) => { const a = grow * (0.5 + i * 0.09), b = a + grow * 0.4; return { kinks: [a, b], drivers: [{ a, b, fn: easeOutCubic, key: K.out }] }; };
    const header = (ly, i, x) => {
      const h = headerIn(i, x);
      if (isGrow) fitTo(ly, 'translateY', (t) => h(t).dy * s, 0.03, hExtra(i));
      inCard(ly, (t) => h(t).a, hExtra(i));
    };
    const textLayer = (o) => ({
      type: 'text', textContent: o.text, textColor: o.color, textFontFamily: family, textFontWeight: o.weight, textFontSizeUnit: 'px', textFontSize: r4(o.size * s),
      textAlign: o.align || 'center', textLineHeight: 1, textNoWrap: true,
    });
    if (p.username) {
      header({ key: 'name', name: 'Name', ...textLayer({ text: p.username, color: p.textColor, weight: nameWeight, size: nameSize }),
        ...at(contentX + nameW / 2, usernameBase - (nameM.ascent - nameM.descent) / 2) }, 0, contentX);
    }
    if (p.verified) {
      const r = ts * 0.325, bx = contentX + nameW + ts * 0.22 + r;
      // the seal: a disc and nine lobes, a tick in the card colour
      let body = `<circle cx="0" cy="0" r="80" fill="${esc(p.verifiedColor)}"/>`;
      for (let i = 0; i < 9; i += 1) { const a = (i / 9) * Math.PI * 2 - Math.PI / 2; body += `<circle cx="${r4(Math.cos(a) * 70)}" cy="${r4(Math.sin(a) * 70)}" r="30" fill="${esc(p.verifiedColor)}"/>`; }
      body += `<path d="M-36 2L-8 30L38 -28" fill="none" stroke="${esc(p.cardColor)}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>`;
      header({ key: 'seal', type: 'image', name: 'Verified', zoom: r6(1 / SS), src: svgUrl(r * 2.04 * s * SS, r * 2.04 * s * SS, '-102 -102 204 204', body), ...at(bx, avCY) }, 1, bx - r);
    }
    const rightX = cardW - PAD, dotR = ts * 0.13, dotStep = ts * 0.40, moreW = dotR * 2 + dotStep * 2, moreCX = rightX - moreW / 2, timeR = rightX - moreW - ts * 1.0;
    if (p.postTime) {
      header({ key: 'time', name: 'Time', ...textLayer({ text: p.postTime, color: p.mutedColor, weight: 400, size: timeSize }),
        ...at(timeR - timeW / 2, usernameBase - (timeM.ascent - timeM.descent) / 2) }, 2, timeR - timeW);
    }
    {
      const bw = moreW + 2, bh = dotR * 2 + 2;
      const body = [-1, 0, 1].map((k) => `<circle cx="${r4(bw / 2 + k * dotStep)}" cy="${r4(bh / 2)}" r="${r4(dotR)}" fill="${esc(withAlpha(p.mutedColor, 0.9))}"/>`).join('');
      header({ key: 'more', type: 'image', name: 'More', zoom: r6(1 / SS), src: svgUrl(bw * s * SS, bh * s * SS, `0 0 ${r4(bw)} ${r4(bh)}`, body), ...at(moreCX, avCY) }, 3, moreCX - moreW / 2);
    }
    // ── the post: a text layer per line, coming in as the opening card uncovers it; #tags / @mentions tinted ──
    const L0 = layoutFor(0);
    lines.forEach((ln, i) => {
      if (!ln.length || layers.length > 380) return;
      const t0 = isGrow ? revealT(L0.textTop + (i + 1) * lineH) : 0;
      const textStr = ln.map((w) => w.word).join(' ');
      const lineW = ln.reduce((acc, w, k) => acc + w.w + (k ? spaceW : 0), 0);
      const boxW = lineW + spaceW + ts * 2;
      const ly = { key: `line[${i}]`, name: lines.length > 1 ? `Post line ${i + 1}` : 'Post', type: 'text', textContent: textStr, textColor: p.textColor, textFontFamily: family, textFontWeight: 400,
        textFontSizeUnit: 'px', textFontSize: r4(ts * s), textAlign: 'left', textWidthUnit: 'px', textWidthPx: r4(boxW * s), textLineHeight: 1,
        ...at(contentX + boxW / 2, L0.textTop + ts * 0.80 + i * lineH - (bodyM.ascent - bodyM.descent) / 2), ...(isGrow ? span(t0, tEnd) : {}) };
      // tinted runs: Fill animators on word ranges (index units), at most 8 a layer
      const runs = [];
      ln.forEach((w, k) => { if (/^[#@]/.test(w.word)) { const last = runs[runs.length - 1]; if (last && last[1] === k) last[1] = k + 1; else runs.push([k, k + 1]); } });
      if (runs.length) {
        ly.textAnimators = runs.slice(0, 8).map(([a, b], k) => ({ aid: `t${k + 1}`, name: 'Tag', enabled: true,
          range: { basedOn: 'words', units: 'index', start: a, end: b, offset: 0, shape: 'square', smooth: 0 },
          effects: [{ pid: 'p1', type: 'fill', enabled: true, color: p.linkColor, mix: 100 }] }));
        if (runs.length > 8) warnings.push('More than 8 runs of #tags on one line: the rest keep the text colour.');
      }
      if (isGrow) {
        const ex = ramp(t0, t0 + 0.38, easeOutCubic, K.out);
        fitTo(ly, 'translateY', (t) => (1 - easeOutCubic((t - t0) / 0.38)) * ts * 0.36 * s, 0.03, ex);
        inCard(ly, (t) => easeOutCubic((t - t0) / 0.38), ex);
      } else inCard(ly);
    });
    // ── the post's picture (media 1): its rounded box revealed top-down, cut at the card's edge ──
    if (showMedia && mediaHFull > 0) {
      const mr = Math.min(ts * 0.70, radius);
      const mTop = L0.mediaTop;
      const ph = (() => {
        const c = withAlpha(p.placeholderColor, 1), bg = withAlpha(p.placeholderColor, 0.62);
        const w = mediaW, h = mediaHFull, m = Math.min(w, h);
        const blobs = [[0.30, 0.34, 0.30], [0.68, 0.58, 0.34], [0.48, 0.80, 0.24]].map(([bx, by, br]) => `<circle cx="${r4(w * bx)}" cy="${r4(h * by)}" r="${r4(m * br)}" fill="${esc(c)}"/>`).join('');
        return svgUrl(w * s, h * s, `0 0 ${r4(w)} ${r4(h)}`, `<rect width="${r4(w)}" height="${r4(h)}" fill="${esc(bg)}"/><g filter="url(#b)">${blobs}</g>`,
          `<filter id="b" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${r4(Math.max(4, m * 0.16) / s)}"/></filter>`);   // (a canvas filter's blur is in frame px: the transform does not scale it)
      })();
      // the reveal: a rounded rectangle from the picture's top, as tall as MotionFast shows it (and inside the card);
      // the picture starts once a pixel of it shows
      const shownH = (t) => Math.max(0.05, Math.min(mediaHNow(t), cardAt(t).h - mTop));
      let mOn = ms;
      for (let t = ms; t < D; t += 1 / 240) if (shownH(t) > 1) { mOn = t; break; }
      const rev = { key: 'reveal', type: 'shape', name: 'Picture reveal', ...at(contentX + mediaW / 2, mTop), ...rect(mediaW, 1, mr), shapeFillColor: '#ffffff', ...span(mOn, tEnd) };
      fitTo(rev, 'shapeHeightPx', (t) => shownH(t) * s, 0.05);
      fitTo(rev, 'translateY', (t) => (shownH(t) / 2) * s, 0.03);
      Object.assign(rev, child('card'));
      layers.push(rev);
      inCard({ key: 'picture', type: 'image', name: 'Picture', media: 1, src: ph, box: { w: r4(mediaW * s), h: r4(mediaHFull * s), fit: 'cover', radius: r4(mr * s) },
        photoSlot: { note: 'The post\'s picture' }, ...at(contentX + mediaW / 2, mTop + mediaHFull / 2), ...span(mOn, tEnd) }, null, null, 'reveal');
    }
    // ── action icons: each scales up (back-out) as the opening card uncovers the row; the like and its burst ──
    if (p.showActions !== false) {
      const cy = Lfull.iconTop + iconSize / 2;
      // (the row rides the current layout: it moves down while the picture reveals)
      const rowY = (t) => (layoutFor(mediaHNow(t)).iconTop - Lfull.iconTop) * s;
      const rowEx = { kinks: [ms, ms + 1], drivers: [{ a: ms, b: ms + 1, fn: easeOutCubic, key: K.out }] };
      const ride = (ly) => { if (showMedia) fitTo(ly, 'translateY', rowY, 0.03, rowEx); };
      const xs = [0, 1, 2, 3].map((i) => contentX + iconSize / 2 + i * iconStep);
      const iconT0 = revealT(Lfull.iconTop + iconSize * 0.5);
      const iconIn = (i) => (t) => (isGrow ? backOut((t - (iconT0 + i * 0.07)) / 0.4) : 1);
      const lt0 = num(p.likeTime, 2.8);
      const names = ['heart', 'reply', 'repost', 'share'];
      names.forEach((nm, i) => {
        const a0 = iconT0 + i * 0.07;
        const ex = { kinks: [a0, a0 + 0.4, a0 + 0.2, lt0, lt0 + 0.45], drivers: [{ a: a0, b: a0 + 0.4, fn: backOut, key: K.back }] };
        const ki = iconIn(i);
        const mk = (k, name, src, t0, t1, extraScale = () => 1) => {
          const ly = { key: k, type: 'image', name, zoom: r6(1 / SS), src, ...at(xs[i], cy), ...span(t0, t1) };
          ride(ly);
          // (Scale multiplies the picture's ½ zoom)
          if (isGrow || name === 'Liked') fitTo(ly, 'scale', (t) => Math.max(0.001, ki(t) * extraScale(t)), 0.0005, ex);
          inCard(ly, (t) => clamp01(ki(t) * 2), ex);
          return ly;
        };
        const on = isGrow ? a0 : 0;
        if (i === 0 && lt0 < tEnd) {
          mk('icon[0]', 'Like', iconPic('heart', iconSize * s, p.iconColor, false), on, lt0);
          const pop = (t) => { const lt = clamp01((t - lt0) / 0.45); return 1 + 0.42 * Math.sin(Math.PI * easeOutCubic(lt)) * (1 - lt * 0.35); };
          mk('liked', 'Liked', iconPic('heart', iconSize * s, p.likeColor, true), Math.max(on, lt0), tEnd, pop);
        } else mk(`icon[${i}]`, nm === 'reply' ? 'Reply' : nm === 'repost' ? 'Repost' : i === 0 ? 'Like' : 'Share', iconPic(nm, iconSize * s, p.iconColor, false), on, tEnd);
      });
      // the burst (0.75 s from the like, once the heart is half in): a ring, 8 dashes, 6 dots (MotionFast drawBurst)
      if (p.likeBurst && lt0 < tEnd && iconIn(0)(lt0) > 0.5) {
        const R = iconSize * 0.62, col = p.likeColor, cx = xs[0], size = iconSize;
        const ringT = (t) => clamp01((t - lt0) / 0.4);
        const ring = { key: 'burst.ring', type: 'shape', name: 'Burst ring', shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4(R * s), shapeFillColor: 'rgba(0,0,0,0)', borderWidth: r4(size * 0.1 * s), borderColor: col, ...at(cx, cy), ...span(lt0, lt0 + 0.4) };
        const rx = ramp(lt0, lt0 + 0.4, easeOutCubic, K.out);
        fitTo(ring, 'shapeRadiusPx', (t) => R * (0.35 + 1.55 * easeOutCubic(ringT(t))) * s, 0.03, rx);
        ride(ring);
        fitTo(ring, 'borderWidth', (t) => Math.max(0.5, size * 0.1 * (1 - ringT(t))) * s, 0.02, ramp(lt0, lt0 + 0.4));
        inCard(ring, (t) => (1 - ringT(t)) * 0.85, ramp(lt0, lt0 + 0.4));
        const lineT = (t) => clamp01((t - lt0 - 0.04) / 0.36);
        for (let k = 0; k < 8; k += 1) {
          const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
          const lw = size * 0.05;
          const r0 = (t) => R * (0.85 + 0.95 * easeOutCubic(lineT(t))), r1 = (t) => r0(t) + R * 0.42 * (1 - easeOutCubic(lineT(t)) * 0.75);
          const dash = { key: `burst.dash[${k}]`, type: 'shape', name: 'Burst dash', shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: 1, shapeHeightPx: r4(lw * s), borderRadius: r4((lw / 2) * s),
            shapeFillColor: col, rotation: r4((a * 180) / Math.PI), ...at(cx, cy), ...span(lt0 + 0.04, lt0 + 0.4) };
          const lx = ramp(lt0 + 0.04, lt0 + 0.4, easeOutCubic, K.out);
          // a round-capped stroke from r0 to r1 along the angle: a rounded bar (length + the caps) centred between them
          fitTo(dash, 'shapeWidthPx', (t) => (r1(t) - r0(t) + lw) * s, 0.03, lx);
          fitTo(dash, 'translateX', (t) => Math.cos(a) * ((r0(t) + r1(t)) / 2) * s, 0.03, lx);
          fitTo(dash, 'translateY', (t) => Math.sin(a) * ((r0(t) + r1(t)) / 2) * s + (showMedia ? rowY(t) : 0), 0.03, lx);
          inCard(dash, (t) => (1 - lineT(t)) * 0.95, ramp(lt0 + 0.04, lt0 + 0.4));
        }
        const dotT = (t) => clamp01((t - lt0 - 0.14) / 0.45);
        for (let k = 0; k < 6; k += 1) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const r = (t) => R * (1.05 + 1.15 * easeOutCubic(dotT(t)));
          const dot = { key: `burst.dot[${k}]`, type: 'shape', name: 'Burst dot', shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4(size * 0.048 * s), shapeFillColor: col, ...at(cx, cy), ...span(lt0 + 0.14, lt0 + 0.59) };
          const dx = ramp(lt0 + 0.14, lt0 + 0.59, easeOutCubic, K.out);
          fitTo(dot, 'shapeRadiusPx', (t) => Math.max(1 / s, size * 0.048 * (1 - easeOutCubic(dotT(t)) * 0.8)) * s, 0.02, dx);
          fitTo(dot, 'translateX', (t) => Math.cos(a) * r(t) * s, 0.03, dx);
          fitTo(dot, 'translateY', (t) => Math.sin(a) * r(t) * s + (showMedia ? rowY(t) : 0), 0.03, dx);
          inCard(dot, (t) => 1 - dotT(t), ramp(lt0 + 0.14, lt0 + 0.59));
        }
      }
    }
    // ── reply avatars (media 2 + k), a level below the poster ──
    for (let k = 0; k < replyN; k += 1) {
      const stepX = replyD * 0.60, x = PAD + AVATAR / 2 - ((replyN - 1) * stepX) / 2 + k * stepX, y = Lfull.countsCenter;
      const ccY = (t) => (layoutFor(mediaHNow(t)).countsCenter - y) * s;
      const ring = { key: `replyRing[${k}]`, type: 'shape', name: 'Reply ring', shapeType: 'circle', shapeSizeUnit: 'px', shapeRadiusPx: r4((replyD / 2 + replyD * 0.06) * s), shapeFillColor: p.cardColor, ...at(x, y) };
      const av = { key: `reply[${k}]`, type: 'image', name: `Reply avatar ${k + 1}`, media: 2 + k, src: avatarPic(replyD * s), box: { w: r4(replyD * s), h: r4(replyD * s), fit: 'cover', radius: r4((replyD / 2) * s) }, photoSlot: { note: `Reply avatar ${k + 1}` }, ...at(x, y) };
      if (showMedia) { Object.assign(ring, span(0, tEnd)); Object.assign(av, span(0, tEnd)); fitTo(ring, 'translateY', ccY, 0.03); fitTo(av, 'translateY', ccY, 0.03); }
      inCard(ring); inCard(av);
    }
    // ── the counts: one text layer, two COUNTER tokens counting from Count start to Count end ──
    if (p.showCounts !== false) {
      const c0 = num(p.countStart, 1.6), c1 = num(p.countEnd, 3.4);
      const cm = metric('count', '0123456789', timeSize);
      const txt = `${counterOf(num(p.repliesStart, 0), num(p.repliesEnd, 128), p.repliesFormat, p.repliesSuffix)} · ${counterOf(num(p.likesStart, 0), num(p.likesEnd, 14500), p.likesFormat, p.likesSuffix)}`;
      const ly = { key: 'counts', name: 'Counts', type: 'text', textContent: txt, textColor: p.mutedColor, textFontFamily: family, textFontWeight: 400, textFontSizeUnit: 'px', textFontSize: r4(timeSize * s),
        textAlign: 'left', textWidthUnit: 'px', textWidthPx: r4(contentW * s), textLineHeight: 1,
        textCounterStyle: 'count', textCounterDelay: r4(Math.max(0, c0)), textCounterDuration: r4(Math.max(0.05, c1 - c0)), textCounterEasing: 'LINEAR', textCounterWidth: 'fit', textCounterTabular: false,
        ...at(contentX + contentW / 2, Lfull.countsCenter + ts * 0.30 - (cm.ascent - cm.descent) / 2) };
      if (showMedia) { Object.assign(ly, span(0, tEnd)); fitTo(ly, 'translateY', (t) => (layoutFor(mediaHNow(t)).countsCenter - Lfull.countsCenter) * s, 0.03); }
      inCard(ly);
    }
    // ── the stroke round the card (outside the clip) ──
    if (num(p.strokeSize, 0) > 0 && num(p.strokeOpacity, 100) > 0) {
      const st = { key: 'stroke', type: 'shape', name: 'Card stroke', ...at(cardW / 2, Lh / 2), ...rect(fullCard.w, fullCard.h, radius), shapeFillColor: 'rgba(0,0,0,0)',
        borderWidth: r4(num(p.strokeSize, 0) * s), borderColor: withAlpha(p.strokeColor, num(p.strokeOpacity, 100) / 100), ...span(0, tEnd) };
      plateSize(st);
      inCard(st, null, null, null);
    }
    if (estimated) warnings.push('No text metrics from the host: the post is laid out from an estimate (0.55 em a letter); lines may break elsewhere.');
    return { duration: D, layers, warnings };
  },
};
