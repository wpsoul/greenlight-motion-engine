/*
 * Background blur on an AR layer · the CPU half: from a frame's depth and person mask to the maps the renderer blurs by
 * (depthBlurGL.js draws them, depthBlurLayer.js holds the entry). Plain JS, no DOM: node tests load it
 * (captureBlurMaps.test.mjs, tests/capture-blur/).
 *
 * The blur. A thing at distance d with the focus at F blurs by a disc of radius reach · |1 − F / d| (a share of the picture's
 * width; + behind the focus, − in front), reach = DB_LOOK / N for the amount N (read like an f-number), at most DB_MAX_COC. It is
 * the Camera layer's own depth of field (projectCamera.js getCameraCoCRadius: camAperture · |F − d| / d at camBlurLevel 100) with
 * camAperture = W · reach and camFStop 0: one focus and one amount blur the footage and every layer laid into it alike
 * (cameraAperture). Not a lens's physics: the phone's wide lens at a real f/2.8 blurs a wall behind a person by about a pixel; this
 * reads like a portrait lens's (f/2.8: a far background by 1.8 % of the width).
 *
 * The maps (blurFields), on the depth's own grid first (the sensor's way up), then on the upright picture's:
 *   1. who is who: a depth pixel is the person's where the person mask (people.bin: ARKit's, or Deep Analysis's SAM 2 matte) is
 *      on; one row of pixels on either side of the mask's edge is dropped (the LiDAR's edge is ~2 of its pixels soft: there it
 *      mixes the person with the wall behind)
 *   2. two fields in inverse depth (1/m), the background's and the person's, each weighted by the depth's confidence and its holes
 *      filled by pull-push (each from its own side only: the wall behind the person is the wall round them, never the person)
 *   3. the upright picture's grid through the lens (depthLut: the take's straightened picture → the sensor's depth pixels, as
 *      relightGL.js toDepth), bilinear; with the person mask beside them
 * The renderer then snaps the background field to the picture's own edges, and keeps the person sharp by their matte at full
 * size: a pixel's depth is the person's where the matte says person, else the background's, so the edge of the blur is the matte's
 * edge (hair and shoulders do not halo).
 */
export const DB_LOOK = 0.05;          // the blur at f/1 of a thing infinitely far behind the focus, a share of the picture's width
export const DB_MAX_COC = 0.04;       // the largest blur radius, a share of the picture's width
export const DB_MIN_FSTOP = 0.7;      // an amount under this (and over 0) is this
export const DB_FIELDS_LONG = 256;    // the maps' long side on the upright picture (the LiDAR's own: 256 × 144)
export const DB_PERSON_ON = 128;      // people.bin: a person from this value (0–255)
const CONF_WEIGHT = [0.2, 0.6, 1];    // depth.bin's confidence 0 / 1 / 2 → its weight in the fields

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The blur of a thing infinitely far behind the focus, a share of the picture's width, for the amount `fStop` (0: none). */
export function blurReach(fStop) {
  const N = Number(fStop);
  return N > 0 ? DB_LOOK / Math.max(DB_MIN_FSTOP, N) : 0;
}

/** The blur radius at inverse depth `inv` (1/m) with the focus at `F` m: a share of the picture's width, + behind the focus,
 *  − in front, at most `cap`. The renderer's cocOf() is the same expression. */
export function cocShare(inv, F, fStop, cap = DB_MAX_COC) {
  const k = blurReach(fStop);
  if (!(k > 0) || !(F > 0)) return 0;
  const s = 1 - F * Math.max(0, Number(inv) || 0);
  const c = Math.min(cap, k * Math.abs(s));
  return s < 0 ? -c : c;
}

/** The Camera layer's camAperture (px, with camFStop 0 and camBlurLevel 100) that blurs a layer at distance d exactly as the
 *  footage at d, in a composition W px wide. */
export const cameraAperture = (fStop, W) => Math.round(W * blurReach(fStop) * 1000) / 1000;

/** The maps' size on an upright picture w × h: DB_FIELDS_LONG on the long side. */
export function fieldsSize(w, h, long = DB_FIELDS_LONG) {
  const k = long / Math.max(w, h);
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
}

/**
 * For every pixel of an outW × outH grid over the take's straightened upright picture, where it falls on the depth map
 * (Float32Array, 2 a pixel: x, y in depth pixels, the pixel's middle at +0.5). `pin` { f, cx, cy, width, height }: the
 * straightened picture's pinhole (import.json's, or the phone's); `lens` { f, cx, cy, k1 }: the sensor's lens on the upright picture
 * at full size; `sensor` [W, H] the stored picture; `rotation` meta.video.rotation; `depthSize` [w, h]. relightGL.js toDepth.
 */
export function depthLut({ pin, lens, sensor, rotation = 0, depthSize, outW, outH }) {
  const [SW, SH] = sensor; const [DW, DH] = depthSize;
  const out = new Float32Array(outW * outH * 2);
  const k1 = Number(lens.k1) || 0;
  for (let j = 0; j < outH; j += 1) {
    for (let i = 0; i < outW; i += 1) {
      const nx = (((i + 0.5) / outW) * pin.width - pin.cx) / pin.f;
      const ny = (((j + 0.5) / outH) * pin.height - pin.cy) / pin.f;
      const g = 1 + k1 * (nx * nx + ny * ny);
      const ux = lens.f * nx * g + lens.cx; const uy = lens.f * ny * g + lens.cy;
      let sx; let sy;
      if (rotation === 90) { sx = uy; sy = SH - ux; } else if (rotation === 180) { sx = SW - ux; sy = SH - uy; } else if (rotation === 270) { sx = SW - uy; sy = ux; } else { sx = ux; sy = uy; }
      out[(j * outW + i) * 2] = (sx * DW) / SW;
      out[(j * outW + i) * 2 + 1] = (sy * DH) / SH;
    }
  }
  return out;
}

/** people.bin's mask on the depth's grid (nearest): Uint8Array w × h (0–255), or null. */
export function maskOnDepth(people, w, h) {
  if (!people?.a) return null;
  if (people.w === w && people.h === h) return people.a;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const my = Math.min(people.h - 1, Math.floor(((y + 0.5) * people.h) / h));
    for (let x = 0; x < w; x += 1) out[y * w + x] = people.a[my * people.w + Math.min(people.w - 1, Math.floor(((x + 0.5) * people.w) / w))];
  }
  return out;
}

/**
 * Step 1 and the weights of step 2 (see the top): { bg: { inv, wt }, person: { inv, wt }, personPixels } on the depth's grid.
 * `depth` { mm (Uint16Array, 0: none), cf (Uint8Array 0–2) }, `mask` (maskOnDepth's, or null), w × h. `farPrior` > 0: a background
 * pixel with no value reads "far" (inverse depth 0) at that weight, so a wide hole fills toward far and a small one from round it
 * (the selfie camera's TrueDepth has no value past its reach: the room behind the person).
 */
export function splitDepth(depth, mask, w, h, farPrior = 0) {
  const n = w * h;
  const P = new Uint8Array(n);
  let persons = 0;
  if (mask) for (let j = 0; j < n; j += 1) if (mask[j] >= DB_PERSON_ON) { P[j] = 1; persons += 1; }
  const bg = { inv: new Float32Array(n), wt: new Float32Array(n) };
  const person = { inv: new Float32Array(n), wt: new Float32Array(n) };
  const around = (x, y, want) => {
    for (let dy = -1; dy <= 1; dy += 1) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        const xx = x + dx; if (xx < 0 || xx >= w) continue;
        if (P[yy * w + xx] === want) return true;
      }
    }
    return false;
  };
  let inside = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const j = y * w + x; const mm = depth.mm[j];
      if (!mm) {
        if (farPrior > 0 && !P[j] && (!persons || !around(x, y, 1))) bg.wt[j] = farPrior;
        continue;
      }
      const inv = 1000 / mm; const wt = CONF_WEIGHT[Math.min(2, depth.cf ? depth.cf[j] : 2)] ?? 1;
      if (P[j]) {
        if (!around(x, y, 0)) { person.inv[j] = inv; person.wt[j] = wt; inside += 1; }
      } else if (!persons || !around(x, y, 1)) { bg.inv[j] = inv; bg.wt[j] = wt; }
    }
  }
  // a person too small to keep a pixel inside its edge: all of its own pixels
  if (persons && inside < 8) {
    for (let j = 0; j < n; j += 1) if (P[j] && depth.mm[j]) { person.inv[j] = 1000 / depth.mm[j]; person.wt[j] = CONF_WEIGHT[Math.min(2, depth.cf ? depth.cf[j] : 2)] ?? 1; }
  }
  return { bg, person, personPixels: persons };
}

/**
 * Holes filled by pull-push (Gortler et al.): `val` with a weight 0–1 a pixel (0: no value) → Float32Array w × h where a pixel of
 * weight 1 keeps its value, one of 0 takes the coarser levels' (bilinear), and one between mixes the two. null with no value at all.
 */
export function pullPush(val, wt, w, h) {
  const levels = [{ v: val, w: wt, W: w, H: h }];
  while (levels[levels.length - 1].W > 1 || levels[levels.length - 1].H > 1) {
    const f = levels[levels.length - 1];
    const W = Math.max(1, Math.ceil(f.W / 2)); const H = Math.max(1, Math.ceil(f.H / 2));
    const v = new Float32Array(W * H); const ww = new Float32Array(W * H);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        let sw = 0; let sv = 0;
        for (let dy = 0; dy < 2; dy += 1) {
          const yy = 2 * y + dy; if (yy >= f.H) continue;
          for (let dx = 0; dx < 2; dx += 1) {
            const xx = 2 * x + dx; if (xx >= f.W) continue;
            const q = yy * f.W + xx; const wq = f.w[q];
            if (wq > 0) { sw += wq; sv += wq * f.v[q]; }
          }
        }
        v[y * W + x] = sw > 0 ? sv / sw : 0; ww[y * W + x] = Math.min(1, sw);
      }
    }
    levels.push({ v, w: ww, W, H });
  }
  const top = levels[levels.length - 1];
  if (!(top.w[0] > 0)) return null;
  let filled = Float32Array.of(top.v[0]); let FW = 1; let FH = 1;
  for (let l = levels.length - 2; l >= 0; l -= 1) {
    const f = levels[l];
    const out = new Float32Array(f.W * f.H);
    for (let y = 0; y < f.H; y += 1) {
      const py = clamp((y + 0.5) / 2 - 0.5, 0, FH - 1); const y0 = Math.floor(py); const y1 = Math.min(FH - 1, y0 + 1); const ty = py - y0;
      for (let x = 0; x < f.W; x += 1) {
        const px = clamp((x + 0.5) / 2 - 0.5, 0, FW - 1); const x0 = Math.floor(px); const x1 = Math.min(FW - 1, x0 + 1); const tx = px - x0;
        const c = (filled[y0 * FW + x0] * (1 - tx) + filled[y0 * FW + x1] * tx) * (1 - ty) + (filled[y1 * FW + x0] * (1 - tx) + filled[y1 * FW + x1] * tx) * ty;
        const q = y * f.W + x; const wq = Math.min(1, f.w[q]);
        out[q] = wq > 0 ? wq * f.v[q] + (1 - wq) * c : c;
      }
    }
    filled = out; FW = f.W; FH = f.H;
  }
  return filled;
}

// a lookup's bilinear taps on a w × h grid, worked out once: the top-left pixel, the step to the right one (0 on the last column)
// and down, and the two fractions
const prepared = new WeakMap();
function prepare(lut, w, h) {
  let byGrid = prepared.get(lut);
  if (!byGrid) { byGrid = new Map(); prepared.set(lut, byGrid); }
  const key = `${w}x${h}`;
  if (byGrid.has(key)) return byGrid.get(key);
  const n = lut.length / 2;
  const at = new Int32Array(n); const dx = new Uint8Array(n); const dy = new Int32Array(n);
  const tx = new Float32Array(n); const ty = new Float32Array(n);
  for (let q = 0; q < n; q += 1) {
    const fx = clamp(lut[q * 2] - 0.5, 0, w - 1); const fy = clamp(lut[q * 2 + 1] - 0.5, 0, h - 1);
    const x0 = Math.floor(fx); const y0 = Math.floor(fy);
    at[q] = y0 * w + x0; dx[q] = x0 < w - 1 ? 1 : 0; dy[q] = y0 < h - 1 ? w : 0; tx[q] = fx - x0; ty[q] = fy - y0;
  }
  const out = { at, dx, dy, tx, ty };
  byGrid.set(key, out);
  return out;
}

/**
 * The maps for one frame on the upright picture (see the top): { data (Float32Array outW × outH × 4: the background's inverse
 * depth, the person's, the person mask 0–1, 1), w, h, nearInv (the largest inverse depth: the nearest thing), person (any person
 * pixel) } or null without a depth value. `depth` { mm, cf } and `people` { w, h, a } | null, both on the sensor's grid of
 * `depthSize`; `lut` depthLut's for outW × outH; `farPrior` splitDepth's.
 */
export function blurFields(depth, people, { depthSize, lut, outW, outH, farPrior = 0 }) {
  const [w, h] = depthSize;
  const mask = maskOnDepth(people, w, h);
  const sp = splitDepth(depth, mask, w, h, farPrior);
  let bg = pullPush(sp.bg.inv, sp.bg.wt, w, h);
  let person = pullPush(sp.person.inv, sp.person.wt, w, h);
  if (!bg && !person) return null;
  // only the person has depth: what is round them is far, never at their distance
  if (!bg) bg = new Float32Array(w * h);
  if (!person) person = bg;
  const n = outW * outH;
  const data = new Float32Array(n * 4);
  let nearInv = 0;
  const { at, dx, dy, tx, ty } = prepare(lut, w, h);
  // the mask on the depth's grid (people.bin is the depth's size on the phone: the same taps); another size: its own
  const ma = mask; const mo = people?.a && !(people.w === w && people.h === h) ? people : null;
  for (let q = 0; q < n; q += 1) {
    const a = at[q]; const b1 = a + dx[q]; const c = a + dy[q]; const d = c + dx[q]; const u = tx[q]; const v = ty[q];
    const b = (bg[a] * (1 - u) + bg[b1] * u) * (1 - v) + (bg[c] * (1 - u) + bg[d] * u) * v;
    const p = (person[a] * (1 - u) + person[b1] * u) * (1 - v) + (person[c] * (1 - u) + person[d] * u) * v;
    const m = mo ? bilinearMask(mo.a, mo.w, mo.h, (lut[q * 2] * mo.w) / w, (lut[q * 2 + 1] * mo.h) / h)
      : ma ? ((ma[a] * (1 - u) + ma[b1] * u) * (1 - v) + (ma[c] * (1 - u) + ma[d] * u) * v) / 255 : 0;
    data[q * 4] = b; data[q * 4 + 1] = p; data[q * 4 + 2] = m; data[q * 4 + 3] = 1;
    const near = m >= 0.5 ? p : b;
    if (near > nearInv) nearInv = near;
  }
  return { data, w: outW, h: outH, nearInv, person: sp.personPixels > 0 };
}

function bilinearMask(a, w, h, x, y) {
  const fx = clamp(x - 0.5, 0, w - 1); const fy = clamp(y - 0.5, 0, h - 1);
  const x0 = Math.floor(fx); const y0 = Math.floor(fy); const x1 = Math.min(w - 1, x0 + 1); const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0; const ty = fy - y0;
  return ((a[y0 * w + x0] * (1 - tx) + a[y0 * w + x1] * tx) * (1 - ty) + (a[y1 * w + x0] * (1 - tx) + a[y1 * w + x1] * tx) * ty) / 255;
}

/** A point of the upright picture (u, v: 0–1) on blurFields' maps: { inv (1/m), person (the mask says so), d (m) }. */
export function fieldsAt(f, u, v) {
  const x = clamp(u, 0, 1) * f.w; const y = clamp(v, 0, 1) * f.h;
  const ch = (c) => {
    const fx = clamp(x - 0.5, 0, f.w - 1); const fy = clamp(y - 0.5, 0, f.h - 1);
    const x0 = Math.floor(fx); const y0 = Math.floor(fy); const x1 = Math.min(f.w - 1, x0 + 1); const y1 = Math.min(f.h - 1, y0 + 1);
    const tx = fx - x0; const ty = fy - y0; const at = (xx, yy) => f.data[(yy * f.w + xx) * 4 + c];
    return (at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) + (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty;
  };
  const person = ch(2) >= 0.5;
  const inv = person ? ch(1) : ch(0);
  return { inv, person, d: inv > 1e-6 ? 1 / inv : Infinity };
}

/** The signed blur (share of the width) of every map pixel for a focus and amount: Float32Array outW × outH (the CPU twin of the
 *  renderer's, for checks). `mask` 0–1 a pixel replaces the maps' own person mask (a matte at the maps' size); `personInv`: the
 *  person's inverse depth when the focus is on them (the renderer's uPersonInv: all of them sharp), else null (their own). */
export function cocMap(f, F, fStop, mask = null, personInv = null) {
  const n = f.w * f.h; const out = new Float32Array(n);
  for (let q = 0; q < n; q += 1) {
    const m = mask ? mask[q] : f.data[q * 4 + 2];
    out[q] = cocShare(f.data[q * 4] * (1 - m) + (personInv ?? f.data[q * 4 + 1]) * m, F, fStop);
  }
  return out;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

/** The person's distance on one frame: the median depth (m) of the mask's pixels one in from its edge, or null with too few. */
export function personDistance(depth, people, w, h) {
  const mask = maskOnDepth(people, w, h);
  if (!mask) return null;
  const sp = splitDepth(depth, mask, w, h);
  const ds = [];
  for (let j = 0; j < w * h; j += 1) if (sp.person.wt[j] > 0) ds.push(1 / sp.person.inv[j]);
  return ds.length >= 8 ? median(ds) : null;
}

/** A focus track steadied: NaN (nobody) filled from the nearest frame within `fill`, then a ±`half` median and a Gaussian of
 *  `sigma` frames. Float32Array (NaN where nobody within `fill`). */
export function steadyTrack(values, { half = 3, sigma = 3, fill = 30 } = {}) {
  const n = values.length;
  const filled = new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k += 1) {
    for (let d = 0; d <= fill; d += 1) {
      const a = values[k - d]; const b = values[k + d];
      if (k - d >= 0 && Number.isFinite(a) && a > 0) { filled[k] = a; break; }
      if (k + d < n && Number.isFinite(b) && b > 0) { filled[k] = b; break; }
    }
  }
  // both windows stay even round the frame (narrower at the take's ends), so a steady walk toward the camera is not bent there
  const med = new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k += 1) {
    if (!Number.isFinite(filled[k])) continue;
    const r = Math.min(half, k, n - 1 - k);
    const near = [];
    for (let j = k - r; j <= k + r; j += 1) if (Number.isFinite(filled[j])) near.push(filled[j]);
    med[k] = median(near);
  }
  const out = new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k += 1) {
    if (!Number.isFinite(med[k])) continue;
    const reach = Math.min(Math.ceil(3 * sigma), k, n - 1 - k);
    let sw = 0; let sv = 0;
    for (let j = k - reach; j <= k + reach; j += 1) {
      if (!Number.isFinite(med[j])) continue;
      const g = Math.exp(-((j - k) ** 2) / (2 * sigma * sigma)); sw += g; sv += g * med[j];
    }
    out[k] = sv / sw;
  }
  return out;
}

/** The person's focus track from scene.json (its LiDAR person: `personLidar` when a 3D body replaced `person`): each frame's
 *  distance along the view axis (m), steadied; null when the take has none. */
export function personFocusTrack(scene, frames) {
  const p = scene?.personLidar || scene?.person;
  const rows = Array.isArray(p?.frames) ? p.frames : null;
  if (!rows || !rows.some((r) => Array.isArray(r) && Number(r[3]) > 0)) return null;
  const n = Math.max(1, Number(frames) || rows.length);
  const raw = new Float32Array(n).fill(NaN);
  for (let k = 0; k < n; k += 1) { const r = rows[k]; if (Array.isArray(r) && Number(r[3]) > 0) raw[k] = Number(r[3]); }
  return steadyTrack(raw);
}

/** A world point's distance along a solver camera's view axis ({ R (row-major), t }: x_cam = R·X + t, +z ahead). */
export const viewDistance = (cam, X) => cam.R[6] * X[0] + cam.R[7] * X[1] + cam.R[8] * X[2] + cam.t[2];

/** The world point under a point of the upright picture (u, v: 0–1) at `d` m along the view, through a solver camera and the
 *  straightened picture's pinhole `pin`. */
export function worldPointAt(cam, pin, u, v, d) {
  const c = [((u * pin.width - pin.cx) / pin.f) * d - cam.t[0], ((v * pin.height - pin.cy) / pin.f) * d - cam.t[1], d - cam.t[2]];
  const R = cam.R;
  return [R[0] * c[0] + R[3] * c[1] + R[6] * c[2], R[1] * c[0] + R[4] * c[1] + R[7] * c[2], R[2] * c[0] + R[5] * c[1] + R[8] * c[2]];
}

/**
 * The focus (m) on take frame k for an entry's sanitized params: the person's track, the point's distance from that frame's
 * camera, or the distance; the fallback (dbDistance) where the first two have nothing. `track`: personFocusTrack's; `cams`: the
 * take's solver cameras.
 */
export function focusAt(k, { params, point }, { track = null, cams = null } = {}) {
  const fallback = Math.max(0.05, Number(params.dbDistance) || 2);
  if (params.dbFocus === 0 && track?.length) {
    const v = track[clamp(Math.round(k), 0, track.length - 1)];
    return Number.isFinite(v) && v > 0.05 ? v : fallback;
  }
  if (params.dbFocus === 1 && point && cams?.length) {
    const z = viewDistance(cams[clamp(Math.round(k), 0, cams.length - 1)], point);
    return z > 0.05 ? z : fallback;
  }
  return fallback;
}

/** Ramer–Douglas–Peucker over [[x, y]…] at `tol` (in y): the indexes kept. */
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = 1; keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    let worst = -1; let at = -1;
    for (let i = a + 1; i < b; i += 1) {
      const u = (pts[i][0] - pts[a][0]) / Math.max(1e-9, pts[b][0] - pts[a][0]);
      const e = Math.abs(pts[i][1] - (pts[a][1] + (pts[b][1] - pts[a][1]) * u));
      if (e > worst) { worst = e; at = i; }
    }
    if (worst > tol && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = [];
  for (let i = 0; i < pts.length; i += 1) if (keep[i]) out.push(i);
  return out;
}

/**
 * The Camera layer's camFocusDistance keys for a focus that moves: `samples` [[position 0–100, metres]…] (one a frame of the
 * Camera item) → [{ position, value (editor px: metres × pxPerMetre), easing: 'Linear' }], thinned where the line between two keys
 * stays within `tol` of the focus (a share of it: 0.5 %), so the camera's focus and the footage's agree within it.
 */
export function focusKeys(samples, pxPerMetre, tol = 0.005) {
  const pts = samples.filter(([p, m]) => Number.isFinite(p) && Number.isFinite(m) && m > 0).map(([p, m]) => [p, m * pxPerMetre]);
  if (!pts.length) return [];
  if (pts.length === 1) return [{ position: pts[0][0], value: String(Math.round(pts[0][1] * 10) / 10), easing: 'Linear' }];
  const mean = pts.reduce((s, q) => s + q[1], 0) / pts.length;
  const idx = simplify(pts, Math.max(0.5, tol * mean));
  return idx.map((i) => ({ position: Math.round(pts[i][0] * 1e4) / 1e4, value: String(Math.round(pts[i][1] * 10) / 10), easing: 'Linear' }));
}
