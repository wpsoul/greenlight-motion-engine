// Media Tunnel (MotionFast `media-tunnel`): the camera flies down a tube lined with pictures. Styles Tunnel, Corridor,
// Gallery, Mosaic and Hex (one tube: a cross-section swept in rings, each wall split into panels); shape, walls, fill
// pattern, grid lines, camera and fog as MotionFast's.
//
// Built from ordinary layers in real 3D, filmed by the sequence's own camera, as Dive is: a Field null scaled
// L / (persp·S) (L the editor's lens distance, S = H / 1080) holds every panel at MotionFast's place in the tube and
// translateZ (persp − depth)·S; the camera's camZoom persp·S / L films it from MotionFast's eye, so every panel corner
// lands where MotionFast draws it. The roll (and the spin over the clip) turns the Field null; the vanishing point is
// the camera's lens shift (camShiftX / camShiftY: MotionFast slides its whole picture, the perspective unchanged).
//
// A panel is a picture lying on its wall. A layer is NOT one panel: the panels of a ring come in at the far end and
// leave at the near end, so a layer shows one panel after another of the same picture (the panels at once of a picture
// = its layers), jumping while it shows nothing (Tiled Gallery's reuse).
//   - A photo panel is its photo slot's picture (a cover box) moving with its ring; MotionFast's near and far cuts are
//     the box's window keyed along the depth.
//   - The fog is a gradient ACROSS a panel (its shade grows with depth). It is fixed in the tube, not on the panel: a
//     long strip on the wall carrying the fog's gradient (fog0 → far) stays where it is, and a panel's window slides
//     along it (its box mask keyed): the fog over the panel is exact at every depth, with no picture repainted. A
//     placeholder plate is that same strip painted plate-and-fog (one layer a plate); a photo panel takes a second,
//     fog-coloured strip over it. A strip longer than 38 windows (the mask's 2 % floor) is cut in bands that overlap by
//     a window; a panel hands over from one band's layer to the next where both show it alike.
//   - The grid lines keep a constant width on screen: they are camera-locked flat shapes over the tube. A line along
//     the tube is a thin rectangle from MotionFast's far cut to its near cut with the fog and the fade in its gradient
//     (continuous: MotionFast steps them ring by ring); a ring is one thin rectangle an edge, scaled as it nears.
// More panels at once than a template's 400 layers hold (Mosaic, Round): the farthest are left out (a warning).
//
// A built-in script (PLANS/ESSENTIAL_TEMPLATES.md §14): it imports nothing, so this same text also runs as a
// `kind: "script"` source. Numbers are MotionFast's (motionTemplates/mediaTunnel.js).
const REF_H = 1080;
const LENS_FOV = 28;                      // the editor's camera (projectCamera.js CAMERA_FOV)
const MAX_LAYERS = 400;                   // a template's layers (scriptGuest.js SCRIPT_LIMITS.layers)
const GAP = 0.004;                        // s a layer shows nothing before it takes its next panel
const EPS = 1e-5;                         // s
const PLACEHOLDERS = ['#1d9bf1', '#f9492d', '#ffffff', '#33efab'];
const STYLES = {
  tunnel: { shape: 'box', ax: 525, ay: 525, seg: 1000, cells: 1, walls: 'all', gapX: 0.105, gapZ: 0.0975, persp: 990,
    near: 300, far: 4700, fade: 487.5, fog0: 1000, shade: 0.225, speed: 800, pattern: 'full', grid: 'none' },
  corridor: { shape: 'box', ax: 1068.125, ay: 960, seg: 501, cells: 4, walls: 'all', gapX: 0.012, gapZ: 0.012, persp: 1000,
    near: 501, far: 7465, fade: 739, fog0: 4008, shade: 0.35, speed: 536.8, pattern: 'reference', grid: 'cells' },
  gallery: { shape: 'box', ax: 760, ay: 560, seg: 900, cells: 1, walls: 'sides', gapX: 0.32, gapZ: 0.333, persp: 1000,
    near: 250, far: 7200, fade: 900, fog0: 1500, shade: 0.5, speed: 700, pattern: 'full', grid: 'edges' },
  mosaic: { shape: 'box', ax: 700, ay: 700, seg: 260, cells: 6, walls: 'all', gapX: 0.077, gapZ: 0.07, persp: 1000,
    near: 260, far: 6000, fade: 800, fog0: 1500, shade: 0.45, speed: 650, pattern: 'full', grid: 'none' },
  hex: { shape: 'hexagon', ax: 620, ay: 620, seg: 720, cells: 2, walls: 'all', gapX: 0.11, gapZ: 0.056, persp: 1000,
    near: 300, far: 6400, fade: 800, fog0: 1500, shade: 0.4, speed: 720, pattern: 'full', grid: 'rings' },
};
const SHAPES = { box: 4, hexagon: 6, octagon: 8, round: 16 };
const WALLS = { all: [0, 1, 2, 3], sides: [0, 1], 'floor-ceiling': [2, 3], 'sides-floor': [0, 1, 3] };
const PATTERNS = ['full', 'reference', 'scattered', 'checker'];
const GRIDS = ['none', 'edges', 'rings', 'cells'];
const REF_ROWS = [
  'o.#..o#..#.oo...', '....o#.....o...#', 'o...o..#.#o...#.', '#..##.#.....o.#.', '......#..#.#...#',
  '.##...#....#..##', '.o##....##.....#', '..#..#.#........', '.#.o......o.#..#', '.#..#....##o.o#.',
  '#....o...#.....#', 'o.......#....#..', '.#.o.....##.####', '....o..#..##....', '......#.#.#.....',
];
const REF_GROUP = [2, 3, 1, 0];

const opts = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const fields = [
  { type: 'group', key: 'gMedia', label: 'Media' },
  { key: 'media', type: 'media', label: 'Images / videos', slots: { from: 'media', max: 64 }, accept: 'media', ifFewer: 'reuse' },
  { key: 'fillEmpty', type: 'switch', label: 'Repeat media', default: true },
  { type: 'group', key: 'gPlates', label: 'Placeholders' },
  { key: 'color1', type: 'color', label: 'Fill 1', default: PLACEHOLDERS[0] },
  { key: 'color2', type: 'color', label: 'Fill 2', default: PLACEHOLDERS[1] },
  { key: 'color3', type: 'color', label: 'Fill 3', default: PLACEHOLDERS[2] },
  { key: 'color4', type: 'color', label: 'Fill 4', default: PLACEHOLDERS[3] },
  { type: 'group', key: 'gTunnel', label: 'Tunnel' },
  { key: 'style', type: 'select', label: 'Style', default: 'tunnel', options: opts([['tunnel', 'Tunnel'], ['corridor', 'Corridor'], ['gallery', 'Gallery'], ['mosaic', 'Mosaic'], ['hex', 'Hex']]) },
  { key: 'shape', type: 'select', label: 'Shape', default: 'style', options: opts([['style', 'Style default'], ['box', 'Box'], ['hexagon', 'Hexagon'], ['octagon', 'Octagon'], ['round', 'Round']]) },
  { key: 'walls', type: 'select', label: 'Walls', default: 'style', showIf: { key: 'shape', in: ['style', 'box'] },
    options: opts([['style', 'Style default'], ['all', 'All four'], ['sides', 'Left & right'], ['floor-ceiling', 'Floor & ceiling'], ['sides-floor', 'Sides & floor']]) },
  { key: 'cells', type: 'select', label: 'Panels across', default: 'style', options: opts([['style', 'Style default'], ...[1, 2, 3, 4, 5, 6].map((k) => [String(k), String(k)])]) },
  { key: 'pattern', type: 'select', label: 'Fill', default: 'style', options: opts([['style', 'Style default'], ['full', 'Every panel'], ['reference', 'Corridor pattern'], ['scattered', 'Scattered'], ['checker', 'Checker']]) },
  { key: 'tubeWidth', type: 'range', label: 'Width', default: 100, min: 30, max: 250, step: 1, suffix: '%' },
  { key: 'tubeHeight', type: 'range', label: 'Height', default: 100, min: 30, max: 250, step: 1, suffix: '%' },
  { key: 'panelDepth', type: 'range', label: 'Panel length', default: 100, min: 30, max: 300, step: 1, suffix: '%' },
  { key: 'gap', type: 'range', label: 'Gap', default: 100, min: 0, max: 400, step: 1, suffix: '%' },
  { key: 'radius', type: 'range', label: 'Corner radius', default: 0, min: 0, max: 120, step: 1 },
  { key: 'accent', type: 'color', label: 'Accent tiles', default: '#b4561a', showIf: { key: 'pattern', notEquals: 'full' } },
  { type: 'group', key: 'gGrid', label: 'Grid lines' },
  { key: 'grid', type: 'select', label: 'Lines', default: 'style', options: opts([['style', 'Style default'], ['none', 'None'], ['edges', 'Edges'], ['rings', 'Edges + rings'], ['cells', 'Full grid']]) },
  { key: 'lineColor', type: 'color', label: 'Line colour', default: '#5f6166', showIf: { key: 'grid', notEquals: 'none' } },
  { key: 'lineWidth', type: 'range', label: 'Line width', default: 2, min: 0.5, max: 12, step: 0.5, showIf: { key: 'grid', notEquals: 'none' } },
  { type: 'group', key: 'gMotion', label: 'Motion' },
  { key: 'direction', type: 'select', label: 'Direction', default: 'forward', options: opts([['forward', 'Forward (fly in)'], ['backward', 'Backward (fly out)']]) },
  { key: 'speed', type: 'range', label: 'Speed', default: 100, min: 0, max: 400, step: 1, suffix: '%' },
  { key: 'seamless', type: 'switch', label: 'Seamless loop', default: true },
  { key: 'duration', type: 'range', label: 'Duration', default: 10, min: 2, max: 60, step: 0.1, suffix: 's' },
  { type: 'group', key: 'gCamera', label: 'Camera' },
  { key: 'zoom', type: 'range', label: 'Zoom', default: 100, min: 40, max: 250, step: 1, suffix: '%' },
  { key: 'eyeX', type: 'range', label: 'Camera X', default: 0, min: -85, max: 85, step: 1, suffix: '%' },
  { key: 'eyeY', type: 'range', label: 'Camera Y', default: 0, min: -85, max: 85, step: 1, suffix: '%' },
  { key: 'vanishX', type: 'range', label: 'Vanishing point X', default: 0, min: -60, max: 60, step: 1, suffix: '%' },
  { key: 'vanishY', type: 'range', label: 'Vanishing point Y', default: 0, min: -60, max: 60, step: 1, suffix: '%' },
  { key: 'roll', type: 'range', label: 'Roll', default: 0, min: -180, max: 180, step: 1, suffix: '°' },
  { key: 'spin', type: 'range', label: 'Spin over clip', default: 0, min: -720, max: 720, step: 15, suffix: '°' },
  { type: 'group', key: 'gDepth', label: 'Depth' },
  { key: 'depth', type: 'range', label: 'View distance', default: 100, min: 30, max: 250, step: 1, suffix: '%' },
  { key: 'fog', type: 'range', label: 'Fog', default: 100, min: 0, max: 400, step: 1, suffix: '%' },
  { key: 'fogColor', type: 'color', label: 'Fog colour', default: '#000000' },
];

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mod = (a, k) => ((a % k) + k) % k;
const r6 = (v) => { const x = Math.round(v * 1e6) / 1e6; return Object.is(x, -0) ? 0 : x; };
const r4 = (v) => { const x = Math.round(v * 1e4) / 1e4; return Object.is(x, -0) ? 0 : x; };
const n = (v) => { const x = Number(v); return Math.abs(x) < 1e-12 ? '0' : String(Number(x.toPrecision(10))); };
const DEG = Math.PI / 180;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function hash01(a, b) {                   // MotionFast's
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function parseColor(c, fallback) {        // MotionFast's: '#rgb' / '#rrggbb' / '#rrggbbaa' / 'rgb(a)(…)' → [r, g, b, a]
  const s = typeof c === 'string' ? c.trim() : '';
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    if (h.length === 6 || h.length === 8) {
      const k = (i) => parseInt(h.slice(i, i + 2), 16);
      return [k(0), k(2), k(4), h.length === 8 ? k(6) / 255 : 1];
    }
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (v.length >= 3 && v.every(Number.isFinite)) return [v[0], v[1], v[2], v.length > 3 ? clamp(v[3], 0, 1) : 1];
  }
  return fallback || [0, 0, 0, 1];
}
const mixColor = (a, b, t) => [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * t);
const rgbaStr = (c) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Number(clamp(c[3], 0, 1).toFixed(4))})`;
const hex2 = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
const hexOf = (c) => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;

// ---- MotionFast's tube (its buildPlan, crossSection, plateBlock, cellKind, mediaIndex) ----
function crossSection(N, ax, ay) {
  const step = (2 * Math.PI) / N, phi0 = (Math.PI / 2) % step, tn = Math.tan(Math.PI / N);
  const verts = [], raw = [];
  for (let k = 0; k < N; k += 1) {
    const ph = phi0 + k * step, c = Math.cos(ph), s = Math.sin(ph);
    const A = [(c + tn * s) * ax, (s - tn * c) * ay], B = [(c - tn * s) * ax, (s + tn * c) * ay];
    verts.push(B);
    raw.push([A, B]);
  }
  const order = N === 4 ? [2, 0, 3, 1] : raw.map((_, k) => k);
  const walls = order.map((k) => {
    let [p0, p1] = raw[k];
    let ux = p1[0] - p0[0], uy = p1[1] - p0[1];
    const side = Math.abs(uy) >= Math.abs(ux) - 1e-9;
    if ((side && uy < 0) || (!side && ux < 0)) { [p0, p1] = [p1, p0]; ux = -ux; uy = -uy; }
    const len = Math.hypot(ux, uy) || 1;
    ux /= len; uy /= len;
    let nn = [-uy, ux];
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
    if (nn[0] * -mx + nn[1] * -my < 0) nn = [uy, -ux];
    return { p0, p1, n: nn, u: [ux, uy], len, side, zFar: ux * nn[1] - uy * nn[0] < 0, yNear: nn[0] * uy - nn[1] * ux > 0 };
  });
  return { verts, walls };
}
function plateBlock(rows, N, cells, wallSet) {
  const P = PLACEHOLDERS.length;
  const { walls } = crossSection(N, 1, 1);
  const ang = [];
  walls.forEach((w, k) => {
    if (wallSet && !wallSet.includes(k)) return;
    for (let c = 0; c < cells; c += 1) {
      const f = (c + 0.5) / cells;
      ang.push([Math.atan2(w.p0[1] + f * (w.p1[1] - w.p0[1]), w.p0[0] + f * (w.p1[0] - w.p0[0])), k * cells + c]);
    }
  });
  ang.sort((a, b) => a[0] - b[0]);
  const C = ang.length, col = new Int16Array(N * cells);
  ang.forEach(([, j], r) => { col[j] = r; });
  const grid = new Int8Array(rows * C).fill(-1);
  const at = (b, r) => grid[mod(b, rows) * C + mod(r, C)];
  let seed = 1234567;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const used = new Float64Array(P);
  for (let b = 0; b < rows; b += 1) {
    for (let r = 0; r < C; r += 1) {
      let best = 0, bestScore = Infinity;
      for (let m = 0; m < P; m += 1) {
        let score = used[m] * 4 + rnd();
        for (let db = -1; db <= 1; db += 1) {
          for (let dr = -1; dr <= 1; dr += 1) {
            if ((!db && !dr) || at(b + db, r + dr) !== m) continue;
            score += db && dr ? 40 : 1e6;
          }
        }
        if (score < bestScore) { bestScore = score; best = m; }
      }
      grid[b * C + r] = best;
      used[best] += 1;
    }
  }
  const NC = N * cells, out = new Int8Array(rows * NC);
  for (let b = 0; b < rows; b += 1) for (let j = 0; j < NC; j += 1) out[b * NC + j] = grid[b * C + col[j]];
  return out;
}
function cellKind(pl, b, k, c) {          // 0 empty · 1 picture · 2 accent plate
  if (pl.wallSet && !pl.wallSet.includes(k)) return 0;
  const bb = pl.R ? mod(b, pl.R) : b;
  if (pl.pattern === 'reference') {
    const ch = REF_ROWS[mod(bb, REF_ROWS.length)][REF_GROUP[k % 4] * 4 + (c % 4)];
    return ch === '#' ? 1 : ch === 'o' ? 2 : 0;
  }
  if (pl.pattern === 'scattered') { const r = hash01(bb, k * 16 + c + 7); return r < 0.42 ? 1 : r < 0.56 ? 2 : 0; }
  if (pl.pattern === 'checker') return mod(bb + c + k, 2) === 0 ? 1 : 0;
  return 1;
}
function mediaIndex(pl, b, k, c) {
  if (!pl.M) return -1;
  const bb = pl.R ? mod(b, pl.R) : b;
  if (pl.once) { const m = pl.once.get(bb * pl.N * pl.cells + k * pl.cells + c); return m === undefined ? -1 : m; }
  return mod(bb * pl.K + k * pl.cells + c, pl.M);
}
const plateIndex = (pl, b, k, c) => pl.plates[mod(b, pl.plateRows) * pl.N * pl.cells + k * pl.cells + c];

// A rounded rect's outline as a Layer Mask path (unit box): four corners, or eight points with the corners' shares
// (the in-shader box of layerMask.js boxMaskShape)
function boxPoints(rx, ry) {
  const P = (x, y, hi, ho) => ({ x: r4(x), y: r4(y), hIn: { x: r4(hi[0]), y: r4(hi[1]) }, hOut: { x: r4(ho[0]), y: r4(ho[1]) }, manual: true });
  if (!(rx > 1e-4 && ry > 1e-4)) return [P(-0.5, -0.5, [0, 0], [0, 0]), P(0.5, -0.5, [0, 0], [0, 0]), P(0.5, 0.5, [0, 0], [0, 0]), P(-0.5, 0.5, [0, 0], [0, 0])];
  const K = 0.5522847498307936, kx = K * rx, ky = K * ry;
  return [
    P(-0.5 + rx, -0.5, [-kx, 0], [0, 0]), P(0.5 - rx, -0.5, [0, 0], [kx, 0]),
    P(0.5, -0.5 + ry, [0, -ky], [0, 0]), P(0.5, 0.5 - ry, [0, 0], [0, ky]),
    P(0.5 - rx, 0.5, [kx, 0], [0, 0]), P(-0.5 + rx, 0.5, [0, 0], [-kx, 0]),
    P(-0.5, 0.5 - ry, [0, ky], [0, 0]), P(-0.5, -0.5 + ry, [0, 0], [0, -ky]),
  ];
}
const maskEntry = (m) => ({ id: 'layerMask', eid: 'box-mask', enabled: true, params: { mskAmount: 100, mskQuality: 0 },
  masks: [{ mid: 'm1', name: 'Box', mode: 'add', enabled: true, inverted: false, path: { points: m.points, closed: true },
    x: r6(m.x), y: r6(m.y), w: r6(m.w), h: r6(m.h), rot: 0, feather: 0, expand: 0, opacity: 100, grow: 0 }] });

// A turn as the editor's Rotate X / Y / Z: r1 the layer's right, r2 its up (editor axes, y up, z toward the viewer);
// the Euler XYZ angles of [r1 r2 r1×r2], negated (keyframeParenting.js ownPrs). Sheared axes (a guard: since v2 the
// vanishing point is the camera's lens shift and no wall is sheared) take the nearest orthonormal pair, symmetric about
// them, their lengths as Scale X / Y.
function poseOf(e1, e2, w0, h0) {
  let kx = Math.hypot(...e1) / w0, ky = Math.hypot(...e2) / h0;
  let r1 = e1.map((x) => x / (kx * w0)), r2 = e2.map((x) => x / (ky * h0));
  const dot = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2];
  if (Math.abs(dot) > 1e-12) {
    const p = r1.map((x, i) => x + r2[i]), q = r1.map((x, i) => x - r2[i]);
    const lp = Math.hypot(...p), lq = Math.hypot(...q);
    const A = p.map((x) => x / lp), B = q.map((x) => x / lq);
    r1 = A.map((x, i) => (x + B[i]) / Math.SQRT2); r2 = A.map((x, i) => (x - B[i]) / Math.SQRT2);
  }
  if (Math.abs(kx - 1) < 1e-12) kx = 1;
  if (Math.abs(ky - 1) < 1e-12) ky = 1;
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const m02 = clamp(r3[0], -1, 1);
  const ey = Math.asin(m02);
  let ex, ez;
  if (Math.abs(m02) < 0.9999999) { ex = Math.atan2(-r3[1], r3[2]); ez = Math.atan2(-r2[0], r1[0]); } else { ex = Math.atan2(r2[2], r2[1]); ez = 0; }
  const z = (v) => (Math.abs(v) < 1e-9 ? 0 : v);
  return { ax: z(-ex / DEG), ay: z(-ey / DEG), az: z(-ez / DEG), kx, ky };
}

// A track through f(t) over [a, b]: straight pieces where f is straight, else Custom beziers with x handles at 1/3, 2/3,
// halved until within `tol` (Dive's). `knots`: times f bends at.
const TESTS = 12;
function fitPieces(f, a, b, knots, tol, out, slack = null) {
  const bez = (u, y1, y2) => 3 * u * (1 - u) * (1 - u) * y1 + 3 * u * u * (1 - u) * y2 + u * u * u;
  const keyFor = (x0, x1) => {
    const L = x1 - x0, fa = f(x0), fb = f(x1), dv = fb - fa;
    const within = (g) => {
      for (let k = 1; k < TESTS; k += 1) {
        const t = x0 + (k / TESTS) * L;
        if (!(Math.abs(g(k / TESTS) - f(t)) <= tol * (slack ? slack(t) : 1))) return false;
      }
      return true;
    };
    if (within((u) => fa + dv * u)) return { t: x0, v: fa, easing: 'Linear' };
    if (Math.abs(dv) > 1e-12 && L > 0) {
      const h = L * 1e-4;
      const da = (-3 * fa + 4 * f(x0 + h) - f(x0 + 2 * h)) / (2 * h), db = (3 * fb - 4 * f(x1 - h) + f(x1 - 2 * h)) / (2 * h);
      const y1 = r4((da * L) / 3 / dv), y2 = r4(1 - (db * L) / 3 / dv);
      if (y1 >= -3 && y1 <= 4 && y2 >= -3 && y2 <= 4 && within((u) => fa + dv * bez(u, y1, y2))) return { t: x0, v: fa, easing: 'Custom', bezier: [0.3333, y1, 0.6667, y2] };
    }
    return null;
  };
  const ks = [...new Set([a, b, ...knots.filter((k) => k > a + 1e-9 && k < b - 1e-9)])].sort((x, y) => x - y);
  const JUMP = 2e-5;
  for (let k = 0; k + 1 < ks.length; k += 1) {
    const cuts = [];
    const jumps = new Set();
    const split = (x0, x1, depth) => {
      if (keyFor(x0, x1)) { cuts.push(x0); return; }
      if (x1 - x0 < JUMP || depth >= 40) { jumps.add(cuts.length); cuts.push(x0); return; }
      split(x0, (x0 + x1) / 2, depth + 1);
      split((x0 + x1) / 2, x1, depth + 1);
    };
    split(ks[k], ks[k + 1], 0);
    cuts.push(ks[k + 1]);
    for (let i = 0; i + 1 < cuts.length;) {
      if (jumps.has(i)) { out.push({ t: cuts[i], v: f(cuts[i]), easing: 'Hold' }); i += 1; continue; }
      let j = i + 1;
      while (j + 1 < cuts.length && !jumps.has(j) && keyFor(cuts[i], cuts[j + 1])) j += 1;
      out.push(keyFor(cuts[i], cuts[j]) || { t: cuts[i], v: f(cuts[i]), easing: 'Linear' });
      i = j;
    }
  }
}

// Interval colouring: runs ({ a, b }) of one kind of layer → layers (lists of runs), as few as the runs at once
function packRuns(runs) {
  const sorted = runs.slice().sort((x, y) => (x.a - y.a) || (x.b - y.b));
  const layers = [];
  const free = [];                         // layers whose last run is over: { ly, end }
  const busy = [];
  for (const R of sorted) {
    for (let i = busy.length - 1; i >= 0; i -= 1) if (busy[i].end + GAP <= R.a) { free.push(busy[i]); busy.splice(i, 1); }
    let slot = null;
    if (free.length) {
      // the one that came free last
      let bi = 0;
      for (let i = 1; i < free.length; i += 1) if (free[i].end > free[bi].end) bi = i;
      slot = free.splice(bi, 1)[0];
    } else { slot = { ly: [], end: -Infinity }; layers.push(slot.ly); }
    slot.ly.push(R);
    slot.end = R.b;
    busy.push(slot);
  }
  return layers;
}

export default {
  id: 'media-tunnel',
  name: 'Media Tunnel',
  category: 'Carousels',
  // v2: the vanishing point is the sequence camera's lens shift (v1 moved each panel and stretched the slanted walls)
  v: 2,
  fields,
  build({ settings: p, media, frame }) {
    const { W, H } = frame;
    const warnings = [];
    const st = STYLES[p.style] || STYLES.tunnel;
    const M = media.length;

    // ---- MotionFast's plan ----
    const shapeName = SHAPES[p.shape] ? p.shape : st.shape;
    const N = SHAPES[shapeName];
    const cells = clamp(Math.round(p.cells === 'style' ? st.cells : num(p.cells, st.cells)), 1, 8);
    const wallSet = N === 4 ? (WALLS[p.walls] || WALLS[st.walls]) : null;
    const seg = st.seg * Math.max(0.1, num(p.panelDepth, 100) / 100);
    const D = Math.max(0.5, num(p.duration, 10));
    let v = (st.speed * Math.max(0, num(p.speed, 100))) / 100;
    let R = 0;
    if (p.seamless && v > 0) { R = Math.max(1, Math.round((v * D) / seg)); v = (R * seg) / D; }
    let K = N * cells;
    if (M > 1) while (gcd(K, M) !== 1) K += 1;
    const pl = { M, N, cells, wallSet, pattern: PATTERNS.includes(p.pattern) ? p.pattern : st.pattern, R, K };
    const grid = GRIDS.includes(p.grid) ? p.grid : st.grid;
    const dir = p.direction === 'backward' ? -1 : 1;
    const spin = num(p.spin, 0);
    pl.plateRows = R || 16;
    pl.plates = plateBlock(pl.plateRows, N, cells, wallSet);
    pl.once = null;
    if (M && p.fillEmpty === false) {
      pl.once = new Map();
      const Cn = N * cells, b0 = Math.floor(st.near / seg);
      const Lr = R || Math.max(1, v > 0 ? Math.ceil((v * D) / seg) : Math.floor((st.far - st.near) / seg));
      const slots = [];
      for (let r = 0; r < Lr; r += 1) {
        const b = b0 + dir * r, bb = R ? mod(b, R) : b;
        for (let k = 0; k < N; k += 1) for (let c = 0; c < cells; c += 1) if (cellKind(pl, b, k, c) === 1) slots.push(bb * Cn + k * cells + c);
      }
      const Sn = slots.length;
      for (let m = 0; m < Math.min(M, Sn); m += 1) pl.once.set(slots[M >= Sn ? m : Math.floor(((m + 0.5) * Sn) / M)], m);
    }

    // ---- MotionFast's frame (renderTunnel), its static parts ----
    const S = H / REF_H, cx = W / 2, cy = H / 2;
    const ax = st.ax * Math.max(0.05, num(p.tubeWidth, 100) / 100), ay = st.ay * Math.max(0.05, num(p.tubeHeight, 100) / 100);
    const sec = crossSection(N, ax, ay);
    const P = st.persp * Math.max(0.05, num(p.zoom, 100) / 100);    // MotionFast's focal, px of a 1080-tall frame
    const F = P * S;
    const ex = (clamp(num(p.eyeX, 0), -90, 90) / 100) * ax, ey = (clamp(num(p.eyeY, 0), -90, 90) / 100) * ay;
    const vx = cx + ((num(p.vanishX, 0) / 100) * W) / 2, vy = cy + ((num(p.vanishY, 0) / 100) * H) / 2;
    const roll = num(p.roll, 0);
    const thDeg = (t) => roll + spin * (t / D);
    const dk = Math.max(0.05, num(p.depth, 100) / 100);
    const near = st.near, far = Math.max(near + 1, st.far * dk), fade = Math.max(1, st.fade * dk), fog0 = Math.min(far - 1, st.fog0 * dk);
    const shadeMax = clamp((st.shade * Math.max(0, num(p.fog, 100))) / 100, 0, 1);
    const shadeAt = (d) => shadeMax * clamp((d - fog0) / (far - fog0), 0, 1);
    const fadeAt = (d) => clamp((far - d) / fade, 0, 1);
    const fogC = parseColor(p.fogColor, [0, 0, 0, 1]);
    const gapScale = Math.max(0, num(p.gap, 100)) / 100;
    const gZ = Math.min(st.gapZ * gapScale, 0.9) * seg;
    const len = seg - gZ;                                            // a panel's length along the tube
    const inset = Math.min(st.gapX * gapScale, 0.9) / cells / 2;
    const sOf = (t) => dir * v * t;                                   // the camera's travel
    const radius = Math.max(0, num(p.radius, 0));
    const plateCol = (pc) => parseColor(p[`color${pc + 1}`], parseColor(PLACEHOLDERS[pc]));
    const accentCol = parseColor(p.accent, [180, 86, 26, 1]);
    const lineC = parseColor(p.lineColor, [95, 97, 102, 1]);

    const proj = (x, y, d, th) => {
      const X = x - ex, Y = y - ey, k = F / d, c = Math.cos(th), s = Math.sin(th);
      return [vx + (c * X - s * Y) * k, vy + (s * X + c * Y) * k];
    };
    // where each wall enters the frame (MotionFast's dvis), for a roll
    const corners = [[-vx, -vy], [W - vx, -vy], [-vx, H - vy], [W - vx, H - vy]];
    const dvisOf = (w, th) => {
      const r = -((w.p0[0] - ex) * w.n[0] + (w.p0[1] - ey) * w.n[1]);
      if (r <= 1) return Infinity;
      const c = Math.cos(th), s = Math.sin(th);
      const nx = c * w.n[0] - s * w.n[1], ny = s * w.n[0] + c * w.n[1];
      let h = -Infinity;
      for (const [X, Y] of corners) h = Math.max(h, -(X * nx + Y * ny));
      return h <= 0 ? Infinity : (r * F) / (h + 2);
    };

    // ---- the panels MotionFast draws over the clip, and when ----
    const at = (w, al) => [w.p0[0] + al * (w.p1[0] - w.p0[0]), w.p0[1] + al * (w.p1[1] - w.p0[1])];
    const drawn = (pn, t) => {
      const s = sOf(t), th = thDeg(t) * DEG;
      const dA = pn.b * seg - s + gZ / 2, dB = (pn.b + 1) * seg - s - gZ / 2, dc = (dA + dB) / 2;
      const alpha = clamp((far - dc) / fade, 0, 1);
      if (alpha <= 0.002 || dB <= near || dA >= far) return false;
      const dv0 = Math.max(dA, near, dvisOf(pn.w, th)), dv1 = Math.min(dB, far);
      if (dv1 <= dv0 + 0.5) return false;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [al, d] of [[pn.a0, dv0], [pn.a1, dv0], [pn.a0, dv1], [pn.a1, dv1]]) {
        const q = at(pn.w, al), [X, Y] = proj(q[0], q[1], d, th);
        if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      }
      return !(x1 < 0 || x0 > W || y1 < 0 || y0 > H);
    };
    // the times a test holds (sampled at 120 Hz over [t0, t1], its edges found by bisection)
    const intervals = (test, t0, t1) => {
      const out = [];
      if (!(t1 > t0)) return out;
      const steps = Math.max(2, Math.ceil((t1 - t0) * 120));
      const edge = (a, b, inA) => { for (let i = 0; i < 48; i += 1) { const m = (a + b) / 2; if (test(m) === inA) a = m; else b = m; } return inA ? a : b; };
      let prevT = t0, prev = test(t0), start = prev ? t0 : null;
      for (let j = 1; j <= steps; j += 1) {
        const t = t0 + ((t1 - t0) * j) / steps, now = test(t);
        if (now !== prev) {
          const e = edge(prevT, t, prev);
          if (now) start = e; else { out.push([start, e]); start = null; }
        }
        prev = now; prevT = t;
      }
      if (start !== null) out.push([start, t1]);
      return out.filter(([a, b]) => b - a > 1e-6);
    };
    const sLo = Math.min(0, sOf(D)), sHi = Math.max(0, sOf(D));
    const bFrom = Math.floor((near + sLo) / seg) - 1, bTo = Math.ceil((far + sHi) / seg);
    const panels = [];
    for (let b = bFrom; b <= bTo; b += 1) {
      sec.walls.forEach((w, k) => {
        for (let c = 0; c < cells; c += 1) {
          const kind = cellKind(pl, b, k, c);
          if (!kind) continue;
          const a0 = c / cells + inset, a1 = (c + 1) / cells - inset;
          if (a1 - a0 < 0.004) continue;
          const m = kind === 1 ? mediaIndex(pl, b, k, c) : -1;
          const pn = { b, k, c, w, a0, a1, kind, m: m >= 0 && M ? m % M : -1, pc: plateIndex(pl, b, k, c) };
          // its life in depth (the panel's centre: b·seg + seg/2 − s), then the frame
          const dc0 = (b + 0.5) * seg;
          let t0 = 0, t1 = D;
          if (v > 0) {
            const tOf = (dc) => (dc0 - dc) / (dir * v);
            const lo = near - len / 2 - 1, hi = far + 1;
            const ta = tOf(hi), tb = tOf(lo);
            t0 = clamp(Math.min(ta, tb), 0, D); t1 = clamp(Math.max(ta, tb), 0, D);
            if (t1 - t0 < 1e-6) continue;
          }
          pn.runs = intervals((t) => drawn(pn, t), t0, t1);
          if (pn.runs.length) panels.push(pn);
        }
      });
    }

    // ---- placing: MotionFast's tube point (x, y, depth d) at time t → the Field's local px (y down, z toward the
    // viewer). The vanishing point V slides MotionFast's whole picture by V − C on screen whatever the depth (V + F·X/d):
    // the camera's lens shift (camShiftX / camShiftY, below), so every wall stays exactly where MotionFast draws it.
    const U = S;
    const shiftX = vx - cx, shiftY = vy - cy, shifted = Math.abs(shiftX) > 1e-9 || Math.abs(shiftY) > 1e-9;
    const local = (x, y, d) => [(x - ex) * U, (y - ey) * U, (P - d) * U];
    // editor axes (y up) of a Field-local vector
    const ed = (a, b) => [b[0] - a[0], -(b[1] - a[1]), b[2] - a[2]];
    // a rectangle on a wall: across [a0, a1] of wall w, depth [d0, d1]; `right` / `down` say which way its picture runs
    // ('far' / 'near' / 'u' / '-u') → its centre and pose at time t
    const quadPose = (w, a0, a1, d0, d1, right, down, t, wPx, hPx) => {
      const am = (a0 + a1) / 2, dm = (d0 + d1) / 2;
      const ptAt = (al, d) => { const q = at(w, al); return local(q[0], q[1], d, t); };
      const C = ptAt(am, dm);
      const along = (dirName, half) => {
        if (dirName === 'far') return ed(ptAt(am, dm - half), ptAt(am, dm + half));
        if (dirName === 'near') return ed(ptAt(am, dm + half), ptAt(am, dm - half));
        if (dirName === 'u') return ed(ptAt(a0, dm), ptAt(a1, dm));
        return ed(ptAt(a1, dm), ptAt(a0, dm));
      };
      const e1 = along(right, (d1 - d0) / 2);
      const eDown = along(down, (d1 - d0) / 2);
      const e2 = eDown.map((x) => -x);
      return { C, ...poseOf(e1, e2, wPx, hPx) };
    };

    // ---- the layers' runs ----
    // a photo panel: its picture runs along the depth on a side-like wall (its right edge far when zFar), across on a
    // floor-like one (its bottom edge near when yNear) — MotionFast's uvOf
    const photoAxes = (w) => (w.side ? { right: w.zFar ? 'far' : 'near', down: 'u', depthAxis: 'x', depthSign: w.zFar ? 1 : -1 }
      : { right: 'u', down: w.yNear ? 'near' : 'far', depthAxis: 'y', depthSign: w.yNear ? -1 : 1 });
    // a strip (plate, fog): its picture x runs to the far end, its up chosen so it faces into the tube
    // r1 = far (editor (0, 0, −1)), down = u (editor (u0, −u1, 0)): r1 × (−down) = (u1, u0, 0), against the inward normal
    // (editor (n0, −n1, 0))
    const stripDown = (w) => (w.u[1] * w.n[0] - w.u[0] * w.n[1] > 0 ? 'u' : '-u');
    const fogA = fogC[3] * shadeMax;
    const fogOn = fogA > 0.002;
    const dFog = fogOn ? Math.min(far - 1, fog0 + (0.002 / fogA) * (far - fog0) * fogC[3]) : far;
    // bands of a strip over [lo, hi]: each at most 38 windows (the mask's 2 % floor) and 8000 px long, overlapping by one
    const bandsOf = (lo, hi) => {
      const span = hi - lo, maxLb = Math.min(38 * len, 8000 / U);
      if (span <= maxLb || maxLb <= len * 1.5) return { lo, hi, J: 1, Lb: span, step: 0 };
      const J = Math.ceil((span - maxLb) / (maxLb - len)) + 1;
      const step = (span - maxLb) / (J - 1);
      return { lo, hi, J, Lb: maxLb, step };
    };
    const plateBands = bandsOf(near, far);
    const fogBands = bandsOf(dFog, far);
    const bandOf = (B, dA) => (B.J === 1 ? 0 : clamp(Math.floor((dA - B.lo) / B.step), 0, B.J - 1));
    const bandLo = (B, j) => B.lo + j * B.step;
    // a run of panel pn over [a, b] split where its window moves from one band to the next (dA crosses a band's start)
    const splitBands = (pn, a, b, B, kindKey) => {
      const out = [];
      const dAof = (t) => pn.b * seg - sOf(t) + gZ / 2;
      const cuts = [a, b];
      if (B.J > 1 && v > 0) for (let j = 1; j < B.J; j += 1) { const tc = (pn.b * seg + gZ / 2 - bandLo(B, j)) / (dir * v); if (tc > a + 1e-6 && tc < b - 1e-6) cuts.push(tc); }
      cuts.sort((x, y) => x - y);
      for (let i = 0; i + 1 < cuts.length; i += 1) {
        const ta = cuts[i], tb = cuts[i + 1], j = bandOf(B, dAof((ta + tb) / 2));
        out.push({ pn, a: ta, b: tb, band: j, cls: `${kindKey}|${j}`, handIn: i > 0, handOut: i + 2 < cuts.length });
      }
      return out;
    };

    // every run of every kind of layer, for a horizon (the farthest panels left out past it)
    const runsFor = (horizon) => {
      const photo = [], strip = [], fog = [];
      for (const pn of panels) {
        const dcOf = (t) => (pn.b + 0.5) * seg - sOf(t);
        for (const [ra, rb] of pn.runs) {
          let a = ra, b = rb;
          if (Number.isFinite(horizon)) {
            // the part of the run with dc < horizon
            if (v > 0) {
              const th = ((pn.b + 0.5) * seg - horizon) / (dir * v);
              if (dir > 0) a = Math.max(a, th); else b = Math.min(b, th);
            } else if (dcOf(0) >= horizon) continue;
            if (b - a < 1e-6) continue;
          }
          const wl = Math.round(pn.w.len * 1000);
          if (pn.kind === 1 && pn.m >= 0) {
            const side = pn.w.side ? 's' : 'f';
            photo.push({ pn, a, b, cls: `p${pn.m}|${side}|${wl}` });
            if (fogOn) {
              // while its window reaches into the fog's strip
              const dBof = (t) => (pn.b + 1) * seg - sOf(t) - gZ / 2;
              let fa = a, fb = b;
              if (v > 0) {
                const tc = ((pn.b + 1) * seg - gZ / 2 - dFog) / (dir * v);
                if (dir > 0) fb = Math.min(fb, tc); else fa = Math.max(fa, tc);
              } else if (dBof(0) <= dFog) fb = fa;
              if (fb - fa > 1e-6) fog.push(...splitBands(pn, fa, fb, fogBands, `f|${wl}`));
            }
          } else {
            const col = pn.kind === 2 ? 'a' : `c${pn.pc}`;
            strip.push(...splitBands(pn, a, b, plateBands, `${col}|${wl}`));
          }
        }
      }
      return { photo, strip, fog };
    };
    const layersFor = (rs) => {
      const byCls = (list) => {
        const m = new Map();
        for (const r of list) { if (!m.has(r.cls)) m.set(r.cls, []); m.get(r.cls).push(r); }
        return [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
      };
      const pack = (list) => byCls(list).flatMap(([cls, rr]) => packRuns(rr).map((ly) => ({ cls, runs: ly })));
      return { photo: pack(rs.photo), strip: pack(rs.strip), fog: pack(rs.fog) };
    };

    // ---- the grid lines (camera-locked thin rectangles) ----
    const lw = Math.max(0.1, num(p.lineWidth, 2)) * S;
    const lineRings = grid !== 'none' && grid !== 'edges';
    const alongPts = [];
    if (grid !== 'none') {
      for (const q of sec.verts) alongPts.push(q);
      if (grid === 'cells' && cells > 1) {
        sec.walls.forEach((w, k) => {
          if (wallSet && !wallSet.includes(k)) return;
          for (let c = 1; c < cells; c += 1) alongPts.push(at(w, c / cells));
        });
      }
    }
    // a ring at the start of ring b: its depth rd = b·seg − s; MotionFast strokes it with its first stretch's colour
    const ringStyle = (rd) => {
      const d0 = Math.max(near, rd), d1 = Math.min(far, rd + seg);
      const sub = (d0 + d1) / 2 > fog0 ? 3 : 1;
      const dc = d0 + (d1 - d0) / (2 * sub);
      const col = mixColor(lineC, fogC, shadeAt(dc));
      return { col, alpha: clamp(col[3], 0, 1) * fadeAt(dc), dc };
    };
    const ringOn = (rd, horizon) => {
      if (rd < near || rd >= far || rd >= horizon) return false;
      const d1 = Math.min(far, rd + seg);
      if (d1 <= rd) return false;
      return ringStyle(rd).alpha > 0.002;
    };
    const ringRunsFor = (horizon) => {
      if (!lineRings) return [];
      const out = [];
      for (let b = bFrom; b <= bTo + 1; b += 1) {
        const rdOf = (t) => b * seg - sOf(t);
        const rr = v > 0 ? intervals((t) => ringOn(rdOf(t), horizon), 0, D) : (ringOn(rdOf(0), horizon) ? [[0, D]] : []);
        for (const [a, bb] of rr) out.push({ b, a, b2: bb });
      }
      return out;
    };
    const ringLayerCount = (rr) => packRuns(rr.map((r) => ({ ...r, b: r.b2, ring: r.b }))).length * N;

    // ---- the budget: the Field, the camera, the lines; the rest for the panels (the farthest left out past it) ----
    const countAll = (horizon) => {
      const L = layersFor(runsFor(horizon));
      return { L, rings: ringRunsFor(horizon), count: L.photo.length + L.strip.length + L.fog.length };
    };
    let horizon = Infinity;
    let plan = countAll(Infinity);
    let ringCount = ringLayerCount(plan.rings);
    const fixed = 2 + alongPts.length;
    if (fixed + ringCount + plan.count > MAX_LAYERS) {
      let lo = near, hi = far;
      for (let i = 0; i < 22; i += 1) {
        const mid = (lo + hi) / 2;
        const c = countAll(mid);
        if (fixed + ringLayerCount(c.rings) + c.count <= MAX_LAYERS) lo = mid; else hi = mid;
      }
      horizon = lo;
      plan = countAll(horizon);
      ringCount = ringLayerCount(plan.rings);
      warnings.push(`The tunnel shows more panels at once than a template holds (${MAX_LAYERS} layers): the panels farther than ${Math.round((100 * (horizon - near)) / (far - near))} % of the view distance are left out.`);
    }

    // ---- keys ----
    const L = (H * 0.5) / Math.tan((LENS_FOV * DEG) / 2);
    const fieldScale = L / (P * U);
    const one = (x) => [{ position: 0, value: n(x), easing: 'Linear' }];
    // tolerances (where a track is not straight: a spin, a ring nearing): a hundredth of a frame
    // px at the near cut for the Field's tracks (a Field px is P / d frame px), a hundredth of a px for the lines
    const nearPx = (0.01 * near) / P;
    const TOL = { x: (nearPx * 100) / W, y: (nearPx * 100) / H, z: nearPx, ax: 0.002, ay: 0.002, az: 0.002, kx: 2e-6, ky: 2e-6, o: 0.001,
      mx: 0.001, mw: 0.001, my: 0.001, mh: 0.001, sx: 1e-6, rot: 0.0005, lx: 1e-3, ly: 1e-3 };
    const LIM = { x: 190, y: 190, z: 2900 };
    // a layer's tracks from its runs: within a run MotionFast's values (fitted), between runs nothing shows (opacity 0)
    // and the rest holds; a hand-over between bands (another layer takes the same panel) changes over at its moment.
    // `slackOf(t)` (optional) loosens the place where the layer is off the frame
    const tracksOf = (runs, names, fsT, feT, fOf, tolOf = TOL, slackOf = null) => {
      const span = Math.max(0.1, feT - fsT);
      const pos = (t) => r6(clamp(((t - fsT) / span) * 100, 0, 100));
      const out = {}, big = {};
      for (const name of names) {
        const keys = [];
        runs.forEach((Rn, i) => {
          const f = fOf(Rn);
          const g = (t) => f(t)[name];
          const a = Rn.a, b = Rn.handOut ? Math.max(a, Rn.b - 2 * EPS) : Rn.b;
          if (i === 0 && a > fsT + 1e-9) keys.push({ t: fsT, v: name === 'o' ? 0 : g(a), easing: 'Hold' });
          const pcs = [];
          const sl = slackOf && name !== 'o' ? (t) => slackOf(Rn, t) : null;
          if (b > a + 1e-9) fitPieces(g, a, b, Rn.knots || [], tolOf[name], pcs, sl);
          for (const k of pcs) keys.push(k);
          keys.push({ t: b, v: g(b), easing: 'Hold' });
          if (name === 'o') keys.push({ t: b + EPS, v: 0, easing: 'Hold' });
        });
        const lim = LIM[name] || Infinity;
        const reach = keys.reduce((m, k) => Math.max(m, Math.abs(k.v)), 0);
        const kMul = Number.isFinite(lim) && reach > lim ? Math.ceil(reach / lim) : 1;
        if (kMul > 1) big[name] = kMul;
        const list = keys.map(({ t, v: val, easing, bezier }) => ({ position: pos(t), value: n(val / kMul), easing, ...(bezier ? { bezier } : {}) }))
          .filter((k, i, arr) => i === 0 || k.position > arr[i - 1].position);
        out[name] = list.every((k) => k.value === list[0].value) ? [{ position: 0, value: list[0].value, easing: 'Linear' }] : list;
      }
      return { tracks: out, big };
    };
    const TRACK = { x: 'xPercent', y: 'yPercent', z: 'translateZ', o: 'opacity', ax: 'rotateX', ay: 'rotateY', az: 'rotate', kx: 'scaleX', ky: 'scaleY',
      mx: 'msk:m1:x', mw: 'msk:m1:w', my: 'msk:m1:y', mh: 'msk:m1:h', sx: 'scaleX', rot: 'rotate' };
    const keysOf = ({ tracks, big }) => {
      const propertyKeyframes = {}, fx = {};
      for (const [k, list] of Object.entries(tracks)) {
        propertyKeyframes[TRACK[k]] = list;
        if (big[k]) fx[TRACK[k]] = { type: 'custom', params: { code: `value*${big[k]}` } };
      }
      return { propertyKeyframes, ...(Object.keys(fx).length ? { propertyKeyframeFx: fx } : {}) };
    };
    const spanOf = (runs) => {
      let fsT = Math.max(0, Math.floor(runs[0].a * 1e4) / 1e4);
      let feT = Math.min(D, Math.ceil((runs[runs.length - 1].b + 2 * EPS) * 1e4) / 1e4);
      if (feT - fsT < 0.1) { if (fsT + 0.1 <= D) feT = fsT + 0.1; else fsT = Math.max(0, feT - 0.1); }
      return [r4(fsT), r4(feT)];
    };
    const parent = { keyframeParenting: { parentItemId: 'field', type: 'additive' } };
    const posed = false;                       // (no shear: the vanishing point is the camera's lens shift)
    // depth knots of a panel: where its fade, its cuts and the fog's start bend its values
    const knotsOf = (pn, a, b) => {
      if (!(v > 0)) return [];
      const tOfDc = (dc) => ((pn.b + 0.5) * seg - dc) / (dir * v);
      const ks = [far - fade, far, near - len / 2, near + len / 2, far - len / 2, far + len / 2].map(tOfDc);
      return ks.filter((t) => t > a && t < b);
    };

    const layers = [{ key: 'field', type: 'null', name: 'Field', freeStart: 0, trimEnd: r4(D), propertyKeyframes: {
      scale: one(r6(fieldScale)),
      rotate: spin ? [{ position: 0, value: n(r6(thDeg(0))), easing: 'Linear' }, { position: 100, value: n(r6(thDeg(D))), easing: 'Linear' }] : one(r6(roll)),
    } }];

    // photo panels: the slot's picture as a cover box of the panel; the window keyed along the depth (MotionFast's cuts)
    plan.L.photo.forEach((ly, li) => {
      const pn0 = ly.runs[0].pn, w0 = pn0.w;
      const acr = (pn0.a1 - pn0.a0) * w0.len;
      const picW = (w0.side ? len : acr) * U, picH = (w0.side ? acr : len) * U;
      const m = pn0.m, mm = media[m];
      // the host's cover fit (scriptAssembler fitBox): the window's share of the picture
      const known = Number(mm?.w) > 0 && Number(mm?.h) > 0;
      const nw = known ? Number(mm.w) : picW, nh = known ? Number(mm.h) : picH;
      const fit = Math.min(1, W / nw, H / nh), pw = nw * fit, ph = nh * fit;
      const zoom = Math.max(picW / pw, picH / ph);
      const kw = (100 * picW) / (pw * zoom), kh = (100 * picH) / (ph * zoom);
      const rr = Math.min(radius, (w0.side ? len : acr) / 2, (w0.side ? acr : len) / 2) * U;
      const fOf = (Rn) => {
        const pn = Rn.pn;
        const acrA = pn.a0, acrB = pn.a1, axes = photoAxes(pn.w);
        return (t) => {
          const s = sOf(t), dA = pn.b * seg - s + gZ / 2, dB = dA + len, dc = dA + len / 2;
          const q = quadPose(pn.w, acrA, acrB, dA, dB, axes.right, axes.down, t, picW, picH);
          const o = fadeAt(dc);
          // the drawn window [max(dA, near), min(dB, far)] as shares of the panel from its near end → the picture's axis
          const f0 = clamp((Math.max(dA, near) - dA) / len, 0, 1), f1 = clamp((Math.min(dB, far) - dA) / len, 0, 1);
          const c0 = (f0 + f1) / 2 - 0.5, wd = Math.max(0, f1 - f0);
          const out = { x: (q.C[0] * 100) / W, y: (q.C[1] * 100) / H, z: q.C[2], o, ax: q.ax, ay: q.ay, az: q.az, kx: q.kx, ky: q.ky };
          if (axes.depthAxis === 'x') { out.mx = c0 * axes.depthSign * kw; out.mw = Math.max(2, wd * kw); out.my = 0; out.mh = kh; } else { out.my = c0 * axes.depthSign * kh; out.mh = Math.max(2, wd * kh); out.mx = 0; out.mw = kw; }
          return out;
        };
      };
      const runs = ly.runs.map((r) => ({ ...r, knots: knotsOf(r.pn, r.a, r.b) }));
      const [fsT, feT] = spanOf(runs);
      const names = ['x', 'y', 'z', 'o', 'ax', 'ay', 'az', ...(posed ? ['kx', 'ky'] : []), 'mx', 'mw', 'my', 'mh'];
      const tr = tracksOf(runs, names, fsT, feT, fOf);
      const k = keysOf(tr);
      const points = boxPoints(rr / picW, rr / picH);
      layers.push({ key: `panel[${li}]`, name: `Panel ${li + 1}`, type: mm?.type === 'video' ? 'video' : 'image', media: m,
        box: { w: r6(picW), h: r6(picH), fit: 'cover', ...(rr > 0 ? { radius: r6(rr) } : {}) },
        layerEffects: [maskEntry({ points, x: 0, y: 0, w: kw, h: kh })],
        freeStart: fsT, trimEnd: r4(feT - fsT), ...parent, ...k });
    });

    // strips: a plate painted plate-and-fog along its band, or the fog alone over a photo; the panel's window slides
    const svgStrip = (wPx, hPx, lo, hi, colAt, kinks) => {
      const ds = [...new Set([lo, hi, ...kinks.filter((d) => d > lo && d < hi)])].sort((x, y) => x - y);
      const stops = ds.map((d) => {
        const c = colAt(d);
        return `<stop offset="${n(r6((d - lo) / (hi - lo)))}" stop-color="${hexOf(c)}" stop-opacity="${n(r4(clamp(c[3], 0, 1)))}"/>`;
      }).join('');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wPx}" height="${hPx}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    };
    const plateMix = (base) => (d) => {
      // MotionFast: the plate, then the fog over it at shade(d)·its alpha
      const af = fogC[3] * shadeAt(d), pa = clamp(base[3], 0, 1);
      const beta = af + (1 - af) * pa;
      if (beta <= 1e-9) return [base[0], base[1], base[2], 0];
      return [0, 1, 2].map((i) => (af * fogC[i] + (1 - af) * pa * base[i]) / beta).concat([beta]);
    };
    const fogOnly = (d) => [fogC[0], fogC[1], fogC[2], fogC[3] * shadeAt(d)];
    const stripLayer = (ly, li, kindName, B) => {
      const pn0 = ly.runs[0].pn, w0 = pn0.w;
      const acr = (pn0.a1 - pn0.a0) * w0.len;
      const j = ly.runs[0].band;
      // whole px (the picture's own size): the strip starts exactly at its band's start, reaches a hair past its end
      // (< 1 px of a 1080 frame at the far cut), and its height is cut to the panel by the mask
      const bw = Math.max(1, Math.ceil(B.Lb * U - 1e-6)), bh = Math.max(1, Math.ceil(acr * U - 1e-6));
      const lo = bandLo(B, j), hi = lo + bw / U;
      // an SVG picture is drawn at its own size, never shrunk into the frame (the host's box fit assumes a frame-fitted
      // plate): the picture stays within the frame, a constant Scale carries the rest (kk ≥ 1)
      const sw = Math.max(1, Math.floor(bw / Math.max(1, bw / W, bh / H) + 1e-9)), kk = bw / sw;
      const sh = Math.max(1, Math.ceil(bh / kk - 1e-9));
      const col = kindName === 'fog' ? fogOnly : plateMix(pn0.kind === 2 ? accentCol : plateCol(pn0.pc));
      const src = svgStrip(sw, sh, lo, hi, col, [fog0]);
      const mw = (100 * len * U) / bw, mh = (100 * acr * U) / (sh * kk);
      const rr = Math.min(radius, len / 2, acr / 2);
      const fOf = (Rn) => {
        const pn = Rn.pn, down = stripDown(pn.w);
        return (t) => {
          const s = sOf(t), dA = pn.b * seg - s + gZ / 2, dc = dA + len / 2;
          const q = quadPose(pn.w, pn.a0, pn.a1, lo, hi, 'far', down, t, bw, acr * U);
          return { x: (q.C[0] * 100) / W, y: (q.C[1] * 100) / H, z: q.C[2], o: fadeAt(dc), ax: q.ax, ay: q.ay, az: q.az, kx: q.kx, ky: q.ky,
            mx: (100 * (dc - (lo + hi) / 2) * U) / bw };
        };
      };
      const runs = ly.runs.map((r) => ({ ...r, knots: knotsOf(r.pn, r.a, r.b) }));
      const [fsT, feT] = spanOf(runs);
      const names = ['x', 'y', 'z', 'o', 'ax', 'ay', 'az', ...(posed ? ['kx', 'ky'] : []), 'mx'];
      const tr = tracksOf(runs, names, fsT, feT, fOf);
      const k = keysOf(tr);
      if (kk > 1 + 1e-9) k.propertyKeyframes.scale = one(r6(kk));
      const tag = kindName === 'fog' ? 'fog' : 'plate';
      layers.push({ key: `${tag}[${li}]`, name: `${kindName === 'fog' ? 'Fog' : 'Plate'} ${li + 1}`, type: 'image', src,
        box: { w: sw, h: sh, fit: 'cover' },
        layerEffects: [maskEntry({ points: boxPoints(rr / len, rr / acr), x: 0, y: 0, w: mw, h: mh })],
        freeStart: fsT, trimEnd: r4(feT - fsT), ...parent, ...k });
    };
    plan.L.strip.forEach((ly, li) => stripLayer(ly, li, 'plate', plateBands));
    plan.L.fog.forEach((ly, li) => stripLayer(ly, li, 'fog', fogBands));

    // ---- the grid lines: camera-locked, over everything ----
    if (grid !== 'none') {
      const rMax = Math.max(...corners.map(([X, Y]) => Math.hypot(X, Y))) + lw + 2;
      const cssStop = (c, at) => `${rgbaStr(c)} ${n(r4(at * 100))}%`;
      // along the tube: from the far cut to the near cut (or the frame's reach), the fog and the fade in its gradient
      alongPts.forEach((q, i) => {
        const X = q[0] - ex, Y = q[1] - ey, rp = Math.hypot(X, Y);
        if (rp < 1e-6) return;
        const rho0 = (rp * F) / far, rho1 = Math.min((rp * F) / near, rMax);
        if (!(rho1 > rho0 + 0.5)) return;
        const colAt = (rho) => {
          const d = (rp * F) / rho;
          const c = mixColor(lineC, fogC, shadeAt(d));
          return [c[0], c[1], c[2], clamp(c[3], 0, 1) * fadeAt(d)];
        };
        // stops where straight interpolation in px stays within half a level (and the bends: fog0, far − fade)
        const bends = [(rp * F) / fog0, (rp * F) / (far - fade)].filter((r) => r > rho0 && r < rho1);
        const stops = [rho0];
        const marks = [...bends, rho1].sort((a, b) => a - b);
        let from = rho0;
        for (const to of marks) {
          let a = from;
          while (a < to - 1e-9) {
            let b = to;
            const ok = (x0, x1) => {
              const c0 = colAt(x0), c1 = colAt(x1);
              for (let k = 1; k < 8; k += 1) {
                const x = x0 + ((x1 - x0) * k) / 8, c = colAt(x), u = k / 8;
                for (let ch = 0; ch < 3; ch += 1) if (Math.abs(c0[ch] + (c1[ch] - c0[ch]) * u - c[ch]) > 0.5) return false;
                if (Math.abs(c0[3] + (c1[3] - c0[3]) * u - c[3]) > 0.002) return false;
              }
              return true;
            };
            while (!ok(a, b) && b - a > 0.5) b = a + (b - a) / 2;
            stops.push(b);
            a = b;
          }
          from = to;
        }
        const lenPx = rho1 - rho0;
        const grad = `linear-gradient(90deg, ${stops.map((r) => cssStop(colAt(r), (r - rho0) / lenPx)).join(', ')})`;
        const ang0 = Math.atan2(Y, X);
        const pose = (t) => {
          const th = thDeg(t) * DEG, a = ang0 + th, mid = (rho0 + rho1) / 2;
          return { x: ((vx + Math.cos(a) * mid - cx) * 100) / W, y: ((vy + Math.sin(a) * mid - cy) * 100) / H, rot: a / DEG };
        };
        const keys = {};
        for (const name of ['x', 'y', 'rot']) {
          if (!spin) { keys[TRACK[name]] = one(r6(pose(0)[name])); continue; }
          const pcs = [];
          fitPieces((t) => pose(t)[name], 0, D, [], name === 'rot' ? 1e-2 / (lenPx / 2) / DEG : (1e-2 / (name === 'x' ? W : H)) * 100, pcs);
          pcs.push({ t: D, v: pose(D)[name], easing: 'Linear' });
          keys[TRACK[name]] = pcs.map(({ t, v: val, easing, bezier }) => ({ position: r6((t / D) * 100), value: n(r6(val)), easing, ...(bezier ? { bezier } : {}) }))
            .filter((k, j, arr) => j === 0 || k.position > arr[j - 1].position);
        }
        keys.shapeFill = [{ position: 0, value: grad, easing: 'Linear' }];
        layers.push({ key: `line[${i}]`, type: 'shape', name: `Line ${i + 1}`, cameraLocked: true, freeStart: 0, trimEnd: r4(D),
          shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r6(lenPx), shapeHeightPx: r6(lw), shapeFillColor: rgbaStr(colAt(rho1)),
          propertyKeyframes: keys });
      });

      // rings: an edge a layer (a ring slot shows one ring after another), its colour MotionFast's first stretch's
      if (lineRings && plan.rings.length) {
        const slots = packRuns(plan.rings.map((r) => ({ ring: r.b, a: r.a, b: r.b2 })));
        const NV = sec.verts.length;
        slots.forEach((slotRuns, si) => {
          for (let e = 0; e < NV; e += 1) {
            const A = sec.verts[e], B = sec.verts[(e + 1) % NV];
            const Ap = [A[0] - ex, A[1] - ey], Bp = [B[0] - ex, B[1] - ey];
            const edgeLen = Math.hypot(Bp[0] - Ap[0], Bp[1] - Ap[1]);
            // the corner's miter: the edge reaches past each vertex by lw/2·tan(turn/2)
            const turn = (2 * Math.PI) / NV, ext = (lw / 2) * Math.tan(turn / 2);
            const baseD = Math.sqrt(near * far), baseLen = (edgeLen * F) / baseD + 2 * ext;
            const mid = [(Ap[0] + Bp[0]) / 2, (Ap[1] + Bp[1]) / 2], angE = Math.atan2(Bp[1] - Ap[1], Bp[0] - Ap[0]);
            const fOf = (Rn) => (t) => {
              const rd = Rn.ring * seg - sOf(t), th = thDeg(t) * DEG, c = Math.cos(th), s = Math.sin(th), k = F / rd;
              const X = vx + (c * mid[0] - s * mid[1]) * k, Y = vy + (s * mid[0] + c * mid[1]) * k;
              const st2 = ringStyle(rd);
              return { x: ((X - cx) * 100) / W, y: ((Y - cy) * 100) / H, rot: (angE + th) / DEG, sx: ((edgeLen * k) + 2 * ext) / baseLen, o: st2.alpha,
                cr: st2.col[0], cg: st2.col[1], cb: st2.col[2] };
            };
            const runs = slotRuns.map((r) => {
              const kn = [];
              if (v > 0) {
                const tOfRd = (rd) => (r.ring * seg - rd) / (dir * v);
                // where the ring's first stretch bends its colour and fade: its end reaching the far cut, its sub-stretches
                // switching (centre at fog0), its centre crossing fog0 and the fade's start (for one or three sub-stretches)
                for (const rd of [far - seg, fog0 - seg / 2, 2 * fog0 - far, fog0 - seg / 6, (6 * fog0 - far) / 5, far - fade - seg / 6,
                  (6 * (far - fade) - far) / 5, far - fade - seg / 2, far - 2 * fade, near]) {
                  const t = tOfRd(rd);
                  if (t > r.a + 1e-7 && t < r.b - 1e-7) kn.push(t);
                }
              }
              return { ...r, knots: kn };
            });
            // a hundredth of a px at the edge's ends while it is on the frame; off it, half the way to it (the moments it
            // crosses the frame's edge are knots, so no piece straddles them)
            const ringTol = { x: 1e-2 / W * 100, y: 1e-2 / H * 100, sx: 1e-2 / (baseLen / 2), rot: 1e-2 / (baseLen / 2) / DEG, o: 0.001 };
            const offOf = (Rn, t) => {
              const rd = Rn.ring * seg - sOf(t), th = thDeg(t) * DEG, c = Math.cos(th), s = Math.sin(th), k = F / rd;
              const pa = [vx + (c * Ap[0] - s * Ap[1]) * k, vy + (s * Ap[0] + c * Ap[1]) * k], pb = [vx + (c * Bp[0] - s * Bp[1]) * k, vy + (s * Bp[0] + c * Bp[1]) * k];
              const xa = Math.min(pa[0], pb[0]), xb = Math.max(pa[0], pb[0]), ya = Math.min(pa[1], pb[1]), yb = Math.max(pa[1], pb[1]);
              return Math.max(0, -xb, xa - W, -yb, ya - H) - lw;
            };
            for (const Rn of runs) for (const [ia, ib] of intervals((t) => offOf(Rn, t) <= 0, Rn.a, Rn.b)) Rn.knots.push(ia, ib);
            const [fsT, feT] = spanOf(runs);
            const tr = tracksOf(runs, ['x', 'y', 'rot', 'sx', 'o'], fsT, feT, fOf, ringTol, (Rn, t) => Math.max(1, offOf(Rn, t) / 2 / 1e-2));
            const k = keysOf(tr);
            // the colour (shapeFill): straight between those bends (a step where the sub-stretches switch)
            const span = Math.max(0.1, feT - fsT);
            const posOf = (t) => r6(clamp(((t - fsT) / span) * 100, 0, 100));
            const hexAt = (f, t) => { const c = f(t); return hexOf([c.cr, c.cg, c.cb]); };
            const cols = [];
            runs.forEach((Rn) => {
              const f = fOf(Rn);
              const ts = [...new Set([Rn.a, ...Rn.knots, Rn.b])].sort((x, y) => x - y);
              for (let q = 0; q + 1 < ts.length; q += 1) {
                const t0 = ts[q], t1 = ts[q + 1];
                cols.push({ position: posOf(t0), value: hexAt(f, Math.min(t1, t0 + 1e-7)), easing: 'Linear' });
                if (t1 - t0 > 4e-5) cols.push({ position: posOf(t1 - 2e-5), value: hexAt(f, t1 - 2e-5), easing: 'Linear' });
              }
              cols.push({ position: posOf(Rn.b), value: hexAt(f, Rn.b), easing: 'Hold' });
            });
            const colKeys = cols.filter((c, ci, arr) => ci === 0 || c.position > arr[ci - 1].position);
            k.propertyKeyframes.shapeFill = colKeys.every((c) => c.value === colKeys[0].value) ? [{ position: 0, value: colKeys[0].value, easing: 'Linear' }] : colKeys;
            layers.push({ key: `ring[${si}][${e}]`, type: 'shape', name: `Ring ${si + 1}.${e + 1}`, cameraLocked: true, freeStart: fsT, trimEnd: r4(feT - fsT),
              shapeType: 'rectangle', shapeSizeUnit: 'px', shapeWidthPx: r6(baseLen), shapeHeightPx: r6(lw), shapeFillColor: hexOf(lineC), ...k });
          }
        });
      }
    }

    // the camera: MotionFast's eye; its vanishing point is the lens shift (the frame slides the other way: % of the frame)
    const lens = shifted ? { camShiftX: one(r6((-100 * shiftX) / W)), camShiftY: one(r6((-100 * shiftY) / H)) } : {};
    layers.push({ key: 'camera', type: 'camera', name: 'Camera', freeStart: 0, trimEnd: r4(D), propertyKeyframes: { camZoom: one(r6((P * S) / L)), ...lens } });
    return { duration: D, layers, warnings };
  },
};
