// Tag Wall (MotionFast `tag-wall`): an endless wall of prompt-style tag pills (rounded capsule, a seeded rim glow, an
// optional ↑ send button) whose rows slide past each other while the camera sways; the intro dollies back from one
// pill, the outro (optional) pushes in on a moving tile. The brand logo, when given, is a TILE in the central row.
//
// Built from ordinary layers, every tag a TEXT layer:
//   Camera / World   the camera's turn and zoom (Camera, at the frame's centre) and its place (World, minus it).
//   Row n            a null per wall row on screen during the clip, sliding at its own speed (two Linear keys: the
//                    wall never brakes). MotionFast wraps each row's offset by its period; the wall repeats with that
//                    period, so the unwrapped slide shows the same tiles.
//   Pill / Rim / Tag per tile copy that comes into view: the pill body as a picture (fill, 2 px border, the send button
//                    and arrow: a data SVG drawn at the largest zoom it is seen at) SHARED by every pill of the same
//                    width, the seeded rim glow as a stroked path shape with its linear gradient, and its tag as a text
//                    layer. A copy lives only while it is in view.
//                    The page keeps at most 48 inline SVG pictures decoded (vectorMedia.js MAX_CACHE, first in first
//                    out): past that every frame evicts what it is about to draw and the render never settles. So the
//                    distinct pictures are bounded: one body per pill width for the PICS_MAX widths with the most
//                    copies; a pill of any other width is a rounded-rectangle shape plus one shared button picture.
//   Logo halo / Logo the logo tile (the media list's first picture: a photo slot, fitted inside Logo size) and the
//                    dark halo it carries, drawn over the wall. No logo = no logo tile, as in MotionFast.
//
// Text widths: a pill is as wide as its tag, so the script asks the host to measure every tag (measure()) and build()
// reads `metrics`. Without metrics (node tools) an estimate of 0.55 em a letter, with a warning.
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers and timing are MotionFast's (motionTemplates/tagWall.js).
const DEFAULT_TAGS = ['Service booking app', 'AI meeting summarizer', 'Portfolio website CMS', 'Email summarizer', 'AI chatbot for lawyers',
  'Online course platform', 'Meal planner', 'Resume builder', 'Social network for pets', 'Landing page builder', 'Invoice generator', 'Habit tracker'].join('\n');
const D0 = {
  tags: DEFAULT_TAGS, fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif", fontWeight: 500,
  rows: 5, pillHeight: 96, fontSize: 34, gapX: 46, gapY: 52, minWidth: 380, arrowButton: true,
  pillColor: '#0b0f18', textColor: '#eef1f7', borderColor: '#2c3344', rimGlow: 65,
  lineMotion: 'wave', speed: 1, cameraMove: 'sway', cameraAmount: 100, baseZoom: 100, tilt: 0,
  introPullBack: true, introDuration: 1.6, introZoom: 100, introEase: 'smooth', outroPushIn: false, outroDuration: 2.2, outroEase: 'sine',
  logoSize: 90, logoShadow: 70, duration: 5,
};
const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const EASE_OPTIONS = opt([['sine', 'Sine (soft)'], ['cubic', 'Cubic in/out'], ['quad', 'Quad in/out (softest)'], ['smooth', 'Smooth (fast middle)'], ['outCubic', 'Ease out (gentle landing)'], ['inCubic', 'Ease in (accelerating)']]);
const range = (key, label, min, max, step, extra = {}) => ({ key, type: 'range', label, default: D0[key], min, max, step, ...extra });
const color = (key, label) => ({ key, type: 'color', label, default: D0[key] });
const select = (key, label, options, extra = {}) => ({ key, type: 'select', label, default: D0[key], options, ...extra });
const sw = (key, label, extra = {}) => ({ key, type: 'switch', label, default: D0[key], ...extra });
const fields = [
  { type: 'group', key: 'gText', label: 'Tags' },
  { key: 'tags', type: 'textarea', label: 'Tags (one per line)', default: D0.tags, rows: 6 },
  { type: 'group', key: 'gType', label: 'Typeface' },
  { key: 'fontFamily', type: 'font', label: 'Font', default: D0.fontFamily },
  select('fontWeight', 'Weight', opt([[400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra Bold'], [900, 'Black']])),
  range('fontSize', 'Font size', 16, 72, 1, { suffix: 'px' }),
  { type: 'group', key: 'gPills', label: 'Pills' },
  range('rows', 'Rows', 2, 9, 1),
  range('pillHeight', 'Pill height', 48, 180, 2, { suffix: 'px' }),
  range('gapX', 'Gap X', 0, 160, 1, { suffix: 'px' }),
  range('gapY', 'Gap Y', 0, 160, 1, { suffix: 'px' }),
  sw('arrowButton', 'Arrow button'),
  range('minWidth', 'Min width', 0, 900, 10, { suffix: 'px', showIf: { key: 'arrowButton', truthy: true } }),
  color('pillColor', 'Pill fill'),
  color('textColor', 'Text colour'),
  color('borderColor', 'Border'),
  range('rimGlow', 'Rim glow', 0, 100, 1, { suffix: '%' }),
  { type: 'group', key: 'gLogo', label: 'Centre Logo' },
  { key: 'media', type: 'media', label: 'Centre logo (a tile in the central row; none = no tile)', slots: { from: 'media', max: 1 }, accept: 'image', ifFewer: 'keep' },
  range('logoSize', 'Logo size', 40, 480, 5, { suffix: 'px' }),
  range('logoShadow', 'Logo shadow', 0, 100, 1, { suffix: '%' }),
  { type: 'group', key: 'gCamera', label: 'Camera & Motion' },
  select('lineMotion', 'Line motion', opt([['wave', 'Wave (speed varies)'], ['alternate', 'Alternate directions'], ['same', 'All one direction'], ['seeded', 'Random per line'], ['still', 'Static wall']])),
  select('cameraMove', 'Camera', opt([['sway', 'Sway / arc'], ['drift', 'Diagonal drift'], ['static', 'Locked off'], ['pushIn', 'Slow push in'], ['pullOut', 'Slow pull out']])),
  range('cameraAmount', 'Camera amount', 0, 300, 5, { suffix: '%' }),
  range('baseZoom', 'Zoom', 40, 300, 1, { suffix: '%' }),
  range('tilt', 'Tilt', -20, 20, 0.5, { suffix: '°' }),
  { type: 'group', key: 'gInOut', label: 'Intro & Outro' },
  sw('introPullBack', 'Intro pull-back'),
  range('introDuration', 'Intro length', 0.2, 4, 0.05, { suffix: 's', showIf: { key: 'introPullBack', truthy: true } }),
  range('introZoom', 'Intro pill fit', 40, 200, 1, { suffix: '%', showIf: { key: 'introPullBack', truthy: true } }),
  select('introEase', 'Intro ease', EASE_OPTIONS, { showIf: { key: 'introPullBack', truthy: true } }),
  sw('outroPushIn', 'Outro push-in'),
  range('outroDuration', 'Outro length', 0.2, 5, 0.05, { suffix: 's', showIf: { key: 'outroPushIn', truthy: true } }),
  select('outroEase', 'Outro ease', EASE_OPTIONS, { showIf: { key: 'outroPushIn', truthy: true } }),
  { type: 'group', key: 'gTiming', label: 'Timing' },
  range('speed', 'Speed', 0, 4, 0.05),
  range('duration', 'Duration', 2, 30, 0.5, { suffix: 's' }),
];

const TAU = Math.PI * 2, DEG = 180 / Math.PI;
const RIMS = [['#3b82f6', '#8b5cf6'], ['#ef4444', '#f97316'], ['#06b6d4', '#3b82f6'], ['#f43f5e', '#8b5cf6'], ['#f59e0b', '#ef4444'], ['#22d3ee', '#818cf8']];
const MAX_LAYERS = 396;
const PICS_MAX = 24;          // distinct pill-body pictures (the page decodes 48 inline SVGs at most, shared by the project)
const KAPPA = 0.5522847498;
const REQ_MAX = 128, REQ_TEXT = 256, REQ_CHARS = 4096;
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const noise = (x) => { const y = Math.sin(x) * 10000; return y - Math.floor(y); };
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
// the AE Smooth curve solved exactly (MotionFast's solver stops at 1e-4 of x; fitted keys would chase that jitter)
const aeSmooth = (() => {
  const [p1x, p1y, p2x, p2y] = [0.8820833270, 0, 0.2445833683, 1];
  const bx = (t) => 3 * p1x * t * (1 - t) * (1 - t) + 3 * p2x * t * t * (1 - t) + t * t * t;
  const by = (t) => 3 * p1y * t * (1 - t) * (1 - t) + 3 * p2y * t * t * (1 - t) + t * t * t;
  return (x) => { x = clamp01(x); let lo = 0, hi = 1; for (let i = 0; i < 52; i += 1) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m; } return by((lo + hi) / 2); };
})();
const DOLLY = {
  sine: (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(k)),
  cubic: (k) => easeInOutCubic(k),
  quad: (k) => { k = clamp01(k); return k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2; },
  smooth: (k) => aeSmooth(k),
  outCubic: (k) => easeOutCubic(k),
  inCubic: (k) => clamp01(k) ** 3,
};
const hexA = (hex, a) => {
  let s = String(hex || '#000').replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const v = parseInt(s.slice(0, 6), 16) || 0;
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${r4(clamp01(a))})`;
};
const svgUrl = (body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(body)}`;

// ── keys ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function key(t, D, value, easing = 'Linear', bezier = null) {
  const k = { position: r4(Math.min(100, Math.max(0, (t / D) * 100))), value: String(typeof value === 'number' ? r6(value) : value), easing };
  if (easing === 'Custom' && Array.isArray(bezier)) k.bezier = bezier.map((v) => r4(v));
  return k;
}
function track(D, entries) {
  const byPos = new Map();
  for (const [t, v, e, b] of entries) { const k = key(t, D, v, e || 'Linear', b); byPos.set(k.position, k); }
  return [...byPos.values()].sort((a, b) => a.position - b.position);
}
// f(t) over [t0, t1] as cubic Hermite Custom pieces (one-sided slopes at the ends), halved until within tol; kinks only
// on breaks; a flat stretch is a Linear key
function fitTrack(f, t0, t1, tol, breaks = []) {
  const cuts = [...new Set([t0, ...breaks.filter((b) => b > t0 + 1e-6 && b < t1 - 1e-6), t1])].sort((a, b) => a - b);
  const out = [];
  const piece = (a, b, depth) => {
    const h = b - a, fa = f(a), fb = f(b);
    const e = Math.min(1e-4, h / 8);
    const y1 = fa + (((f(a + e) - fa) / e) * h) / 3, y2 = fb - (((fb - f(b - e)) / e) * h) / 3;
    let worst = 0;
    for (let i = 1; i < 16; i += 1) { const u = i / 16, m = 1 - u; worst = Math.max(worst, Math.abs(m * m * m * fa + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * fb - f(a + u * h))); }
    const dy = fb - fa;
    const flat = Math.abs(dy) <= tol * 1e-3;
    let flatOk = false;
    if (flat) { flatOk = true; for (let i = 1; i < 16; i += 1) if (Math.abs(f(a + (i / 16) * h) - fa) > tol) { flatOk = false; break; } }
    const n1 = flat ? 0 : (y1 - fa) / dy, n2 = flat ? 0 : (y2 - fa) / dy;
    const ok = flat ? flatOk : worst <= tol && n1 >= -3 && n1 <= 4 && n2 >= -3 && n2 <= 4;
    if (!ok && depth < 14 && h > 2e-3) { piece(a, a + h / 2, depth + 1); piece(a + h / 2, b, depth + 1); return; }
    if (flat || !ok) out.push([a, fa, 'Linear']); else out.push([a, fa, 'Custom', [1 / 3, n1, 2 / 3, n2]]);
  };
  for (let i = 0; i + 1 < cuts.length; i += 1) piece(cuts[i], cuts[i + 1], 0);
  out.push([t1, f(t1), 'Linear']);
  return out.filter((k, i) => !(i > 0 && i + 1 < out.length && k[2] === 'Linear' && out[i - 1][2] === 'Linear' && k[1] === out[i - 1][1] && out[i + 1][1] === k[1]));
}
function scaledTrack(D, entries, limit) {
  const big = Math.max(0, ...entries.map((e) => Math.abs(e[1])));
  if (big <= limit) return { keys: track(D, entries), fx: null };
  const k = Math.ceil(big / limit);
  return { keys: track(D, entries.map(([t, v, e, b]) => [t, v / k, e, b])), fx: { type: 'custom', params: { code: `value*${k}` } } };
}

const tagsOf = (p) => { const tags = String(p.tags || '').split('\n').map((x) => x.trim()).filter(Boolean); return tags.length ? tags : ['Tag']; };
function measureKeys(tags) {
  const keyOf = new Map(), reqs = [];
  let chars = 0;
  for (const tag of tags) {
    if (keyOf.has(tag)) continue;
    const len = Array.from(tag).length;
    const ok = reqs.length < REQ_MAX && len <= REQ_TEXT && chars + len <= REQ_CHARS;
    keyOf.set(tag, ok ? `tag[${reqs.length}]` : null);
    if (ok) { reqs.push({ key: `tag[${reqs.length}]`, text: tag }); chars += len; }
  }
  return { keyOf, reqs };
}

export default {
  id: 'tag-wall',
  name: 'Tag Wall',
  category: 'Carousels',
  v: 2,
  fields,
  fromMotionParams(params) {
    const settings = {};
    for (const d of fields) if (d.type !== 'group' && d.type !== 'media' && params[d.key] !== undefined) settings[d.key] = params[d.key];
    // MotionFast's `logo` (an image list; it shows the first), or a generic `images` list
    const raw = params.logo != null ? params.logo : params.images;
    const list = (Array.isArray(raw) ? raw : [raw]).filter((u) => typeof u === 'string' && u);
    return { settings, media: list.slice(0, 1).map((url) => ({ url })) };
  },
  // every tag at the pills' font (1080-reference size)
  measure({ settings }) {
    const p = { ...D0, ...settings };
    const fs = Math.max(8, num(p.fontSize, 34));
    return measureKeys(tagsOf(p)).reqs.map((r) => ({ key: r.key, text: r.text, font: String(p.fontFamily || D0.fontFamily), size: fs, weight: num(p.fontWeight, 500) }));
  },
  build({ settings, media, frame, metrics }) {
    const p = { ...D0, ...settings };
    const { W, H } = frame;
    const warnings = [];
    const M = metrics || {};
    const D = Math.max(1, num(p.duration, 5));
    const s = H / 1080;
    const tags = tagsOf(p);
    const logoOn = Array.isArray(media) && media.length > 0;
    const rows = Math.max(2, Math.round(num(p.rows, 5)));
    const pillH = Math.max(20, num(p.pillHeight, 96));
    const fs = Math.max(8, num(p.fontSize, 34));
    const gapX = Math.max(0, num(p.gapX, 46));
    const stepY = pillH + Math.max(0, num(p.gapY, 52));
    const weight = num(p.fontWeight, 500);
    const family = String(p.fontFamily || D0.fontFamily);
    const arrow = p.arrowButton !== false;
    const padX = pillH * 0.42;
    const btn = arrow ? pillH * 0.62 + pillH * 0.22 : 0;
    const minW = arrow ? num(p.minWidth, 380) : 0;
    const logoSize = Math.max(20, num(p.logoSize, 90));
    const { keyOf } = measureKeys(tags);
    let estimated = 0;
    const metricOf = (tag) => {
      const m = keyOf.get(tag) && M[keyOf.get(tag)];
      if (m && Number.isFinite(m.width)) return { width: m.width, ascent: num(m.ascent, fs * 0.95), descent: num(m.descent, fs * 0.25), middle: num(m.middle, fs * 0.35) };
      estimated += 1;
      return { width: Array.from(tag).length * 0.55 * fs, ascent: fs * 0.95, descent: fs * 0.25, middle: fs * 0.35 };
    };

    // ── MotionFast's wall (buildLayouts) ──
    const layouts = [];
    for (let j = 0; j < rows; j += 1) {
      const items = [];
      let cur = 0, logoCenter = null;
      const logoAt = (logoOn && j === 0) ? Math.floor(tags.length / 2) : -1;
      for (let k = 0; k < tags.length; k += 1) {
        if (k === logoAt) { const w = logoSize * 1.15; items.push({ a: cur, w, logo: true, k: 'logo' }); logoCenter = cur + w / 2; cur += w + gapX; }
        const idx = (k + j * 3) % tags.length;
        const tag = tags[idx];
        const m = metricOf(tag);
        const w = Math.max(minW, Math.ceil(m.width) + padX * 2 + btn);
        items.push({ a: cur, w, tag, m, seed: j * 31.7 + idx * 7.13, k });
        cur += w + gapX;
      }
      layouts.push({ items, period: Math.max(1, cur), logoCenter });
    }
    const layoutOf = (nn) => layouts[((nn % rows) + rows) % rows];
    const avgW = layouts[0].period / layouts[0].items.length;
    const baseSpeed = num(p.speed, 1) * 150;
    const lineVelocity = (j) => {
      switch (p.lineMotion) {
        case 'still': return 0;
        case 'same': return 1;
        case 'alternate': return j % 2 ? -1 : 1;
        case 'seeded': { const dir = noise(j * 7.13 + 1.7) > 0.5 ? 1 : -1; return dir * (0.5 + noise(j * 3.71 + 0.3)); }
        default: return (j % 2 ? -1 : 1) * (0.55 + 0.45 * Math.sin(j * 1.1));
      }
    };
    const lineRaw = (nn, tau) => {
      const L = layoutOf(nn), v = lineVelocity(nn);
      let raw = v * baseSpeed * tau;
      if (L.logoCenter != null) raw -= L.logoCenter + v * baseSpeed * (D / 2);
      return raw;
    };
    const blockFit = (H / (rows * stepY * s)) * 1.02;
    const camBase = (t) => {
      const u = clamp01(t / D), a = num(p.cameraAmount, 100) / 100, stepX = avgW + gapX;
      let zoom = 1, px = 0, py = 0, rot = 0;
      switch (p.cameraMove) {
        case 'drift': px = (u - 0.5) * stepX * 1.6 * a; py = (u - 0.5) * stepY * 1.2 * a; break;
        case 'pushIn': zoom = lerp(1, 1 + 0.45 * a, easeInOutCubic(u)); break;
        case 'pullOut': zoom = lerp(1 + 0.45 * a, 1, easeInOutCubic(u)); break;
        case 'sway':
          px = Math.sin(u * TAU * 0.75) * stepX * 0.6 * a; py = Math.cos(u * TAU * 0.55) * stepY * 0.5 * a;
          rot = Math.sin(u * TAU * 0.5) * 0.014 * a; zoom = 1 + 0.10 * a * Math.sin(u * TAU * 0.35);
          break;
        default: break;
      }
      return { zoom, px, py, rot };
    };
    const dolly = (k, z0, z1, fromX, fromY, toX, toY) => {
      const a = 1 / z0, b = 1 / z1;
      const z = Math.exp(lerp(Math.log(z0), Math.log(z1), k));
      const kp = Math.abs(b - a) > 1e-9 ? clamp01((1 / z - a) / (b - a)) : k;
      return { zoom: z, x: lerp(fromX, toX, kp), y: lerp(fromY, toY, kp) };
    };
    const nearestPill = (cx, cy, tau, want = 'pill') => {
      const nn = want === 'logo' ? Math.round(cy / (stepY * rows)) * rows : Math.round(cy / stepY);
      const L = layoutOf(nn), raw = lineRaw(nn, tau);
      const base = Math.floor((cx - raw) / L.period);
      let best = null, bestD = Infinity;
      for (let r = base - 1; r <= base + 1; r += 1) for (const it of L.items) {
        if (want === 'logo' ? !it.logo : it.logo) continue;
        const c = raw + r * L.period + it.a + it.w / 2;
        const d = Math.abs(c - cx);
        if (d < bestD) { bestD = d; best = { cx: c, cy: nn * stepY, w: it.w, item: it, n: nn, r }; }
      }
      return best;
    };
    const pillFit = (w) => Math.min(W / (w * s), H / (pillH * s)) * 0.92;
    const introD = Math.min(Math.max(0.2, num(p.introDuration, 1.6)), D);
    const outroD = Math.min(Math.max(0.2, num(p.outroDuration, 2.2)), D);
    const outroT0 = D - outroD;
    const intro0 = nearestPill(0, 0, 0);
    const cam0 = camBase(outroT0);
    const outroTarget = p.outroPushIn ? (nearestPill(cam0.px, cam0.py, outroT0, logoOn ? 'logo' : 'pill') || nearestPill(cam0.px, cam0.py, outroT0)) : null;
    const cameraAt = (t) => {
      const cam = camBase(t);
      let zoom = cam.zoom * (num(p.baseZoom, 100) / 100) * blockFit, px = cam.px, py = cam.py;
      const rot = cam.rot + (num(p.tilt, 0) * Math.PI) / 180;
      if (p.introPullBack !== false && t < introD && intro0) {
        const k = (DOLLY[p.introEase] || DOLLY.smooth)(clamp01(t / introD));
        const z0 = Math.max(1e-4, pillFit(intro0.w) * (num(p.introZoom, 100) / 100));
        const d = dolly(k, z0, zoom, intro0.cx, intro0.cy, px, py);
        zoom = d.zoom; px = d.x; py = d.y;
      }
      if (outroTarget && t > outroT0) {
        const k = (DOLLY[p.outroEase] || DOLLY.sine)((t - outroT0) / outroD);
        const c0 = outroTarget, L0 = layoutOf(c0.n);
        const tx = lineRaw(c0.n, t) + c0.r * L0.period + c0.item.a + c0.item.w / 2;
        const z1 = Math.max(1e-4, (c0.item.logo ? Math.min(W / (c0.w * s), H / (logoSize * s)) * 0.55 : pillFit(c0.w)) * (num(p.introZoom, 100) / 100));
        const d = dolly(k, zoom, z1, px, py, tx, c0.cy);
        zoom = d.zoom; px = d.x; py = d.y;
      }
      return { zoom, px, py, rot };
    };

    // ── what MotionFast draws over the clip: every tile copy, when it is in its cull rectangle ──
    const SAMPLES = Math.max(60, Math.ceil(D * 30));
    const widest = Math.max(...layouts.flatMap((L) => L.items.map((i) => i.w)));
    const tallest = Math.max(pillH, logoOn ? logoSize * 1.6 : 0);
    const seen = new Map();   // key → { n, r, it, first, last, zmax }
    let zMaxAll = 0;
    for (let i = 0; i <= SAMPLES; i += 1) {
      const t = (D * i) / SAMPLES;
      const c = cameraAt(t);
      if (!(c.zoom > 0)) continue;
      zMaxAll = Math.max(zMaxAll, c.zoom);
      const scl = c.zoom * s, cos = Math.cos(-c.rot), sin = Math.sin(-c.rot);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [sx, sy] of [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]) {
        const wx = c.px + (sx * cos - sy * sin) / scl, wy = c.py + (sx * sin + sy * cos) / scl;
        minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); minY = Math.min(minY, wy); maxY = Math.max(maxY, wy);
      }
      const n0 = Math.floor((minY - tallest) / stepY), n1 = Math.ceil((maxY + tallest) / stepY);
      for (let nn = n0; nn <= n1; nn += 1) {
        const L = layoutOf(nn), raw = lineRaw(nn, t);
        const rA = Math.floor((minX - raw - widest) / L.period) - 1, rB = Math.ceil((maxX - raw + widest) / L.period) + 1;
        for (let r = rA; r <= rB; r += 1) for (const it of L.items) {
          const x = raw + r * L.period + it.a;
          const pad = it.logo ? logoSize * 1.6 : 0;
          if (x + it.w + pad < minX || x - pad > maxX) continue;
          const k = `${nn}:${r}:${it.k}`;
          const e = seen.get(k);
          if (e) { e.last = i; e.zmax = Math.max(e.zmax, c.zoom); } else seen.set(k, { n: nn, r, it, first: i, last: i, zmax: c.zoom });
        }
      }
    }

    // ── layers ──
    const layers = [];
    const child = (parent) => ({ keyframeParenting: { parentItemId: parent, type: 'additive' } });
    const breaks = [introD, outroT0].filter((x) => x > 0 && x < D);
    const camTol = 0.2 / Math.max(1, zMaxAll);
    layers.push({
      key: 'camera', type: 'null', name: 'Camera',
      propertyKeyframes: {
        rotate: track(D, fitTrack((t) => cameraAt(t).rot * DEG, 0, D, 0.004, breaks)),
        scale: track(D, fitTrack((t) => cameraAt(t).zoom, 0, D, 1e-4 * Math.max(1, zMaxAll), breaks)),
      },
    });
    const wx = scaledTrack(D, fitTrack((t) => -cameraAt(t).px * s, 0, D, camTol, breaks), 1150);
    const wy = scaledTrack(D, fitTrack((t) => -cameraAt(t).py * s, 0, D, camTol, breaks), 1150);
    layers.push({
      key: 'world', type: 'null', name: 'World', ...child('camera'),
      propertyKeyframes: { translateX: wx.keys, translateY: wy.keys },
      ...(wx.fx || wy.fx ? { propertyKeyframeFx: { ...(wx.fx ? { translateX: wx.fx } : {}), ...(wy.fx ? { translateY: wy.fx } : {}) } } : {}),
    });
    // the copies, row by row (MotionFast's order: rows top to bottom, copies left to right), logos last
    const all = [...seen.values()].sort((a, b) => a.n - b.n || (a.r * layoutOf(a.n).period + a.it.a) - (b.r * layoutOf(b.n).period + b.it.a));
    const pillsAll = all.filter((e) => !e.it.logo), logos = all.filter((e) => e.it.logo);
    const rowsUsed = [...new Set(all.map((e) => e.n))];
    const rim = num(p.rimGlow, 65);
    const shadow = num(p.logoShadow, 70);
    // the pill widths that get a shared body picture: the PICS_MAX with the most copies (ties: the narrower)
    const wKey = (w) => String(r4(w));
    const copiesOf = new Map();
    for (const e of pillsAll) copiesOf.set(wKey(e.it.w), (copiesOf.get(wKey(e.it.w)) || 0) + 1);
    const picWidths = new Set([...copiesOf.keys()].sort((a, b) => copiesOf.get(b) - copiesOf.get(a) || Number(a) - Number(b)).slice(0, PICS_MAX));
    const costOf = (e) => 2 + (rim > 0 ? 1 : 0) + (arrow && !picWidths.has(wKey(e.it.w)) ? 1 : 0);
    const perLogo = shadow > 0 ? 2 : 1;
    const budget = MAX_LAYERS - 2 - rowsUsed.length - logos.length * perLogo;
    let kept = pillsAll;
    if (pillsAll.reduce((a, e) => a + costOf(e), 0) > budget) {
      // keep the copies seen longest
      const keep = new Set();
      let used = 0;
      for (const e of [...pillsAll].sort((a, b) => (b.last - b.first) - (a.last - a.first))) {
        if (used + costOf(e) > budget) continue;
        keep.add(e); used += costOf(e);
      }
      warnings.push(`Too many tiles in view: ${pillsAll.length - keep.size} of ${pillsAll.length} tile copies are left out (400 layers at most).`);
      kept = pillsAll.filter((e) => keep.has(e));
    }
    const spanOf = (e) => {
      const t0 = Math.max(0, ((e.first - 1) / SAMPLES) * D), t1 = Math.min(D, ((e.last + 1) / SAMPLES) * D);
      const a = Math.floor(t0 * 1e4) / 1e4;
      let b = Math.ceil(t1 * 1e4) / 1e4;
      if (b - a < 0.1) b = Math.min(D, a + 0.1);
      const st = Math.min(a, D - 0.1);
      return b >= D - 1e-9 ? (st > 0 ? { freeStart: r4(st) } : {}) : { ...(st > 0 ? { freeStart: r4(st) } : {}), trimEnd: r4(b - st) };
    };
    const rowKey = (nn) => `row[${nn}]`;
    for (const nn of rowsUsed) {
      const v = lineVelocity(nn);
      const raw = scaledTrack(D, [[0, lineRaw(nn, 0) * s, 'Linear'], [D, lineRaw(nn, D) * s, 'Linear']], 1150);
      layers.push({
        key: rowKey(nn), type: 'null', name: `Row ${nn}`, ...child('world'), panY: r6(((nn * stepY * s) / H) * 100),
        ...(v ? { propertyKeyframes: { translateX: raw.keys }, ...(raw.fx ? { propertyKeyframeFx: { translateX: raw.fx } } : {}) } : { panX: r6(((lineRaw(nn, 0) * s) / W) * 100) }),
      });
    }
    // the pill body (fill, 2 px border, the send button) as one picture per width; MotionFast's order is fill, border,
    // rim, button, tag (the rim on the outline and the button inside it never overlap)
    const h = pillH, m = 3, dBtn = h * 0.62;
    const btnBody = (cx, cy) => {
      const sA = dBtn * 0.22;
      return `<circle cx="${r4(cx)}" cy="${r4(cy)}" r="${r4(dBtn / 2)}" fill="#2b3040" stroke="rgba(255,255,255,0.1)" stroke-width="1.5"/>`
        + `<path d="M${r4(cx)} ${r4(cy + sA)}L${r4(cx)} ${r4(cy - sA)}M${r4(cx - sA * 0.8)} ${r4(cy - sA * 0.15)}L${r4(cx)} ${r4(cy - sA)}L${r4(cx + sA * 0.8)} ${r4(cy - sA * 0.15)}" fill="none" stroke="#e8ecf5" stroke-width="${r4(Math.max(2, dBtn * 0.09))}" stroke-linecap="round" stroke-linejoin="round"/>`;
    };
    const bodySvg = (w, Q) => {
      const rect = `<rect x="0" y="0" width="${r4(w)}" height="${r4(h)}" rx="${r4(Math.min(h / 2, w / 2))}"`;
      const btn = arrow ? btnBody(w - h * 0.19 - dBtn / 2, h / 2) : '';
      const pxW = (w + 2 * m) * s * Q, pxH = (h + 2 * m) * s * Q;
      return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${r4(pxW)}" height="${r4(pxH)}" viewBox="${-m} ${-m} ${r4(w + 2 * m)} ${r4(h + 2 * m)}">${rect} fill="${p.pillColor}" stroke="${p.borderColor}" stroke-width="2"/>${btn}</svg>`);
    };
    const btnSvg = (Q) => {
      const b = dBtn + 2 * m;
      return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${r4(b * s * Q)}" height="${r4(b * s * Q)}" viewBox="${-m} ${-m} ${r4(b)} ${r4(b)}">${btnBody(dBtn / 2, dBtn / 2)}</svg>`);
    };
    // the pill's outline as the app's closed path in its own box (w × h): a canvas roundRect from (r, 0), clockwise
    const pillPath = (w) => {
      const r = Math.min(h / 2, w / 2), K = KAPPA * r;
      const raw = [
        [r, 0, [-K, 0], [0, 0]], [w - r, 0, [0, 0], [K, 0]], [w, r, [0, -K], [0, 0]], [w, h - r, [0, 0], [0, K]],
        [w - r, h, [K, 0], [0, 0]], [r, h, [0, 0], [-K, 0]], [0, h - r, [0, K], [0, 0]], [0, r, [0, 0], [0, -K]],
      ];
      const pts = [];
      for (const a of raw) {
        const prev = pts[pts.length - 1];
        if (prev && Math.abs(prev[0] - a[0]) < 1e-9 && Math.abs(prev[1] - a[1]) < 1e-9) prev[3] = a[3];   // a zero-length side
        else pts.push([...a]);
      }
      const last = pts[pts.length - 1];
      if (pts.length > 1 && Math.abs(last[0] - pts[0][0]) < 1e-9 && Math.abs(last[1] - pts[0][1]) < 1e-9) { pts[0][2] = last[2]; pts.pop(); }
      return {
        closed: true,
        points: pts.map(([x, y, hi, ho]) => ({ x: r4(x / w - 0.5), y: r4(y / h - 0.5), hIn: { x: r4(hi[0] / w), y: r4(hi[1] / h) }, hOut: { x: r4(ho[0] / w), y: r4(ho[1] / h) }, manual: true })),
      };
    };
    // MotionFast's createLinearGradient(x, y, x + w, y + h): the CSS angle of that diagonal (its gradient line is then
    // exactly the diagonal's length, centred on the box: stops 0 / 50 / 100 %)
    const rimOf = (it) => {
      const pair = RIMS[Math.floor(noise(it.seed + 4.2) * RIMS.length) % RIMS.length];
      const flip = noise(it.seed + 8.8) > 0.5;
      const a = (rim / 100) * (0.35 + 0.4 * noise(it.seed + 2.2));
      const deg = r4(90 + Math.atan2(h, it.w) * DEG);
      const c0 = hexA(pair[flip ? 1 : 0], a);
      return { color: c0, css: `linear-gradient(${deg}deg, ${c0} 0%, ${hexA(pair[0], 0)} 50%, ${hexA(pair[flip ? 0 : 1], a * 0.9)} 100%)` };
    };
    const at = (x, y) => ({ panX: r6(((x * s) / W) * 100), panY: r6(((y * s) / H) * 100) });
    const qOf = (z) => Math.min(10, Math.max(1, Math.ceil(z * 2) / 2));
    // every pill of one width shares its body picture, drawn at the largest zoom any of them is seen at; the button
    // picture (pills without a body picture) likewise
    const bodyQ = new Map();
    let btnQ = 1;
    for (const e of kept) {
      if (picWidths.has(wKey(e.it.w))) bodyQ.set(wKey(e.it.w), Math.max(bodyQ.get(wKey(e.it.w)) || 1, qOf(e.zmax)));
      else btnQ = Math.max(btnQ, qOf(e.zmax));
    }
    for (const e of kept) {
      const L = layoutOf(e.n), it = e.it;
      const x = e.r * L.period + it.a;            // the copy's left edge, in its row
      const k = `${rowKey(e.n)}.c[${e.r}:${it.k}]`;
      const span = spanOf(e);
      const own = { ...child(rowKey(e.n)), ...span };
      const Qs = qOf(e.zmax);                     // a shape is rasterised at its own size: drawn Qs × and zoomed back
      if (picWidths.has(wKey(it.w))) {
        const Q = bodyQ.get(wKey(it.w));
        layers.push({ key: `${k}.pill`, type: 'image', name: `Pill ${it.tag}`, src: bodySvg(it.w, Q), zoom: r6(1 / Q), ...own, ...at(x + it.w / 2, 0) });
      } else {
        layers.push({
          key: `${k}.pill`, type: 'shape', name: `Pill ${it.tag}`, zoom: r6(1 / Qs), ...own, ...at(x + it.w / 2, 0),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(it.w * s * Qs), shapeHeightPx: r4(h * s * Qs),
          borderRadius: r4(Math.min(h / 2, it.w / 2) * s * Qs), shapeFillColor: p.pillColor, borderWidth: r4(2 * s * Qs), borderColor: p.borderColor,
        });
        if (arrow) layers.push({ key: `${k}.btn`, type: 'image', name: `Button ${it.tag}`, src: btnSvg(btnQ), zoom: r6(1 / btnQ), ...own, ...at(x + it.w - h * 0.19 - dBtn / 2, 0) });
      }
      if (rim > 0) {
        const g = rimOf(it);
        layers.push({
          key: `${k}.rim`, type: 'shape', name: `Rim ${it.tag}`, zoom: r6(1 / Qs), ...own, ...at(x + it.w / 2, 0),
          shapeType: 'path', shapePath: pillPath(it.w), shapePathRenderMode: 'stroke', shapeSizeUnit: 'px',
          shapeWidthPx: r4(it.w * s * Qs), shapeHeightPx: r4(h * s * Qs), lineWidth: r4(2.5 * s * Qs), lineCap: 'butt', lineJoin: 'miter',
          shapeFillColor: g.color, shapeBackground: { type: 'gradient', solidColor: '#000000', gradientCss: g.css },
        });
      }
      // the tag: MotionFast's 'middle' line at the pill's middle + 0.04 em, from padX (a centred line on its measured
      // width: a wide text box would be held to the frame)
      const Qt = Math.max(1, Math.min(Qs, Math.floor((1000 / (fs * s)) * 4) / 4));   // (a text layer's size stops at 1000 px)
      const drop = it.m.middle - (it.m.ascent - it.m.descent) / 2;
      layers.push({
        // (drawn Q × larger and zoomed back: a text layer is rasterised at its own size, so under the camera's zoom it
        // would be soft)
        key: `${k}.tag`, type: 'text', name: `Tag ${it.tag}`, ...child(rowKey(e.n)), ...span, zoom: r6(1 / Qt),
        textContent: it.tag, textColor: p.textColor, textFontFamily: family, textFontWeight: weight,
        textFontSizeUnit: 'px', textFontSize: r4(fs * s * Qt), textAlign: 'center', textNoWrap: true, textLineHeight: 1,
        ...at(x + padX + it.m.width / 2, fs * 0.04 + drop),
      });
    }
    // the logo tiles: the halo (a dark radial from 0.2 to 1.6 × the logo size: the box is 2 × 1.6 × size, the app's
    // radial reaches the box's corners, so the stops sit at 1/√2 of MotionFast's) and the logo, fitted inside its size
    for (const e of logos) {
      const L = layoutOf(e.n);
      const cx = e.r * L.period + e.it.a + e.it.w / 2;
      const k = `${rowKey(e.n)}.logo[${e.r}]`;
      const span = spanOf(e);
      if (shadow > 0) {
        const R = logoSize * 1.6;
        const st = (f) => `${r4((f / Math.SQRT2) * 100)}%`;
        const c0 = `rgba(0,0,0,${r4(0.75 * clamp01(shadow / 100))})`;
        layers.push({
          key: `${k}.halo`, type: 'shape', name: 'Logo halo', ...child(rowKey(e.n)), ...span, ...at(cx, 0),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r4(2 * R * s), shapeHeightPx: r4(2 * R * s), shapeFillColor: 'rgba(0,0,0,0)',
          shapeBackground: { type: 'gradient', solidColor: '#000000', gradientCss: `radial-gradient(circle, ${c0} 0%, ${c0} ${st(0.2 / 1.6)}, rgba(0,0,0,0) ${st(1)}, rgba(0,0,0,0) 100%)` },
        });
      }
      layers.push({
        key: `${k}.img`, type: 'image', name: 'Logo', media: 0, photoSlot: { note: 'Logo' }, ...child(rowKey(e.n)), ...span, ...at(cx, 0),
        box: { w: r4(logoSize * s), h: r4(logoSize * s), fit: 'contain' },
      });
    }
    if (estimated) warnings.push('No text metrics from the host: the pills are sized from an estimate (0.55 em a letter); a tag may not fit its pill.');
    return { duration: D, layers, warnings };
  },
};
