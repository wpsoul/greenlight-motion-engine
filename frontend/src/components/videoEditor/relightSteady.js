/*
 * Depth Relight · Steady depth (look-dev: html/INTERFACE/capture-relight-lab/relight-steady.js).
 *
 * The phone's LiDAR is 256 × 144 and its edges are noisy: a thin thing seen edge-on (a desk's front lip) gets less than one of
 * its pixels, and that pixel's depth changes from frame to frame, so the light on it jumps. A frame's depth is made to agree
 * with the frames round it: every LiDAR pixel of frames k − r … k + r is placed in the room through that frame's camera, seen
 * from frame k's camera and put on frame k's depth grid; each pixel of frame k then takes the weighted median of what landed
 * on it (its own reading counts most, each by its confidence). The room stands still, so its points agree; a moving person
 * differs between frames and the median keeps the frame's own majority. Measured on the desk (tests/capture-relight-lab/
 * edge_steady_check.mjs): the lip's normal turned 1.18° a frame without it, 0.96° with it; ~5 ms a frame.
 *
 *   const st = createSteady({ raw, frames, w, h, sensor: [SW, SH], rotation, lens: { f, cx, cy, k1 }, cams: [{ R, t }],
 *     scale = 1, radius = 2 })
 *   st.frame(k)   → { mm: Uint16Array, cf: Uint8Array } | null   (cached)
 * raw(q): frame q's depth as the phone wrote it ({ mm (millimetres, 0: none), cf (confidence 0–2) }, w × h in the sensor's way
 * up) or null; a camera maps the world to camera metres as scale · (R · X + t) (x right, y down, z along the view); the lens
 * maps a picture ray (x, y, 1) to the sensor as relightGL.js's toDepth does.
 */

export function createSteady(o) {
  const { w, h, radius = 2 } = o;
  const [SW, SH] = o.sensor;
  const { f, cx, cy, k1 } = o.lens;
  const rot = o.rotation;
  const n = w * h;
  const S = o.scale || 1;
  const NF = o.frames;

  // each grid pixel's ray (the lens undone: r(1 + k1 r²) = |m|, by Newton)
  const ray = new Float32Array(n * 2);
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const xs = ((i + 0.5) * SW) / w; const ys = ((j + 0.5) * SH) / h;
      let xu; let yu;
      if (rot === 90) { yu = xs; xu = SH - ys; } else if (rot === 180) { xu = SW - xs; yu = SH - ys; } else if (rot === 270) { xu = ys; yu = SW - xs; } else { xu = xs; yu = ys; }
      const mx = (xu - cx) / f; const my = (yu - cy) / f;
      const rm = Math.hypot(mx, my);
      let r = rm;
      for (let it = 0; it < 6; it += 1) r -= (r * (1 + k1 * r * r) - rm) / (1 + 3 * k1 * r * r);
      const s = rm > 1e-12 ? r / rm : 1;
      ray[(j * w + i) * 2] = mx * s; ray[(j * w + i) * 2 + 1] = my * s;
    }
  }
  // frame a's camera metres → frame b's: P_b = A · P_a + B
  const rel = (a, b) => {
    const Ra = o.cams[a].R; const ta = o.cams[a].t; const Rb = o.cams[b].R; const tb = o.cams[b].t;
    const A = new Float64Array(9);
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) A[r * 3 + c] = Rb[r * 3] * Ra[c * 3] + Rb[r * 3 + 1] * Ra[c * 3 + 1] + Rb[r * 3 + 2] * Ra[c * 3 + 2];
    const B = [0, 1, 2].map((r) => S * (tb[r] - (A[r * 3] * ta[0] + A[r * 3 + 1] * ta[1] + A[r * 3 + 2] * ta[2])));
    return { A, B };
  };

  const K = 2 * radius + 3;            // samples kept per pixel (a neighbour may land twice)
  const vals = new Float32Array(n * K); const wts = new Float32Array(n * K); const cfs = new Uint8Array(n * K); const cnt = new Uint8Array(n);
  // a frame's readings in its camera's metres, once: x, y, z, then its confidence
  const ptsCache = new Map();
  const pointsOf = (q) => {
    if (ptsCache.has(q)) return ptsCache.get(q);
    const got = o.raw(q);
    let P = null;
    if (got) {
      const { mm, cf } = got;
      let m = 0;
      for (let j = 0; j < n; j += 1) if (mm[j]) m += 1;
      const xyz = new Float32Array(m * 3); const c = new Uint8Array(m);
      let a = 0;
      for (let j = 0; j < n; j += 1) {
        if (!mm[j]) continue;
        const z = mm[j] / 1000;
        xyz[a * 3] = ray[j * 2] * z; xyz[a * 3 + 1] = ray[j * 2 + 1] * z; xyz[a * 3 + 2] = z; c[a] = cf[j]; a += 1;
      }
      P = { xyz, c, m };
    }
    ptsCache.set(q, P);
    if (ptsCache.size > 4 * radius + 4) ptsCache.delete(ptsCache.keys().next().value);
    return P;
  };
  const gx = w / SW; const gy = h / SH;
  const cache = new Map();
  function frame(k) {
    if (cache.has(k)) return cache.get(k);
    const own = o.raw(k);
    if (!own) return null;
    cnt.fill(0);
    for (let j = 0; j < n; j += 1) {
      if (!own.mm[j]) continue;
      vals[j * K] = own.mm[j] / 1000; wts[j * K] = (0.25 + own.cf[j] / 2) * 1.5; cfs[j * K] = own.cf[j]; cnt[j] = 1;
    }
    for (let q = Math.max(0, k - radius); q <= Math.min(NF - 1, k + radius); q += 1) {
      if (q === k || !o.cams[q] || !o.cams[k]) continue;
      const pts = pointsOf(q);
      if (!pts) continue;
      const { A, B } = rel(q, k);
      const a0 = A[0]; const a1 = A[1]; const a2 = A[2]; const a3 = A[3]; const a4 = A[4]; const a5 = A[5]; const a6 = A[6]; const a7 = A[7]; const a8 = A[8];
      const b0 = B[0]; const b1 = B[1]; const b2 = B[2];
      const { xyz, c, m } = pts;
      for (let i = 0; i < m; i += 1) {
        const rx = xyz[i * 3]; const ry = xyz[i * 3 + 1]; const rz = xyz[i * 3 + 2];
        const pz = a6 * rx + a7 * ry + a8 * rz + b2;
        if (pz < 0.05) continue;
        const nx = (a0 * rx + a1 * ry + a2 * rz + b0) / pz; const ny = (a3 * rx + a4 * ry + a5 * rz + b1) / pz;
        const gg = 1 + k1 * (nx * nx + ny * ny);
        const xu = f * nx * gg + cx; const yu = f * ny * gg + cy;
        let xs; let ys;
        if (rot === 90) { xs = yu; ys = SH - xu; } else if (rot === 180) { xs = SW - xu; ys = SH - yu; } else if (rot === 270) { xs = SW - yu; ys = xu; } else { xs = xu; ys = yu; }
        const gi = Math.floor(xs * gx); const gj = Math.floor(ys * gy);
        if (gi < 0 || gj < 0 || gi >= w || gj >= h) continue;
        const j = gj * w + gi; const t = cnt[j];
        if (t >= K) continue;
        vals[j * K + t] = pz; wts[j * K + t] = 0.25 + c[i] / 2; cfs[j * K + t] = c[i]; cnt[j] = t + 1;
      }
    }
    const outMm = new Uint16Array(n); const outCf = new Uint8Array(n);
    const v = new Float32Array(K); const wt = new Float32Array(K); const cc = new Uint8Array(K);
    for (let j = 0; j < n; j += 1) {
      const m = cnt[j];
      if (!m) continue;
      if (m === 1) { outMm[j] = Math.min(65535, Math.round(vals[j * K] * 1000)); outCf[j] = cfs[j * K]; continue; }
      // the weighted median (insertion sort: at most K)
      let total = 0;
      for (let a = 0; a < m; a += 1) {
        const z = vals[j * K + a]; const ww = wts[j * K + a]; const ci = cfs[j * K + a];
        let b = a - 1;
        while (b >= 0 && v[b] > z) { v[b + 1] = v[b]; wt[b + 1] = wt[b]; cc[b + 1] = cc[b]; b -= 1; }
        v[b + 1] = z; wt[b + 1] = ww; cc[b + 1] = ci; total += ww;
      }
      let acc = 0; let med = v[m - 1];
      for (let a = 0; a < m; a += 1) { acc += wt[a]; if (acc >= total / 2) { med = v[a]; break; } }
      // its confidence: the best of the readings that agree with it (within 2 %)
      let best = 0;
      for (let a = 0; a < m; a += 1) if (Math.abs(v[a] - med) <= 0.02 * med && cc[a] > best) best = cc[a];
      outMm[j] = Math.min(65535, Math.round(med * 1000)); outCf[j] = best;
    }
    const res = { mm: outMm, cf: outCf };
    cache.set(k, res);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    return res;
  }
  return { frame, ray };
}
