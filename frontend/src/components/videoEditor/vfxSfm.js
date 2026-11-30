/*
 * VFX on footage — a true 3D camera solve from 2D feature tracks (incremental structure from motion).
 *
 *   tracks (cameraTracker.js trajectories, in pixels)
 *     → keyframes (enough image motion between them)
 *     → bootstrap: the best-separated keyframe pair, Nistér five-point in RANSAC, cheirality, triangulation
 *     → grow: each next keyframe by robust PnP (pose from the neighbour + Huber LM, DLT-RANSAC fallback),
 *       triangulate what it newly sees, global bundle adjustment every few keyframes
 *     → bundle adjustment: Levenberg–Marquardt over cameras + points + focal (+ optional k1), the points
 *       eliminated by the sparse Schur complement so the solve is a small dense system over the cameras
 *     → every other frame: robust PnP against the solved points, then point/camera refinement rounds
 *     → ground plane: sequential RANSAC on the points, the floor picked by the cameras' own "up",
 *       which then sets the world's up, origin and scale.
 *
 * Clean-room from Hartley & Zisserman, Nistér 2004, Triggs et al. "Bundle Adjustment — A Modern Synthesis"
 * (2000) and the usual incremental-SfM recipe (Snavely et al. 2006, Schönberger & Frahm 2016). No GPL code.
 *
 * Camera convention inside the solver: OpenCV/H&Z. X_cam = R X + t, x right, y DOWN, z forward; pixel =
 * f * (X_cam.xy / X_cam.z) * (1 + k1 r^2) + (cx, cy). toFloorWorld() converts to the app's world (three.js:
 * Y up, the camera looks down -Z).
 */
import {
  dot3, cross3, norm3, sub3, add3, scale3, unit3, mul33, T33, mv33, mtv33, det33, I33, expSO3, rotAngleDeg, slerpR, nearestRotation,
  cholSolve, inv33sym, fivePoint, sampson2, chooseRT, triangulateDLT, Pmat, pnpDLT, fitPlane, rng, quantile, meanOf, logSO3, eigSym, umeyama,
} from './vfxMath.js';

const DEG = 180 / Math.PI;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const DEFAULTS = {
  hfovGuessDeg: 60,          // first guess of the lens when none is given
  focalPx: null,             // a known focal length in px of the track space
  freeFocal: true,           // refine the focal in bundle adjustment
  focalProbe: [42, 58, 75, 95], // horizontal fovs tried on a short solve when the focal is unknown
  freeK1: false,             // one radial distortion coefficient in bundle adjustment
  heldOutFraction: 0.1,      // tracks kept out of the solve to test it
  minTrackLen: 6,            // frames
  kfDispFrac: 0.03,          // median image motion between keyframes, fraction of the width
  kfMaxGap: 10,              // frames between keyframes at most
  kfMinCommon: 40,           // tracks a keyframe shares with the previous one at least
  ransacPx: 1.5,             // five-point inlier threshold (Sampson, px)
  pnpPx: 3,                  // PnP inlier threshold (px)
  outlierPx: 3,              // bundle adjustment rejects observations above this (px)
  huberPx: 1.5,
  minTriAngleDeg: 2,         // a point is triangulated only from rays at least this far apart
  baEvery: 5,                // global BA after this many new keyframes
  baIters: 25,
  finalBaIters: 60,
  refineRounds: 2,           // point/camera alternation over every frame at the end
  splitDrift: true,          // a track's rejected head/tail becomes a new track (LK drift)
  refinePlane: true,         // refine the floor against the floor tracks' 2D observations
  maxTrackSpan: 0,           // cut every track into pieces this long (0 = no cut)
  seed: 1,
  floorRoi: null,            // { frame, poly: [[x,y],...] } a floor region picked by a person
  cameraHeight: 1,           // world units of the first camera's height above the floor
  log: null,
};

// ── Tracks ────────────────────────────────────────────────────────────────────────────────
function isMaskedObservation(boxes, xPx, yPx, W, H) {
  if (!Array.isArray(boxes) || !boxes.length) return false;
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    if (!b || b.length < 4) continue;
    const isNorm = Math.max(Math.abs(b[0]), Math.abs(b[1]), Math.abs(b[2]), Math.abs(b[3])) <= 1.05;
    const x0 = isNorm ? b[0] * W : b[0];
    const y0 = isNorm ? b[1] * H : b[1];
    const x1 = isNorm ? b[2] * W : b[2];
    const y1 = isNorm ? b[3] * H : b[3];
    if (xPx >= x0 && xPx <= x1 && yPx >= y0 && yPx <= y1) return true;
  }
  return false;
}

/**
 * input: { width, height, frames, tracks: [{ id, f0, xs, ys }] } with xs/ys in PIXELS of width x height.
 */
function prepare(input, P) {
  const W = input.width; const H = input.height;
  const F = input.frames || Math.max(...input.tracks.map((t) => t.f0 + t.xs.length));
  const rnd = rng(P.seed * 7919 + 13);
  const dynBoxes = Array.isArray(P.dynamicBoxes2d) ? P.dynamicBoxes2d : null;
  const tracks = [];
  const pushSpan = (tr, fStart, xsSlice, ysSlice, partIdx) => {
    const n0 = xsSlice.length;
    if (n0 < P.minTrackLen) return;
    // optionally cut long tracks into pieces: frame-to-frame LK drifts, and a piece cannot carry more drift
    // than its own span into a triangulation
    const span = P.maxTrackSpan || n0;
    for (let s0 = 0; s0 < n0; s0 += span) {
      const n = Math.min(span, n0 - s0);
      if (n < P.minTrackLen) continue;
      const x = Float64Array.from(xsSlice.slice(s0, s0 + n));
      const y = Float64Array.from(ysSlice.slice(s0, s0 + n));
      const suffix = partIdx > 0 || s0 > 0 ? `.${partIdx}_${s0}` : '';
      tracks.push({ id: suffix ? `${tr.id}${suffix}` : tr.id, f0: fStart + s0, n, x, y, held: false, bad: new Uint8Array(n), X: null, tag: tr.tag, point: tr.point });
    }
  };
  for (const tr of input.tracks) {
    const n0 = tr.xs.length;
    if (n0 < P.minTrackLen) continue;
    if (!dynBoxes) {
      pushSpan(tr, tr.f0, tr.xs, tr.ys, 0);
      continue;
    }
    let partIdx = 0;
    let runStart = -1;
    for (let k = 0; k <= n0; k += 1) {
      const f = tr.f0 + k;
      const masked = k === n0 || isMaskedObservation(dynBoxes[f], tr.xs[k], tr.ys[k], W, H);
      if (!masked && runStart < 0) runStart = k;
      else if (masked && runStart >= 0) {
        if (k - runStart >= P.minTrackLen) {
          pushSpan(tr, tr.f0 + runStart, tr.xs.slice(runStart, k), tr.ys.slice(runStart, k), partIdx);
          partIdx += 1;
        }
        runStart = -1;
      }
    }
  }
  // held-out: a random tenth of the tracks long enough to be judged
  const long = tracks.filter((t) => t.n >= 10);
  for (const t of long) if (rnd() < P.heldOutFraction) t.held = true;
  const byFrame = Array.from({ length: F }, () => []);
  tracks.forEach((t, ti) => { for (let k = 0; k < t.n; k += 1) byFrame[t.f0 + k].push(ti); });
  return { W, H, F, tracks, byFrame };
}
const obsAt = (t, f) => { const k = f - t.f0; return k >= 0 && k < t.n ? k : -1; };

// ── Camera model ───────────────────────────────────────────────────────────────────────────
function normalize(K, px, py) {
  let ud = (px - K.cx) / K.f; let vd = (py - K.cy) / K.f;
  if (!K.k1) return [ud, vd];
  let u = ud; let v = vd;
  for (let i = 0; i < 6; i += 1) { const d = 1 + K.k1 * (u * u + v * v); u = ud / d; v = vd / d; }
  return [u, v];
}
function projectPx(K, R, t, X) {
  const x = R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + t[0];
  const y = R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + t[1];
  const z = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
  if (!(z > 1e-9)) return null;
  const u = x / z; const v = y / z; const d = 1 + K.k1 * (u * u + v * v);
  return [K.f * u * d + K.cx, K.f * v * d + K.cy, z];
}
const center = (cam) => scale3(mtv33(cam.R, cam.t), -1);

/** Residual, 2x3 projection Jacobian w.r.t. camera-frame point, and helpers for one observation. */
function projJac(K, R, t, X, out) {
  const xc0 = R[0] * X[0] + R[1] * X[1] + R[2] * X[2];
  const xc1 = R[3] * X[0] + R[4] * X[1] + R[5] * X[2];
  const xc2 = R[6] * X[0] + R[7] * X[1] + R[8] * X[2];
  const x = xc0 + t[0]; const y = xc1 + t[1]; const z = xc2 + t[2];
  if (!(z > 1e-9)) return false;
  const iz = 1 / z; const u = x * iz; const v = y * iz;
  const r2 = u * u + v * v; const d = 1 + K.k1 * r2;
  out.px = K.f * u * d + K.cx; out.py = K.f * v * d + K.cy;
  const a = d + 2 * K.k1 * u * u; const b = 2 * K.k1 * u * v; const c = d + 2 * K.k1 * v * v;
  // J = f [[a b],[b c]] [[iz 0 -u iz],[0 iz -v iz]]
  const f = K.f;
  out.J[0] = f * a * iz; out.J[1] = f * b * iz; out.J[2] = -f * (a * u + b * v) * iz;
  out.J[3] = f * b * iz; out.J[4] = f * c * iz; out.J[5] = -f * (b * u + c * v) * iz;
  out.RX[0] = xc0; out.RX[1] = xc1; out.RX[2] = xc2;
  out.u = u; out.v = v; out.r2 = r2; out.d = d;
  return true;
}

// ── Robust per-frame pose (motion-only LM) ─────────────────────────────────────────────────
function refinePose(K, cam, X3, x2, iters = 12, huber = 1.5) {
  let R = cam.R; let t = cam.t;
  const n = X3.length;
  const pj = { J: new Float64Array(6), RX: new Float64Array(3) };
  const cost = (Rc, tc) => {
    let c = 0;
    for (let i = 0; i < n; i += 1) {
      const p = projectPx(K, Rc, tc, X3[i]);
      if (!p) { c += 1e4; continue; }
      const e = Math.hypot(p[0] - x2[i][0], p[1] - x2[i][1]);
      c += e <= huber ? e * e : 2 * huber * e - huber * huber;
    }
    return c;
  };
  let cur = cost(R, t);
  let lambda = 1e-3;
  for (let it = 0; it < iters; it += 1) {
    const A = new Float64Array(36); const g = new Float64Array(6);
    for (let i = 0; i < n; i += 1) {
      if (!projJac(K, R, t, X3[i], pj)) continue;
      const rx = pj.px - x2[i][0]; const ry = pj.py - x2[i][1];
      const e = Math.hypot(rx, ry); const w = e <= huber ? 1 : huber / e;
      const J = pj.J; const q = pj.RX;
      // d Xc / d omega = -[q]x ; d Xc / d t = I
      const Jc = new Float64Array(12);
      for (let r = 0; r < 2; r += 1) {
        const j0 = J[r * 3]; const j1 = J[r * 3 + 1]; const j2 = J[r * 3 + 2];
        // J (-[q]x) = q x J (row)
        Jc[r * 6 + 0] = q[1] * j2 - q[2] * j1;
        Jc[r * 6 + 1] = q[2] * j0 - q[0] * j2;
        Jc[r * 6 + 2] = q[0] * j1 - q[1] * j0;
        Jc[r * 6 + 3] = j0; Jc[r * 6 + 4] = j1; Jc[r * 6 + 5] = j2;
      }
      for (let a = 0; a < 6; a += 1) {
        g[a] -= w * (Jc[a] * rx + Jc[6 + a] * ry);
        for (let b = a; b < 6; b += 1) A[a * 6 + b] += w * (Jc[a] * Jc[b] + Jc[6 + a] * Jc[6 + b]);
      }
    }
    for (let a = 0; a < 6; a += 1) for (let b = 0; b < a; b += 1) A[a * 6 + b] = A[b * 6 + a];
    let improved = false;
    for (let tries = 0; tries < 6; tries += 1) {
      const Ad = Float64Array.from(A);
      for (let a = 0; a < 6; a += 1) Ad[a * 6 + a] += lambda * (A[a * 6 + a] + 1e-9);
      const dx = cholSolve(Ad, g, 6);
      if (!dx) { lambda *= 10; continue; }
      const R2 = mul33(expSO3([dx[0], dx[1], dx[2]]), R);
      const t2 = [t[0] + dx[3], t[1] + dx[4], t[2] + dx[5]];
      const c2 = cost(R2, t2);
      if (c2 < cur) {
        const rel = (cur - c2) / Math.max(1e-12, cur);
        R = R2; t = t2; cur = c2; lambda = Math.max(1e-7, lambda / 4); improved = true;
        if (rel < 1e-7) it = iters;
        break;
      }
      lambda *= 8;
    }
    if (!improved) break;
  }
  return { R, t, cost: cur };
}

/** Point-only Gauss-Newton with Huber weights. obs: [{R, t, x, y}] */
function refinePoint(K, X0, obs, iters = 8, huber = 1.5) {
  let X = X0.slice();
  const pj = { J: new Float64Array(6), RX: new Float64Array(3) };
  for (let it = 0; it < iters; it += 1) {
    const A = new Float64Array(9); const g = [0, 0, 0];
    let ok = 0;
    for (const o of obs) {
      if (!projJac(K, o.R, o.t, X, pj)) continue;
      ok += 1;
      const rx = pj.px - o.x; const ry = pj.py - o.y;
      const e = Math.hypot(rx, ry); const w = e <= huber ? 1 : huber / e;
      const J = pj.J; const R = o.R;
      const Jp = new Float64Array(6);
      for (let r = 0; r < 2; r += 1) for (let c = 0; c < 3; c += 1) Jp[r * 3 + c] = J[r * 3] * R[c] + J[r * 3 + 1] * R[3 + c] + J[r * 3 + 2] * R[6 + c];
      for (let a = 0; a < 3; a += 1) {
        g[a] -= w * (Jp[a] * rx + Jp[3 + a] * ry);
        for (let b = 0; b < 3; b += 1) A[a * 3 + b] += w * (Jp[a] * Jp[b] + Jp[3 + a] * Jp[3 + b]);
      }
    }
    if (ok < 2) return null;
    for (let a = 0; a < 3; a += 1) A[a * 4] *= 1 + 1e-6;
    const Ai = inv33sym(A);
    if (!Ai) return null;
    const d = mv33(Ai, g);
    X = add3(X, d);
    if (norm3(d) < 1e-10 * (1 + norm3(X))) break;
  }
  return X;
}

// ── Bundle adjustment: LM with the points eliminated (Schur complement) ────────────────────
/**
 * cams: Map frame -> {R, t}; varFrames: frames whose pose is optimized (others held); pointIdx: track
 * indices with X; obs gathered from frames in `frames`. Optimizes K.f / K.k1 when asked.
 */
function bundleAdjust(S, K, frames, varFrames, opt) {
  const { tracks } = S;
  const iters = opt.iters || 20;
  const huber = opt.huber || 1.5;
  const optF = !!opt.optF; const optK1 = !!opt.optK1;
  const nI = (optF ? 1 : 0) + (optK1 ? 1 : 0);
  const camIndex = new Map(); const camFrames = [];
  for (const f of frames) if (S.cams[f]) { camIndex.set(f, camFrames.length); camFrames.push(f); }
  const varIdx = new Int32Array(camFrames.length).fill(-1);
  let nVar = 0;
  for (let i = 0; i < camFrames.length; i += 1) if (varFrames.has(camFrames[i])) varIdx[i] = nVar++;
  // observations
  const oCam = []; const oPt = []; const oX = []; const oY = []; const oTk = []; const oK = [];
  const ptTrack = []; const ptIndex = new Map();
  for (const f of camFrames) {
    for (const ti of S.byFrame[f]) {
      const tr = tracks[ti];
      if (!tr.X || tr.held) continue;
      const k = f - tr.f0;
      if (tr.bad[k]) continue;
      let pi = ptIndex.get(ti);
      if (pi === undefined) { pi = ptTrack.length; ptIndex.set(ti, pi); ptTrack.push(ti); }
      oCam.push(camIndex.get(f)); oPt.push(pi); oX.push(tr.x[k]); oY.push(tr.y[k]); oTk.push(ti); oK.push(k);
    }
  }
  const nObs = oCam.length; const nP = ptTrack.length;
  if (!nObs || !nVar && !nI) return { cost: 0, rms: 0, nObs, nP };
  const Rs = camFrames.map((f) => Float64Array.from(S.cams[f].R));
  const ts = camFrames.map((f) => S.cams[f].t.slice());
  const Xs = ptTrack.map((ti) => tracks[ti].X.slice());
  let Kc = { ...K };
  const pj = { J: new Float64Array(6), RX: new Float64Array(3) };

  const evalCost = (Rs_, ts_, Xs_, K_) => {
    let c = 0; let sq = 0;
    for (let o = 0; o < nObs; o += 1) {
      const p = projectPx(K_, Rs_[oCam[o]], ts_[oCam[o]], Xs_[oPt[o]]);
      if (!p) { c += 1e4; sq += 1e4; continue; }
      const e2 = (p[0] - oX[o]) ** 2 + (p[1] - oY[o]) ** 2; const e = Math.sqrt(e2);
      c += e <= huber ? e2 : 2 * huber * e - huber * huber; sq += e2;
    }
    return { c, rms: Math.sqrt(sq / nObs) };
  };

  let cur = evalCost(Rs, ts, Xs, Kc);
  const first = cur;
  let lambda = 1e-4;
  const N = 6 * nVar + nI;
  // per-point obs lists
  const ptObs = Array.from({ length: nP }, () => []);
  for (let o = 0; o < nObs; o += 1) ptObs[oPt[o]].push(o);

  const Jc = new Float64Array(nObs * 12); const Jp = new Float64Array(nObs * 6); const Ji = new Float64Array(nObs * 2 * Math.max(1, nI));
  const res = new Float64Array(nObs * 2); const wts = new Float64Array(nObs);
  let it = 0;
  for (; it < iters; it += 1) {
    // linearize
    for (let o = 0; o < nObs; o += 1) {
      const ci = oCam[o]; const R = Rs[ci];
      if (!projJac(Kc, R, ts[ci], Xs[oPt[o]], pj)) { wts[o] = 0; res[o * 2] = 0; res[o * 2 + 1] = 0; continue; }
      const rx = pj.px - oX[o]; const ry = pj.py - oY[o];
      res[o * 2] = rx; res[o * 2 + 1] = ry;
      const e = Math.hypot(rx, ry); wts[o] = e <= huber ? 1 : huber / e;
      const J = pj.J; const q = pj.RX;
      for (let r = 0; r < 2; r += 1) {
        const j0 = J[r * 3]; const j1 = J[r * 3 + 1]; const j2 = J[r * 3 + 2];
        const b = o * 12 + r * 6;
        Jc[b] = q[1] * j2 - q[2] * j1; Jc[b + 1] = q[2] * j0 - q[0] * j2; Jc[b + 2] = q[0] * j1 - q[1] * j0;
        Jc[b + 3] = j0; Jc[b + 4] = j1; Jc[b + 5] = j2;
        for (let c = 0; c < 3; c += 1) Jp[o * 6 + r * 3 + c] = j0 * R[c] + j1 * R[3 + c] + j2 * R[6 + c];
      }
      let ii = 0;
      if (optF) { Ji[o * 2 * nI + ii] = pj.u * pj.d; Ji[o * 2 * nI + nI + ii] = pj.v * pj.d; ii += 1; }
      if (optK1) { Ji[o * 2 * nI + ii] = Kc.f * pj.u * pj.r2; Ji[o * 2 * nI + nI + ii] = Kc.f * pj.v * pj.r2; }
    }
    // normal equations pieces
    const U = new Float64Array(nVar * 36); const ec = new Float64Array(N);
    const V = new Float64Array(nP * 9); const ep = new Float64Array(nP * 3);
    const Wo = new Float64Array(nObs * 18);               // Jc^T w Jp (6x3) for variable cams
    const UI = new Float64Array(nI * nI); const WIc = new Float64Array(nVar * 6 * Math.max(1, nI)); const WIp = new Float64Array(nP * 3 * Math.max(1, nI));
    for (let o = 0; o < nObs; o += 1) {
      const w = wts[o]; if (!w) continue;
      const vi = varIdx[oCam[o]]; const pi = oPt[o];
      const rx = res[o * 2]; const ry = res[o * 2 + 1];
      const jp = o * 6;
      for (let a = 0; a < 3; a += 1) {
        ep[pi * 3 + a] -= w * (Jp[jp + a] * rx + Jp[jp + 3 + a] * ry);
        for (let b = 0; b < 3; b += 1) V[pi * 9 + a * 3 + b] += w * (Jp[jp + a] * Jp[jp + b] + Jp[jp + 3 + a] * Jp[jp + 3 + b]);
      }
      const jc = o * 12;
      if (vi >= 0) {
        for (let a = 0; a < 6; a += 1) {
          ec[vi * 6 + a] -= w * (Jc[jc + a] * rx + Jc[jc + 6 + a] * ry);
          for (let b = 0; b < 6; b += 1) U[vi * 36 + a * 6 + b] += w * (Jc[jc + a] * Jc[jc + b] + Jc[jc + 6 + a] * Jc[jc + 6 + b]);
          for (let b = 0; b < 3; b += 1) Wo[o * 18 + a * 3 + b] = w * (Jc[jc + a] * Jp[jp + b] + Jc[jc + 6 + a] * Jp[jp + 3 + b]);
        }
      }
      if (nI) {
        const ji = o * 2 * nI;
        for (let a = 0; a < nI; a += 1) {
          const ja0 = Ji[ji + a]; const ja1 = Ji[ji + nI + a];
          ec[6 * nVar + a] -= w * (ja0 * rx + ja1 * ry);
          for (let b = 0; b < nI; b += 1) UI[a * nI + b] += w * (ja0 * Ji[ji + b] + ja1 * Ji[ji + nI + b]);
          if (vi >= 0) for (let b = 0; b < 6; b += 1) WIc[(vi * nI + a) * 6 + b] += w * (ja0 * Jc[jc + b] + ja1 * Jc[jc + 6 + b]);
          for (let b = 0; b < 3; b += 1) WIp[(pi * nI + a) * 3 + b] += w * (ja0 * Jp[jp + b] + ja1 * Jp[jp + 3 + b]);
        }
      }
    }
    let accepted = false;
    for (let tries = 0; tries < 8 && !accepted; tries += 1) {
      // reduced camera system
      const Sm = new Float64Array(N * N); const rhs = Float64Array.from(ec);
      for (let v = 0; v < nVar; v += 1) for (let a = 0; a < 6; a += 1) for (let b = 0; b < 6; b += 1) {
        Sm[(v * 6 + a) * N + v * 6 + b] = U[v * 36 + a * 6 + b] * (a === b ? 1 + lambda : 1) + (a === b ? 1e-9 : 0);
      }
      for (let a = 0; a < nI; a += 1) {
        for (let b = 0; b < nI; b += 1) Sm[(6 * nVar + a) * N + 6 * nVar + b] = UI[a * nI + b] * (a === b ? 1 + lambda : 1) + (a === b ? 1e-9 : 0);
        for (let v = 0; v < nVar; v += 1) for (let b = 0; b < 6; b += 1) {
          const val = WIc[(v * nI + a) * 6 + b];
          Sm[(6 * nVar + a) * N + v * 6 + b] = val; Sm[(v * 6 + b) * N + 6 * nVar + a] = val;
        }
      }
      const Vinv = new Float64Array(nP * 9);
      let singular = false;
      for (let p = 0; p < nP; p += 1) {
        const Vd = V.subarray(p * 9, p * 9 + 9).slice();
        Vd[0] *= 1 + lambda; Vd[4] *= 1 + lambda; Vd[8] *= 1 + lambda;
        Vd[0] += 1e-12; Vd[4] += 1e-12; Vd[8] += 1e-12;
        const vi = inv33sym(Vd);
        if (!vi) { singular = true; break; }
        Vinv.set(vi, p * 9);
        const obsList = ptObs[p];
        // Y_o = W_o Vinv (6x3) for variable cams; YI = WIp Vinv (nI x 3)
        const Ys = [];
        for (const o of obsList) {
          const v = varIdx[oCam[o]];
          if (v < 0 || !wts[o]) { Ys.push(null); continue; }
          const Y = new Float64Array(18);
          for (let a = 0; a < 6; a += 1) for (let b = 0; b < 3; b += 1) {
            Y[a * 3 + b] = Wo[o * 18 + a * 3] * vi[b] + Wo[o * 18 + a * 3 + 1] * vi[3 + b] + Wo[o * 18 + a * 3 + 2] * vi[6 + b];
          }
          Ys.push(Y);
        }
        let YI = null;
        if (nI) {
          YI = new Float64Array(nI * 3);
          for (let a = 0; a < nI; a += 1) for (let b = 0; b < 3; b += 1) {
            YI[a * 3 + b] = WIp[(p * nI + a) * 3] * vi[b] + WIp[(p * nI + a) * 3 + 1] * vi[3 + b] + WIp[(p * nI + a) * 3 + 2] * vi[6 + b];
          }
        }
        const e0 = ep[p * 3]; const e1 = ep[p * 3 + 1]; const e2 = ep[p * 3 + 2];
        for (let i1 = 0; i1 < obsList.length; i1 += 1) {
          const Y = Ys[i1]; if (!Y) continue;
          const o1 = obsList[i1]; const v1 = varIdx[oCam[o1]];
          for (let a = 0; a < 6; a += 1) rhs[v1 * 6 + a] -= Y[a * 3] * e0 + Y[a * 3 + 1] * e1 + Y[a * 3 + 2] * e2;
          for (let i2 = 0; i2 < obsList.length; i2 += 1) {
            const o2 = obsList[i2]; const v2 = varIdx[oCam[o2]];
            if (v2 < 0 || !wts[o2]) continue;
            const base = o2 * 18;
            for (let a = 0; a < 6; a += 1) {
              const y0 = Y[a * 3]; const y1 = Y[a * 3 + 1]; const y2 = Y[a * 3 + 2];
              const row = (v1 * 6 + a) * N + v2 * 6;
              for (let b = 0; b < 6; b += 1) Sm[row + b] -= y0 * Wo[base + b * 3] + y1 * Wo[base + b * 3 + 1] + y2 * Wo[base + b * 3 + 2];
            }
          }
          if (nI) {
            for (let a = 0; a < nI; a += 1) for (let b = 0; b < 6; b += 1) {
              const val = YI[a * 3] * Wo[o1 * 18 + b * 3] + YI[a * 3 + 1] * Wo[o1 * 18 + b * 3 + 1] + YI[a * 3 + 2] * Wo[o1 * 18 + b * 3 + 2];
              Sm[(6 * nVar + a) * N + v1 * 6 + b] -= val; Sm[(v1 * 6 + b) * N + 6 * nVar + a] -= val;
            }
          }
        }
        if (nI) {
          for (let a = 0; a < nI; a += 1) {
            rhs[6 * nVar + a] -= YI[a * 3] * e0 + YI[a * 3 + 1] * e1 + YI[a * 3 + 2] * e2;
            for (let b = 0; b < nI; b += 1) {
              Sm[(6 * nVar + a) * N + 6 * nVar + b] -= YI[a * 3] * WIp[(p * nI + b) * 3] + YI[a * 3 + 1] * WIp[(p * nI + b) * 3 + 1] + YI[a * 3 + 2] * WIp[(p * nI + b) * 3 + 2];
            }
          }
        }
      }
      if (singular) { lambda *= 10; continue; }
      const dz = cholSolve(Sm, rhs, N);
      if (!dz) { lambda *= 10; continue; }
      // back-substitute points
      const Rs2 = Rs.slice(); const ts2 = ts.slice(); const Xs2 = new Array(nP);
      for (let ci = 0; ci < camFrames.length; ci += 1) {
        const v = varIdx[ci]; if (v < 0) continue;
        Rs2[ci] = mul33(expSO3([dz[v * 6], dz[v * 6 + 1], dz[v * 6 + 2]]), Rs[ci]);
        ts2[ci] = [ts[ci][0] + dz[v * 6 + 3], ts[ci][1] + dz[v * 6 + 4], ts[ci][2] + dz[v * 6 + 5]];
      }
      const K2 = { ...Kc };
      let ii = 0;
      if (optF) { K2.f = Kc.f + dz[6 * nVar + ii]; ii += 1; }
      if (optK1) { K2.k1 = Kc.k1 + dz[6 * nVar + ii]; }
      if (!(K2.f > 1)) { lambda *= 10; continue; }
      for (let p = 0; p < nP; p += 1) {
        const b = [ep[p * 3], ep[p * 3 + 1], ep[p * 3 + 2]];
        for (const o of ptObs[p]) {
          const v = varIdx[oCam[o]];
          if (v < 0 || !wts[o]) continue;
          for (let c = 0; c < 3; c += 1) {
            let s = 0;
            for (let a = 0; a < 6; a += 1) s += Wo[o * 18 + a * 3 + c] * dz[v * 6 + a];
            b[c] -= s;
          }
        }
        for (let a = 0; a < nI; a += 1) for (let c = 0; c < 3; c += 1) b[c] -= WIp[(p * nI + a) * 3 + c] * dz[6 * nVar + a];
        const vi = Vinv.subarray(p * 9, p * 9 + 9);
        const d = mv33(vi, b);
        Xs2[p] = [Xs[p][0] + d[0], Xs[p][1] + d[1], Xs[p][2] + d[2]];
      }
      const nc = evalCost(Rs2, ts2, Xs2, K2);
      if (nc.c < cur.c) {
        const rel = (cur.c - nc.c) / Math.max(1e-12, cur.c);
        for (let ci = 0; ci < camFrames.length; ci += 1) { Rs[ci] = Rs2[ci]; ts[ci] = ts2[ci]; }
        for (let p = 0; p < nP; p += 1) Xs[p] = Xs2[p];
        Kc = K2; cur = nc; lambda = Math.max(1e-9, lambda / 3); accepted = true;
        if (rel < 1e-6) it = iters;
      } else lambda *= 6;
    }
    if (!accepted) break;
  }
  // write back
  for (let ci = 0; ci < camFrames.length; ci += 1) if (varIdx[ci] >= 0) S.cams[camFrames[ci]] = { R: Rs[ci], t: ts[ci] };
  for (let p = 0; p < nP; p += 1) tracks[ptTrack[p]].X = Xs[p];
  K.f = Kc.f; K.k1 = Kc.k1;
  return { cost: cur.c, rms: cur.rms, rms0: first.rms, nObs, nP, nCams: camFrames.length, iters: it };
}

// ── Triangulation helpers ──────────────────────────────────────────────────────────────────
function rayAngleDeg(K, camA, camB, pa, pb) {
  const a = normalize(K, pa[0], pa[1]); const b = normalize(K, pb[0], pb[1]);
  const ra = mtv33(camA.R, unit3([a[0], a[1], 1])); const rb = mtv33(camB.R, unit3([b[0], b[1], 1]));
  return Math.acos(Math.max(-1, Math.min(1, dot3(ra, rb)))) * DEG;
}

/** Triangulate a track from the registered frames in `frames` (Set or array). Returns X or null. */
function triangulateTrack(S, K, tr, frames, P, minViews = 2) {
  const use = [];
  for (const f of frames) {
    const k = obsAt(tr, f);
    if (k < 0 || tr.bad[k] || !S.cams[f]) continue;
    use.push([f, k]);
  }
  if (use.length < minViews) return null;
  // widest pair for the angle test
  const fa = use[0]; const fb = use[use.length - 1];
  const ang = rayAngleDeg(K, S.cams[fa[0]], S.cams[fb[0]], [tr.x[fa[1]], tr.y[fa[1]]], [tr.x[fb[1]], tr.y[fb[1]]]);
  if (ang < P.minTriAngleDeg) return null;
  const Ps = []; const xs = [];
  for (const [f, k] of use) { Ps.push(Pmat(S.cams[f].R, S.cams[f].t)); xs.push(normalize(K, tr.x[k], tr.y[k])); }
  let X = triangulateDLT(Ps, xs);
  if (!X) return null;
  const obs = use.map(([f, k]) => ({ R: S.cams[f].R, t: S.cams[f].t, x: tr.x[k], y: tr.y[k] }));
  X = refinePoint(K, X, obs, 6, P.huberPx);
  if (!X) return null;
  let worst = 0;
  for (const o of obs) {
    const p = projectPx(K, o.R, o.t, X);
    if (!p) return null;
    worst = Math.max(worst, Math.hypot(p[0] - o.x, p[1] - o.y));
  }
  if (worst > P.outlierPx * 1.5) return null;
  return X;
}

// ── Keyframes ──────────────────────────────────────────────────────────────────────────────
function pickKeyframes(S, P) {
  const { tracks, byFrame, F, W } = S;
  const kf = [0];
  let last = 0;
  for (let f = 1; f < F; f += 1) {
    const common = [];
    for (const ti of byFrame[f]) {
      const tr = tracks[ti];
      if (tr.held) continue;
      const ka = obsAt(tr, last); if (ka < 0) continue;
      const kb = f - tr.f0;
      common.push(Math.hypot(tr.x[kb] - tr.x[ka], tr.y[kb] - tr.y[ka]));
    }
    const med = quantile(common, 0.5);
    if (common.length < P.kfMinCommon) {
      const pick = f - 1 > last ? f - 1 : f;
      kf.push(pick); last = pick;
      continue;
    }
    if (med > P.kfDispFrac * W || f - last >= P.kfMaxGap) { kf.push(f); last = f; }
  }
  if (kf[kf.length - 1] !== F - 1) kf.push(F - 1);
  return kf;
}

// ── Two-view bootstrap ─────────────────────────────────────────────────────────────────────
function twoView(S, K, fa, fb, P, rnd) {
  const { tracks } = S;
  const ids = []; const x1 = []; const x2 = [];
  for (const ti of S.byFrame[fa]) {
    const tr = tracks[ti];
    if (tr.held) continue;
    const ka = obsAt(tr, fa); const kb = obsAt(tr, fb);
    if (ka < 0 || kb < 0) continue;
    ids.push(ti);
    x1.push(normalize(K, tr.x[ka], tr.y[ka])); x2.push(normalize(K, tr.x[kb], tr.y[kb]));
  }
  const n = ids.length;
  if (n < 30) return null;
  const thr2 = (P.ransacPx / K.f) ** 2;
  let best = null;
  let maxIt = 400;
  for (let it = 0; it < maxIt; it += 1) {
    const pick = new Set();
    while (pick.size < 5) pick.add(Math.floor(rnd() * n));
    const s = [...pick];
    const Es = fivePoint(s.map((i) => x1[i]), s.map((i) => x2[i]));
    for (const E of Es) {
      let score = 0; let cnt = 0;
      for (let i = 0; i < n; i += 1) {
        const e = sampson2(E, x1[i], x2[i]);
        if (e < thr2) { score += e; cnt += 1; } else score += thr2;
      }
      if (!best || score < best.score) {
        best = { E, score, cnt };
        const w = cnt / n;
        const need = Math.log(0.01) / Math.log(Math.max(1e-9, 1 - w ** 5));
        maxIt = Math.min(400, Math.max(40, Math.ceil(need)));
      }
    }
  }
  if (!best || best.cnt < 20) return null;
  const inl = [];
  for (let i = 0; i < n; i += 1) if (sampson2(best.E, x1[i], x2[i]) < thr2) inl.push(i);
  const rt = chooseRT(best.E, x1, x2, inl);
  if (!rt || rt.good < 0.8 * inl.length) return null;
  // parallax: triangulation angles of the inliers
  const P0 = Pmat(I33(), [0, 0, 0]); const P1 = Pmat(rt.R, rt.t);
  const angles = []; const pts = [];
  const c1 = scale3(mtv33(rt.R, rt.t), -1);
  for (const i of inl) {
    const X = triangulateDLT([P0, P1], [x1[i], x2[i]]);
    if (!X) continue;
    const z2 = rt.R[6] * X[0] + rt.R[7] * X[1] + rt.R[8] * X[2] + rt.t[2];
    if (X[2] <= 0 || z2 <= 0) continue;
    const a = Math.acos(Math.max(-1, Math.min(1, dot3(unit3(X), unit3(sub3(X, c1)))))) * DEG;
    angles.push(a); pts.push([ids[i], X]);
  }
  const score = angles.reduce((s, a) => s + Math.min(a, 8), 0);
  return { fa, fb, R: rt.R, t: rt.t, inliers: inl.length, n, angles, medAngle: quantile(angles, 0.5), score, pts };
}

/** Candidate bootstrap pairs, best first: the best-scoring partner per start keyframe. Video is solved
 *  forward more reliably than backward (measured: a desk push-in grown backward from its last second lost a
 *  third of its keyframes; grown forward from the first, none), so early starts get a bonus. */
function bootstrapCandidates(S, K, kf, P, rnd) {
  if (P.bootPair) { const r = twoView(S, K, P.bootPair[0], P.bootPair[1], P, rnd); return r ? [r] : []; }
  const starts = [];
  const nStart = Math.min(kf.length - 1, 6);
  for (let s = 0; s < nStart; s += 1) starts.push(Math.round((s * (kf.length - 2)) / Math.max(1, nStart - 1)));
  const out = [];
  for (const i of [...new Set(starts)]) {
    let best = null;
    for (let j = i + 1; j < kf.length && j <= i + 14; j += 1) {
      const r = twoView(S, K, kf[i], kf[j], P, rnd);
      if (!r) break;
      if (!best || r.score > best.score) best = r;
      if (r.inliers < 60) break;
    }
    if (best && best.medAngle >= 0.8) { best.biased = best.score * (1 - 0.45 * (best.fa / S.F)); out.push(best); }
  }
  return out.sort((a, b) => b.biased - a.biased);
}

// ── PnP for one frame ──────────────────────────────────────────────────────────────────────
function corr(S, f) {
  const X3 = []; const x2 = []; const tk = [];
  for (const ti of S.byFrame[f]) {
    const tr = S.tracks[ti];
    if (!tr.X || tr.held) continue;
    const k = f - tr.f0;
    if (tr.bad[k]) continue;
    X3.push(tr.X); x2.push([tr.x[k], tr.y[k]]); tk.push([ti, k]);
  }
  return { X3, x2, tk };
}
function scorePose(K, cam, X3, x2, thr) {
  let inl = 0; const errs = [];
  for (let i = 0; i < X3.length; i += 1) {
    const p = projectPx(K, cam.R, cam.t, X3[i]);
    const e = p ? Math.hypot(p[0] - x2[i][0], p[1] - x2[i][1]) : 1e9;
    errs.push(e); if (e < thr) inl += 1;
  }
  return { inl, errs };
}
function registerFrame(S, K, f, init, P, rnd) {
  const { X3, x2, tk } = corr(S, f);
  if (X3.length < 8) return null;
  let cam = init ? refinePose(K, init, X3, x2, 15, P.huberPx) : null;
  let sc = cam ? scorePose(K, cam, X3, x2, P.pnpPx) : { inl: 0 };
  if (!cam || sc.inl < Math.max(8, 0.5 * X3.length)) {
    // DLT-RANSAC fallback
    const xn = x2.map((p) => normalize(K, p[0], p[1]));
    let bestC = null; let bestI = -1;
    for (let it = 0; it < 150; it += 1) {
      const pick = new Set();
      while (pick.size < 6) pick.add(Math.floor(rnd() * X3.length));
      const s = [...pick];
      const c = pnpDLT(s.map((i) => X3[i]), s.map((i) => xn[i]));
      if (!c) continue;
      const r = scorePose(K, c, X3, x2, P.pnpPx * 2);
      if (r.inl > bestI) { bestI = r.inl; bestC = c; }
    }
    if (bestC) {
      const r = scorePose(K, bestC, X3, x2, P.pnpPx * 2);
      const keep = r.errs.map((e, i) => (e < P.pnpPx * 2 ? i : -1)).filter((i) => i >= 0);
      const c2 = refinePose(K, bestC, keep.map((i) => X3[i]), keep.map((i) => x2[i]), 15, P.huberPx);
      const s2 = scorePose(K, c2, X3, x2, P.pnpPx);
      if (s2.inl > sc.inl) { cam = c2; sc = s2; }
    }
  }
  if (!cam || sc.inl < 8) return null;
  // final refine on inliers
  const errs = scorePose(K, cam, X3, x2, P.pnpPx).errs;
  const keep = errs.map((e, i) => (e < P.pnpPx ? i : -1)).filter((i) => i >= 0);
  cam = refinePose(K, cam, keep.map((i) => X3[i]), keep.map((i) => x2[i]), 10, P.huberPx);
  const fin = scorePose(K, cam, X3, x2, P.pnpPx);
  return { cam: { R: cam.R, t: cam.t }, inl: fin.inl, n: X3.length, med: quantile(fin.errs, 0.5) };
}

function rejectOutliers(S, K, frames, thrPx) {
  let rejected = 0;
  for (const f of frames) {
    const cam = S.cams[f]; if (!cam) continue;
    for (const ti of S.byFrame[f]) {
      const tr = S.tracks[ti];
      if (!tr.X || tr.held) continue;
      const k = f - tr.f0;
      if (tr.bad[k]) continue;
      const p = projectPx(K, cam.R, cam.t, tr.X);
      if (!p || Math.hypot(p[0] - tr.x[k], p[1] - tr.y[k]) > thrPx) { tr.bad[k] = 1; rejected += 1; }
    }
  }
  // a point left with fewer than two good observations among `frames` goes
  for (const tr of S.tracks) {
    if (!tr.X) continue;
    let good = 0;
    for (const f of frames) { const k = obsAt(tr, f); if (k >= 0 && !tr.bad[k] && S.cams[f]) good += 1; }
    if (good < 2) tr.X = null;
  }
  return rejected;
}

/**
 * Frame-to-frame LK drifts: a long track agrees with the solve near where it was triangulated and walks
 * away from it further on. Bundle adjustment then rejects its far end observation by observation. Here the
 * rejected head or tail of such a track becomes a track of its own, to be triangulated where it really is,
 * instead of being thrown away (or, with a fixed cut, instead of cutting every track short).
 */
function splitDrifted(S, P) {
  const made = [];
  const n0 = S.tracks.length;
  for (let ti = 0; ti < n0; ti += 1) {
    const tr = S.tracks[ti];
    if (!tr.X || tr.held || tr.n < 2 * P.minTrackLen) continue;
    let first = -1; let last = -1;
    for (let k = 0; k < tr.n; k += 1) if (S.cams[tr.f0 + k] && !tr.bad[k]) { if (first < 0) first = k; last = k; }
    if (first < 0) continue;
    let badTail = 0; for (let k = last + 1; k < tr.n; k += 1) if (tr.bad[k]) badTail += 1;
    let badHead = 0; for (let k = 0; k < first; k += 1) if (tr.bad[k]) badHead += 1;
    const pieces = [];
    if (badTail >= 2 && tr.n - (last + 1) >= P.minTrackLen) pieces.push([last + 1, tr.n]);
    if (badHead >= 2 && first >= P.minTrackLen) pieces.push([0, first]);
    if (!pieces.length) continue;
    for (const [a, b] of pieces) {
      const nt = { id: `${tr.id}~${tr.f0 + a}`, f0: tr.f0 + a, n: b - a, x: tr.x.slice(a, b), y: tr.y.slice(a, b), held: false, bad: new Uint8Array(b - a), X: null, tag: tr.tag, point: tr.point, split: true };
      const ni = S.tracks.length; S.tracks.push(nt); made.push(ni);
      for (let f = nt.f0; f < nt.f0 + nt.n; f += 1) { const arr = S.byFrame[f]; const j = arr.indexOf(ti); if (j >= 0) arr[j] = ni; }
    }
    const s0 = pieces.some((q) => q[0] === 0) ? first : 0;
    const e0 = pieces.some((q) => q[1] === tr.n) ? last + 1 : tr.n;
    tr.x = tr.x.slice(s0, e0); tr.y = tr.y.slice(s0, e0); tr.bad = tr.bad.slice(s0, e0); tr.f0 += s0; tr.n = e0 - s0;
  }
  return made;
}

// ── Incremental reconstruction over keyframes ──────────────────────────────────────────────
const cloneTracks = (S) => ({ tracks: S.tracks.map((t) => ({ ...t, bad: t.bad.slice() })), byFrame: S.byFrame.map((a) => a.slice()) });
function reconstructKeyframes(S, K, kf, P, rnd, limit = Infinity, optFocal = true) {
  const K0 = { ...K };
  if (!S.pristine) S.pristine = cloneTracks(S);
  const restore = () => { const c = cloneTracks(S.pristine); S.tracks = c.tracks; S.byFrame = c.byFrame; };
  restore();
  const cands = bootstrapCandidates(S, K, kf, P, rnd);
  if (!cands.length) return { ok: false, reason: 'no keyframe pair with enough parallax' };
  let best = null;
  for (let c = 0; c < Math.min(3, cands.length); c += 1) {
    restore();
    const Kc = { ...K0 };
    const r = growFrom(S, Kc, kf, P, rnd, cands[c], limit, optFocal);
    const snap = { r, K: Kc, cams: S.cams.slice(), tracks: S.tracks, byFrame: S.byFrame };
    if (!best || r.regKf.length > best.r.regKf.length) best = snap;
    if (r.regKf.length >= Math.min(limit, kf.length) * 0.92) break;
    (P.log || (() => {}))(`  bootstrap ${r.boot.fa}-${r.boot.fb} registered ${r.regKf.length}/${kf.length} keyframes: trying the next pair`);
  }
  S.cams = best.cams; S.tracks = best.tracks; S.byFrame = best.byFrame;
  Object.assign(K, best.K);
  return best.r;
}

/** Pose at frame f from the poses at a and b (interpolated between them, extrapolated outside). */
function interpPose(cams, a, b, f) {
  const ca = cams[a]; const cb = cams[b];
  const u = (f - a) / (b - a);
  const Ca = center(ca); const Cb = center(cb);
  const R = mul33(expSO3(scale3(logSO3(mul33(cb.R, T33(ca.R))), u)), ca.R);
  const C = add3(scale3(Ca, 1 - u), scale3(Cb, u));
  return { R, t: scale3(mv33(R, C), -1) };
}

function growFrom(S, K, kf, P, rnd, boot, limit, optFocal) {
  const log = P.log || (() => {});
  S.cams = new Array(S.F).fill(null);
  for (const tr of S.tracks) { tr.X = null; tr.bad.fill(0); }
  S.cams[boot.fa] = { R: I33(), t: [0, 0, 0] };
  S.cams[boot.fb] = { R: boot.R, t: boot.t };
  for (const [ti, X] of boot.pts) S.tracks[ti].X = X;
  const fixed = boot.fa;
  const reg = new Set([boot.fa, boot.fb]);
  let regKf = kf.filter((f) => reg.has(f));
  bundleAdjust(S, K, regKf, new Set([boot.fb]), { iters: 15, huber: P.huberPx });
  rejectOutliers(S, K, regKf, P.outlierPx * 2);
  log(`bootstrap ${boot.fa}-${boot.fb}: ${boot.inliers}/${boot.n} inliers, median angle ${boot.medAngle.toFixed(2)} deg`);
  // fill in keyframes between the pair first, then grow outward
  let lo = kf.indexOf(boot.fa); let hi = kf.indexOf(boot.fb);
  const between = kf.slice(lo + 1, hi);
  const queue = [...between];
  let sinceBA = 0; const failed = [];
  const tryReg = (f) => {
    // initial pose: constant-velocity extrapolation from the two nearest registered keyframes on f's side
    const sorted = [...reg].sort((a, b) => a - b);
    let init;
    const below = sorted.filter((g) => g < f); const above = sorted.filter((g) => g > f);
    if (below.length && above.length) init = interpPose(S.cams, below[below.length - 1], above[0], f);
    else if (below.length >= 2) init = interpPose(S.cams, below[below.length - 2], below[below.length - 1], f);
    else if (above.length >= 2) init = interpPose(S.cams, above[0], above[1], f);
    else init = S.cams[sorted[0]];
    const r = registerFrame(S, K, f, init, P, rnd);
    const enough = r && r.inl >= 12 && (r.inl >= 0.4 * r.n || (r.inl >= 30 && r.inl >= 0.25 * r.n));
    if (!enough) { log(`  keyframe ${f} not registered: ${r ? `${r.inl}/${r.n} inliers, median ${r.med.toFixed(2)} px` : `${corr(S, f).X3.length} 2D-3D matches`}`); return false; }
    S.cams[f] = r.cam; reg.add(f);
    regKf = kf.filter((g) => reg.has(g));
    // triangulate what this keyframe newly sees
    for (const ti of S.byFrame[f]) {
      const tr = S.tracks[ti];
      if (tr.X || tr.held) continue;
      const X = triangulateTrack(S, K, tr, regKf, P);
      if (X) tr.X = X;
    }
    sinceBA += 1;
    if (sinceBA >= P.baEvery) {
      const vars = new Set(regKf.filter((g) => g !== fixed));
      bundleAdjust(S, K, regKf, vars, { iters: P.baIters, huber: P.huberPx, optF: optFocal && P.freeFocal && reg.size >= 6, optK1: P.freeK1 && reg.size >= 10 });
      rejectOutliers(S, K, regKf, P.outlierPx);
      if (P.splitDrift) for (const ni of splitDrifted(S, P)) { const X = triangulateTrack(S, K, S.tracks[ni], regKf, P); if (X) S.tracks[ni].X = X; }
      sinceBA = 0;
    }
    return true;
  };
  for (const f of queue) if (!tryReg(f)) failed.push(f);
  let count = reg.size;
  while (count < limit) {
    const cands = [];
    if (hi + 1 < kf.length) cands.push(['hi', kf[hi + 1]]);
    if (lo - 1 >= 0) cands.push(['lo', kf[lo - 1]]);
    if (!cands.length) break;
    // the side with more 2D-3D matches first
    cands.sort((a, b) => corr(S, b[1]).X3.length - corr(S, a[1]).X3.length);
    let progressed = false;
    for (const [side, f] of cands) {
      if (side === 'hi') hi += 1; else lo -= 1;
      if (tryReg(f)) { progressed = true; count += 1; break; }
      failed.push(f);
      progressed = true; // skip it and keep going outward
      break;
    }
    if (!progressed) break;
  }
  regKf = kf.filter((g) => reg.has(g));
  return { ok: true, boot, fixed, regKf, failed };
}

// ── The whole solve ─────────────────────────────────────────────────────────────────────────
function solve(input, opts = {}) {
  const P = { ...DEFAULTS, ...opts };
  if (P.prior?.focalPx > 0 && !opts.focalPx) P.focalPx = P.prior.focalPx;
  if (Array.isArray(P.prior?.dynamicBoxes2d) && !P.dynamicBoxes2d) P.dynamicBoxes2d = P.prior.dynamicBoxes2d;
  const log = P.log || (() => {});
  const t0 = now();
  const S = prepare(input, P);
  const rnd = rng(P.seed);
  const kf = pickKeyframes(S, P);
  log(`${S.tracks.length} tracks (${S.tracks.filter((t) => t.held).length} held out), ${kf.length} keyframes of ${S.F} frames`);
  const cx = S.W / 2; const cy = S.H / 2;
  const fFromHfov = (deg) => (S.W / 2) / Math.tan((deg * Math.PI) / 360);
  let fInit = P.focalPx || fFromHfov(P.hfovGuessDeg);
  const clampFocalToPrior = (Kobj) => {
    if (!(P.prior?.focalPx > 0)) return;
    const tol = Math.max(0.05, Math.min(0.8, Number(P.prior.focalTolerance) || 0.25));
    const fMin = P.prior.focalPx * (1 - tol);
    const fMax = P.prior.focalPx * (1 + tol);
    Kobj.f = Math.max(fMin, Math.min(fMax, Kobj.f));
  };
  const timings = {};
  // focal probe: a short solve per candidate lens, keep the one that explains the tracks best
  if (!P.focalPx && P.focalProbe && P.focalProbe.length) {
    const tp = now();
    const probes = [];
    for (const hf of P.focalProbe) {
      const K = { f: fFromHfov(hf), cx, cy, k1: 0 };
      const r = reconstructKeyframes(S, K, kf, P, rng(P.seed + 101), 14, false);
      if (!r.ok) { probes.push({ hfov: hf, ok: false }); continue; }
      const vars = new Set(r.regKf.filter((g) => g !== r.fixed));
      const ba = bundleAdjust(S, K, r.regKf, vars, { iters: 30, huber: P.huberPx, optF: true });
      // The probes are compared on how much of the TRACKS they explain, not on the RMS of what they kept: a wrong
      // lens triangulates fewer points, and the few it keeps fit well (measured: a 95° probe on a 60° render
      // kept 0.50 px RMS on a third of the tracks and won on RMS).
      let total = 0; let explained = 0;
      for (const f of r.regKf) {
        for (const ti of S.byFrame[f]) {
          const tr = S.tracks[ti]; if (tr.held) continue;
          total += 1;
          const k = f - tr.f0;
          if (!tr.X || tr.bad[k]) continue;
          const p = projectPx(K, S.cams[f].R, S.cams[f].t, tr.X);
          if (p && Math.hypot(p[0] - tr.x[k], p[1] - tr.y[k]) < 2) explained += 1;
        }
      }
      const frac = total ? explained / total : 0;
      const score = frac * Math.min(1, r.regKf.length / Math.min(14, kf.length));
      probes.push({ hfov: hf, ok: true, fOut: K.f, rms: ba.rms, n: r.regKf.length, nObs: ba.nObs, explained: frac, score });
      log(`focal probe hfov ${hf}: f ${K.f.toFixed(1)} rms ${ba.rms.toFixed(3)} explains ${(100 * frac).toFixed(0)}% over ${r.regKf.length} keyframes`);
    }
    const good = probes.filter((p) => p.ok && p.n >= 4 && p.fOut > 0.2 * S.W && p.fOut < 5 * S.W);
    if (good.length) {
      good.sort((a, b) => b.score - a.score);
      fInit = good[0].fOut;
    }
    timings.focalProbeMs = now() - tp;
    S.focalProbes = probes;
  }
  const K = { f: fInit, cx, cy, k1: 0 };
  const tk = now();
  const rec = reconstructKeyframes(S, K, kf, P, rng(P.seed + 7));
  if (!rec.ok) return { ok: false, reason: rec.reason, stats: { kf: kf.length } };
  const vars = new Set(rec.regKf.filter((g) => g !== rec.fixed));
  let ba = bundleAdjust(S, K, rec.regKf, vars, { iters: P.finalBaIters, huber: P.huberPx, optF: P.freeFocal, optK1: P.freeK1 });
  clampFocalToPrior(K);
  rejectOutliers(S, K, rec.regKf, P.outlierPx);
  if (P.splitDrift) splitDrifted(S, P);
  // re-triangulate tracks that only now have enough keyframes, then a last BA
  for (const tr of S.tracks) { if (!tr.X && !tr.held) { const X = triangulateTrack(S, K, tr, rec.regKf, P); if (X) tr.X = X; } }
  ba = bundleAdjust(S, K, rec.regKf, vars, { iters: P.finalBaIters, huber: P.huberPx, optF: P.freeFocal, optK1: P.freeK1 });
  clampFocalToPrior(K);
  rejectOutliers(S, K, rec.regKf, P.outlierPx);
  log(`keyframe BA: ${rec.regKf.length} keyframes, ${ba.nP} points, rms ${ba.rms.toFixed(3)} px, f ${K.f.toFixed(1)}${P.freeK1 ? ` k1 ${K.k1.toFixed(4)}` : ''}`);
  timings.keyframesMs = now() - tk;
  // every frame
  const tf = now();
  const regSet = new Set(rec.regKf);
  const kfSorted = [...rec.regKf].sort((a, b) => a - b);
  const interp = (f) => {
    let a = null; let b = null;
    for (const g of kfSorted) { if (g <= f) a = g; if (g >= f && b === null) b = g; }
    if (a === null) return S.cams[b]; if (b === null || a === b) return S.cams[a];
    const u = (f - a) / (b - a);
    const ca = S.cams[a]; const cb = S.cams[b];
    const Ca = center(ca); const Cb = center(cb);
    const R = slerpR(ca.R, cb.R, u); const C = add3(scale3(Ca, 1 - u), scale3(Cb, u));
    return { R, t: scale3(mv33(R, C), -1) };
  };
  const frameInfo = new Array(S.F).fill(null);
  const failedFrames = [];
  for (let f = 0; f < S.F; f += 1) {
    if (regSet.has(f)) continue;
    if (f < kfSorted[0] || f > kfSorted[kfSorted.length - 1]) { /* outside the solved span: try from the nearest */ }
    const init = interp(f);
    const r = registerFrame(S, K, f, init, P, rnd);
    if (r && r.inl >= 8) { S.cams[f] = r.cam; frameInfo[f] = { inl: r.inl, n: r.n }; } else failedFrames.push(f);
  }
  const allFrames = []; for (let f = 0; f < S.F; f += 1) if (S.cams[f]) allFrames.push(f);
  // alternate: points from every frame, then every frame's pose
  for (let round = 0; round < P.refineRounds; round += 1) {
    rejectOutliers(S, K, allFrames, P.outlierPx * 1.5);
    if (P.splitDrift) splitDrifted(S, P);
    for (const tr of S.tracks) {
      if (tr.held) continue;
      if (!tr.X) { const X = triangulateTrack(S, K, tr, allFrames, P, 3); if (X) tr.X = X; continue; }
      const obs = [];
      for (let k = 0; k < tr.n; k += 1) { const f = tr.f0 + k; if (!tr.bad[k] && S.cams[f]) obs.push({ R: S.cams[f].R, t: S.cams[f].t, x: tr.x[k], y: tr.y[k] }); }
      if (obs.length >= 2) { const X = refinePoint(K, tr.X, obs, 5, P.huberPx); if (X) tr.X = X; }
    }
    for (const f of allFrames) {
      const { X3, x2 } = corr(S, f);
      if (X3.length < 8) continue;
      const r = refinePose(K, S.cams[f], X3, x2, 8, P.huberPx);
      S.cams[f] = { R: r.R, t: r.t };
    }
  }
  rejectOutliers(S, K, allFrames, P.outlierPx);
  timings.allFramesMs = now() - tf;
  timings.totalMs = now() - t0;
  const out = {
    ok: true, S, K, kf, regKf: rec.regKf, boot: rec.boot, failedKeyframes: rec.failed, failedFrames,
    frames: S.F, width: S.W, height: S.H, timings, P,
  };
  out.plane = findFloor(out, P);
  if (out.plane && P.refinePlane) { const tp = now(); out.plane = refinePlane(out, P); timings.planeMs = now() - tp; }
  if (out.plane) {
    // members: every solved track lying on the floor (within the RANSAC band), whatever its triangulation
    // quality: the plane is FITTED from the strict core, the stick test is JUDGED against all floor texture
    const { n, d, tau } = out.plane;
    out.plane.members = [];
    S.tracks.forEach((tr, ti) => { if (tr.X && !tr.held && Math.abs(dot3(n, tr.X) + d) < tau) out.plane.members.push(ti); });
    out.floor = floorFrame(out, P);
  }
  return out;
}

// ── Ground plane ───────────────────────────────────────────────────────────────────────────
function pointInPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function findFloor(sol, P) {
  const { S, K } = sol;
  const rnd = rng(P.seed + 31);
  let pts = []; const ids = [];
  for (let ti = 0; ti < S.tracks.length; ti += 1) {
    const tr = S.tracks[ti];
    if (!tr.X || tr.held) continue;
    // only well-measured points: enough good views and a real triangulation angle (a drifted or barely
    // triangulated point can sit anywhere along its ray, including on the floor)
    let good = 0; let ka = -1; let kb = -1;
    for (let k = 0; k < tr.n; k += 1) if (!tr.bad[k] && S.cams[tr.f0 + k]) { good += 1; if (ka < 0) ka = k; kb = k; }
    if (good < 6) continue;
    const ang = rayAngleDeg(K, S.cams[tr.f0 + ka], S.cams[tr.f0 + kb], [tr.x[ka], tr.y[ka]], [tr.x[kb], tr.y[kb]]);
    if (ang < 3) continue;
    if (P.floorRoi) {
      const k = obsAt(tr, P.floorRoi.frame);
      if (k < 0 || !pointInPoly(tr.x[k], tr.y[k], P.floorRoi.poly)) continue;
    }
    pts.push(tr.X); ids.push(ti);
  }
  if (pts.length < 12) return null;
  const camsC = []; const ups = [];
  for (let f = 0; f < S.F; f += 1) if (S.cams[f]) { camsC.push(center(S.cams[f])); ups.push(scale3([S.cams[f].R[3], S.cams[f].R[4], S.cams[f].R[5]], -1)); }
  const up = unit3(ups.reduce((a, b) => add3(a, b), [0, 0, 0]));
  const cMean = scale3(camsC.reduce((a, b) => add3(a, b), [0, 0, 0]), 1 / camsC.length);
  const dists = pts.map((X) => norm3(sub3(X, cMean)));
  const tau = 0.012 * quantile(dists, 0.5);
  const planes = [];
  let remain = pts.map((X, i) => i);
  for (let round = 0; round < 4 && remain.length >= 12; round += 1) {
    let best = null;
    for (let it = 0; it < 600; it += 1) {
      const a = pts[remain[Math.floor(rnd() * remain.length)]]; const b = pts[remain[Math.floor(rnd() * remain.length)]]; const c = pts[remain[Math.floor(rnd() * remain.length)]];
      const nrm = cross3(sub3(b, a), sub3(c, a)); const nn = norm3(nrm);
      if (nn < 1e-12) continue;
      const n = scale3(nrm, 1 / nn); const d = -dot3(n, a);
      let cnt = 0; for (const i of remain) if (Math.abs(dot3(n, pts[i]) + d) < tau) cnt += 1;
      if (!best || cnt > best.cnt) best = { n, d, cnt };
    }
    if (!best || best.cnt < 10) break;
    let inl = remain.filter((i) => Math.abs(dot3(best.n, pts[i]) + best.d) < tau);
    let pl = fitPlane(inl.map((i) => pts[i]));
    inl = remain.filter((i) => Math.abs(dot3(pl.n, pts[i]) + pl.d) < tau);
    pl = fitPlane(inl.map((i) => pts[i]));
    // trimmed refit: the band tau is wide enough to catch the plane under noise, so it also catches points that
    // merely pass near it; the plane itself comes from the core of the band (2.5 robust sigmas)
    let core = inl;
    for (let r2 = 0; r2 < 3; r2 += 1) {
      const res = core.map((i) => Math.abs(dot3(pl.n, pts[i]) + pl.d));
      const sig = 1.4826 * quantile(res, 0.5) + 1e-12;
      const next = inl.filter((i) => Math.abs(dot3(pl.n, pts[i]) + pl.d) < 2.5 * sig);
      if (next.length < 10) break;
      core = next;
      pl = fitPlane(core.map((i) => pts[i]));
    }
    inl = core;
    const dbg = { ransacN: best.n, ransacCount: best.cnt, bandCount: core.length, tau };
    // orient the normal toward the cameras
    if (dot3(pl.n, cMean) + pl.d < 0) { pl.n = scale3(pl.n, -1); pl.d = -pl.d; }
    const align = dot3(pl.n, up);
    const heights = camsC.map((C) => dot3(pl.n, C) + pl.d);
    const below = heights.filter((h) => h > 0).length / heights.length;
    planes.push({ n: pl.n, d: pl.d, c: pl.c, inliers: inl.map((i) => ids[i]), count: inl.length, align, below, tau, dbg });
    const set = new Set(inl);
    remain = remain.filter((i) => !set.has(i));
  }
  if (!planes.length) return null;
  // the floor: many points, facing the cameras' up, with the cameras above it
  for (const p of planes) p.score = p.count * Math.max(0, p.align) ** 2 * p.below;
  planes.sort((a, b) => b.score - a.score);
  const floor = planes[0];
  floor.alternatives = planes.slice(1).map((p) => ({ count: p.count, align: p.align, below: p.below }));
  floor.upCam = up;
  return floor;
}

/**
 * The floor from the IMAGES, not from the triangulated points. Every floor track is constrained to lie on the
 * plane (its point = (u, v) on it) and the plane's three parameters are refined so that, with the solved
 * cameras, those plane points reproject onto ALL the tracks' observations (variable projection: for each trial
 * plane the per-track (u, v) are solved first). A plane fitted to 3D points inherits their depth noise; this one
 * is pinned by the pixels a marker on the floor will be judged against. Tracks the plane cannot explain (not on
 * the floor after all) are dropped between rounds.
 */
function refinePlane(sol, P) {
  const { S, K, plane } = sol;
  if (!plane || plane.inliers.length < 12) return plane;
  const huber = P.huberPx;
  const trs = plane.inliers.map((ti) => S.tracks[ti]).filter((tr) => tr.X);
  const obsOf = (tr) => { const o = []; for (let k = 0; k < tr.n; k += 1) { const cam = S.cams[tr.f0 + k]; if (cam && !tr.bad[k]) o.push([cam, tr.x[k], tr.y[k]]); } return o; };
  let use = trs.map((tr) => ({ tr, obs: obsOf(tr) })).filter((u) => u.obs.length >= 4);
  const basis = (n) => { const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const e1 = unit3(cross3(n, a)); return [e1, cross3(n, e1)]; };
  // plane params: n = unit(n0 + a e1 + b e2), d = d0 + c * scale
  const n0 = plane.n.slice(); const d0 = plane.d; const [b1, b2] = basis(n0);
  const sc = Math.abs(d0) || 1;
  const planeOf = (q) => { const n = unit3(add3(n0, add3(scale3(b1, q[0]), scale3(b2, q[1])))); return { n, d: d0 + q[2] * sc }; };
  const solveUV = (pl, u, X0) => {
    // the track's point on the plane: GN over (s, t) in the plane's own basis, from its 3D point projected on
    const [e1, e2] = basis(pl.n); const o = scale3(pl.n, -pl.d);
    let X = sub3(X0, scale3(pl.n, dot3(pl.n, X0) + pl.d));
    let st = [dot3(sub3(X, o), e1), dot3(sub3(X, o), e2)];
    const at = (v) => add3(o, add3(scale3(e1, v[0]), scale3(e2, v[1])));
    const res = (v) => { const Xp = at(v); const r = []; for (const [cam, x, y] of u.obs) { const p = projectPx(K, cam.R, cam.t, Xp); if (!p) { r.push(50, 50); continue; } r.push(p[0] - x, p[1] - y); } return r; };
    for (let it = 0; it < 4; it += 1) {
      const r0 = res(st); const h = 1e-6 * sc;
      const J0 = res([st[0] + h, st[1]]).map((v, i) => (v - r0[i]) / h); const J1 = res([st[0], st[1] + h]).map((v, i) => (v - r0[i]) / h);
      let a = 0; let b = 0; let c = 0; let g0 = 0; let g1 = 0;
      for (let i = 0; i < r0.length; i += 2) {
        const e = Math.hypot(r0[i], r0[i + 1]); const w = e <= huber ? 1 : huber / e;
        for (const j of [i, i + 1]) { a += w * J0[j] * J0[j]; b += w * J0[j] * J1[j]; c += w * J1[j] * J1[j]; g0 -= w * J0[j] * r0[j]; g1 -= w * J1[j] * r0[j]; }
      }
      const det = a * c - b * b; if (!(Math.abs(det) > 1e-30)) break;
      st = [st[0] + (c * g0 - b * g1) / det, st[1] + (a * g1 - b * g0) / det];
    }
    return res(st);
  };
  const residuals = (q) => { const pl = planeOf(q); const out = []; for (const u of use) out.push(...solveUV(pl, u, u.tr.X)); return out; };
  const cost = (r) => { let c = 0; for (let i = 0; i < r.length; i += 2) { const e = Math.hypot(r[i], r[i + 1]); c += e <= huber ? e * e : 2 * huber * e - huber * huber; } return c; };
  let q = [0, 0, 0]; let lambda = 1e-3;
  for (let round = 0; round < 3; round += 1) {
    let r = residuals(q); let cur = cost(r);
    for (let it = 0; it < 12; it += 1) {
      const hs = [1e-5, 1e-5, 1e-5];
      const J = hs.map((h, k) => { const qq = q.slice(); qq[k] += h; return residuals(qq).map((v, i) => (v - r[i]) / h); });
      const A = new Float64Array(9); const g = [0, 0, 0];
      for (let i = 0; i < r.length; i += 2) {
        const e = Math.hypot(r[i], r[i + 1]); const w = e <= huber ? 1 : huber / e;
        for (const j of [i, i + 1]) for (let a = 0; a < 3; a += 1) { g[a] -= w * J[a][j] * r[j]; for (let b = 0; b < 3; b += 1) A[a * 3 + b] += w * J[a][j] * J[b][j]; }
      }
      let moved = false;
      for (let tries = 0; tries < 6; tries += 1) {
        const Ad = Float64Array.from(A); for (let a = 0; a < 3; a += 1) Ad[a * 4] *= 1 + lambda;
        const Ai = inv33sym(Ad); if (!Ai) { lambda *= 10; continue; }
        const dq = mv33(Ai, g); const q2 = [q[0] + dq[0], q[1] + dq[1], q[2] + dq[2]];
        const r2 = residuals(q2); const c2 = cost(r2);
        if (c2 < cur) { const rel = (cur - c2) / cur; q = q2; r = r2; cur = c2; lambda = Math.max(1e-7, lambda / 4); moved = rel > 1e-7; break; }
        lambda *= 8;
      }
      if (!moved) break;
    }
    // drop tracks the plane cannot explain, then refine again
    const pl = planeOf(q);
    const keep = use.filter((u) => { const rr = solveUV(pl, u, u.tr.X); const es = []; for (let i = 0; i < rr.length; i += 2) es.push(Math.hypot(rr[i], rr[i + 1])); return quantile(es, 0.5) < 1.5; });
    if (keep.length === use.length || keep.length < 12) break;
    use = keep;
  }
  const pl = planeOf(q);
  const C = S.cams.filter(Boolean).map(center);
  const cMean = scale3(C.reduce((a, b) => add3(a, b), [0, 0, 0]), 1 / C.length);
  if (dot3(pl.n, cMean) + pl.d < 0) { pl.n = scale3(pl.n, -1); pl.d = -pl.d; }
  const ids = new Set(use.map((u) => u.tr));
  return { ...plane, n: pl.n, d: pl.d, inliers: plane.inliers.filter((ti) => ids.has(S.tracks[ti])), refined: { tracks: use.length, from: plane.inliers.length, tiltChangeDeg: Math.acos(Math.min(1, Math.abs(dot3(pl.n, plane.n)))) * DEG } };
}

/** World frame on the floor: Y up (plane normal), origin on the floor, scale = P.cameraHeight / first camera height. */
function floorFrame(sol, P) {
  const { S, plane } = sol;
  const fRef = sol.regKf.slice().sort((a, b) => a - b)[0];
  const cam = S.cams[fRef];
  const C = center(cam);
  const n = plane.n; const h = dot3(n, C) + plane.d;
  // origin: the floor inliers' centroid, on the plane
  let c = [0, 0, 0];
  for (const ti of plane.inliers) c = add3(c, S.tracks[ti].X);
  c = scale3(c, 1 / plane.inliers.length);
  c = sub3(c, scale3(n, dot3(n, c) + plane.d));
  const right = [cam.R[0], cam.R[1], cam.R[2]];          // camera x axis in world
  const xAxis = unit3(sub3(right, scale3(n, dot3(right, n))));
  const yAxis = n;
  const zAxis = cross3(xAxis, yAxis);
  const s = P.cameraHeight / Math.max(1e-9, h);
  // world_floor = s * A (X - c), A rows = axes
  const A = Float64Array.of(...xAxis, ...yAxis, ...zAxis);
  return { A, c, s, h, refFrame: fRef };
}
const toFloor = (fl, X) => scale3(mv33(fl.A, sub3(X, fl.c)), fl.s);
const fromFloor = (fl, Y) => add3(mtv33(fl.A, scale3(Y, 1 / fl.s)), fl.c);

/** A camera in the floor world, as three.js wants it: position, rotation (camera -> world) for a camera
 *  that looks down -Z with +Y up. OpenCV camera axes (x right, y down, z forward) = three's diag(1,-1,-1). */
function cameraInFloor(fl, cam) {
  const C = toFloor(fl, center(cam));
  // world_floor -> cam (OpenCV): R_f = R A^T ; cam -> world_floor (three): (diag(1,-1,-1) R_f)^T
  const Rf = mul33(cam.R, T33(fl.A));
  const Rthree = T33(mul33(Float64Array.of(1, 0, 0, 0, -1, 0, 0, 0, -1), Rf));
  return { position: C, R: Rthree };
}

// ── Measurements ───────────────────────────────────────────────────────────────────────────
function reprojStats(sol) {
  const { S, K } = sol;
  const errs = []; let rejected = 0; let total = 0;
  for (const tr of S.tracks) {
    if (!tr.X || tr.held) continue;
    for (let k = 0; k < tr.n; k += 1) {
      const cam = S.cams[tr.f0 + k]; if (!cam) continue;
      total += 1;
      if (tr.bad[k]) { rejected += 1; continue; }
      const p = projectPx(K, cam.R, cam.t, tr.X);
      if (p) errs.push(Math.hypot(p[0] - tr.x[k], p[1] - tr.y[k]));
    }
  }
  return { n: errs.length, mean: meanOf(errs), median: quantile(errs, 0.5), p95: quantile(errs, 0.95), rejectedFrac: total ? rejected / total : 0, points: S.tracks.filter((t) => t.X && !t.held).length };
}

/** Held-out tracks: (a) triangulated from all their frames, (b) from the first 40%, judged on the rest. */
function heldOutStats(sol) {
  const { S, K, P } = sol;
  const fit = []; const pred = []; let nFit = 0; let nPred = 0; const grossFit = []; const grossPred = [];
  for (const tr of S.tracks) {
    if (!tr.held) continue;
    const obs = [];
    for (let k = 0; k < tr.n; k += 1) { const cam = S.cams[tr.f0 + k]; if (cam) obs.push({ R: cam.R, t: cam.t, x: tr.x[k], y: tr.y[k], k }); }
    if (obs.length < 8) continue;
    const tri = (list) => {
      const a = list[0]; const b = list[list.length - 1];
      const ang = rayAngleDeg(K, a, b, [a.x, a.y], [b.x, b.y]);
      if (ang < P.minTriAngleDeg) return null;
      let X = triangulateDLT(list.map((o) => Pmat(o.R, o.t)), list.map((o) => normalize(K, o.x, o.y)));
      if (!X) return null;
      return refinePoint(K, X, list, 8, P.huberPx);
    };
    const Xa = tri(obs);
    if (Xa) {
      nFit += 1;
      const e = obs.map((o) => { const p = projectPx(K, o.R, o.t, Xa); return p ? Math.hypot(p[0] - o.x, p[1] - o.y) : 1e3; });
      const med = quantile(e, 0.5);
      (med > 4 ? grossFit : fit).push(...e);
    }
    const cut = Math.max(3, Math.floor(obs.length * 0.4));
    const Xb = tri(obs.slice(0, cut));
    if (Xb) {
      nPred += 1;
      const e = obs.slice(cut).map((o) => { const p = projectPx(K, o.R, o.t, Xb); return p ? Math.hypot(p[0] - o.x, p[1] - o.y) : 1e3; });
      const med = quantile(e, 0.5);
      (med > 8 ? grossPred : pred).push(...e);
    }
  }
  return {
    tracksFit: nFit, fitMean: meanOf(fit), fitP95: quantile(fit, 0.95), fitGrossTracksObs: grossFit.length,
    tracksPred: nPred, predMean: meanOf(pred), predP95: quantile(pred, 0.95), predGrossTracksObs: grossPred.length,
  };
}

/** A local homography from >= 4 point pairs (normalized DLT), and its application. */
function homography(a, b) {
  const n = a.length; if (n < 4) return null;
  const norm = (pts) => {
    let mx = 0; let my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= n; my /= n;
    let d = 0; for (const p of pts) d += Math.hypot(p[0] - mx, p[1] - my); d = d / n || 1;
    const s = Math.SQRT2 / d; return { mx, my, s };
  };
  const na = norm(a); const nb = norm(b);
  const AtA = new Float64Array(81);
  const row = new Float64Array(9);
  for (let i = 0; i < n; i += 1) {
    const x = (a[i][0] - na.mx) * na.s; const y = (a[i][1] - na.my) * na.s;
    const u = (b[i][0] - nb.mx) * nb.s; const v = (b[i][1] - nb.my) * nb.s;
    for (const r of [[-x, -y, -1, 0, 0, 0, u * x, u * y, u], [0, 0, 0, -x, -y, -1, v * x, v * y, v]]) {
      for (let p = 0; p < 9; p += 1) row[p] = r[p];
      for (let p = 0; p < 9; p += 1) for (let q = 0; q < 9; q += 1) AtA[p * 9 + q] += row[p] * row[q];
    }
  }
  const h = eigSym(AtA, 9).vectors[0];
  return (x, y) => {
    const X = (x - na.mx) * na.s; const Y = (y - na.my) * na.s;
    const w = h[6] * X + h[7] * Y + h[8];
    const U = (h[0] * X + h[1] * Y + h[2]) / w; const V = (h[3] * X + h[4] * Y + h[5]) / w;
    return [U / nb.s + nb.mx, V / nb.s + nb.my];
  };
}

/** Ray through pixel (px, py) of frame f, hit with the floor plane: a 3D point in solver world. */
function floorHit(sol, f, px, py) {
  const { S, K, plane } = sol; const cam = S.cams[f]; if (!cam) return null;
  const n = normalize(K, px, py);
  const dir = mtv33(cam.R, [n[0], n[1], 1]); const C = center(cam);
  const den = dot3(plane.n, dir); if (Math.abs(den) < 1e-12) return null;
  const s = -(dot3(plane.n, C) + plane.d) / den; if (s <= 0) return null;
  return add3(C, scale3(dir, s));
}

/**
 * Stick test. Markers are placed on the solved floor at floor-track pixels of the reference frame; through
 * the clip each marker's solved projection is compared with where the floor texture around it actually went
 * (a homography of the nearby floor tracks, re-anchored when they die). Returns per-marker drift series.
 */
function stickTest(sol, opts = {}) {
  const { S, K, plane } = sol;
  if (!plane) return null;
  const radius = (opts.radiusFrac || 0.14) * S.W;
  const floorSet = new Set(plane.members || plane.inliers);
  const isFloor = (ti) => floorSet.has(ti);
  // the reference frame: the keyframe that sees the most floor
  let ref = opts.refFrame;
  if (ref === undefined) {
    let best = -1;
    for (const f of sol.regKf) { const c = S.byFrame[f].filter(isFloor).length; if (c > best) { best = c; ref = f; } }
  }
  const nMarkers = opts.markers || 5;
  // candidate marker pixels: floor tracks visible at ref, spread out
  const cands = [];
  for (const ti of S.byFrame[ref]) if (isFloor(ti)) { const tr = S.tracks[ti]; const k = ref - tr.f0; cands.push([tr.x[k], tr.y[k]]); }
  if (cands.length < 6) return null;
  cands.sort((a, b) => a[1] - b[1]);
  const markersPx = [];
  for (let m = 0; m < nMarkers; m += 1) {
    const c = cands[Math.floor(((m + 0.5) / nMarkers) * cands.length)];
    markersPx.push([c[0] + 3.5, c[1] + 2.5]);       // between features, not on one
  }
  const results = [];
  const pick = (anchor, pos, f) => {
    const pts = [];
    for (const ti of S.byFrame[anchor]) {
      if (!isFloor(ti)) continue;
      const kf = obsAt(S.tracks[ti], f);
      if (kf < 0 || S.tracks[ti].bad[kf]) continue;
      const tr = S.tracks[ti]; const k = anchor - tr.f0;
      if (tr.bad[k]) continue;
      const d = Math.hypot(tr.x[k] - pos[0], tr.y[k] - pos[1]);
      if (d < radius) pts.push([d, ti]);
    }
    pts.sort((x, y) => x[0] - y[0]);
    // up to 24 nearest, but they must SURROUND the marker (three of four quadrants): a homography
    // extrapolated from one side is noise, not a measurement
    const sel = pts.slice(0, 24).map((q) => q[1]);
    const quad = new Set(sel.map((ti) => { const tr = S.tracks[ti]; const k = anchor - tr.f0; return (tr.x[k] > pos[0] ? 1 : 0) + (tr.y[k] > pos[1] ? 2 : 0); }));
    return quad.size >= 3 ? sel : [];
  };
  const MIN_NBR = 10;
  for (const mp of markersPx) {
    const Xm = floorHit(sol, ref, mp[0], mp[1]);
    if (!Xm) continue;
    const series = new Array(S.F).fill(null);
    const realPath = new Array(S.F).fill(null);
    series[ref] = 0; realPath[ref] = mp;
    let reanchors = 0;
    for (const dir of [1, -1]) {
      let anchor = ref; let anchorPos = mp; let prevReal = mp;
      let nbr = null;
      for (let f = ref + dir; f >= 0 && f < S.F; f += dir) {
        const cam = S.cams[f]; if (!cam) break;
        const pred = projectPx(K, cam.R, cam.t, Xm); if (!pred) break;
        if (pred[0] < 0 || pred[0] > S.W || pred[1] < 0 || pred[1] > S.H) break;
        if (nbr) nbr = nbr.filter((ti) => { const k = obsAt(S.tracks[ti], f); return k >= 0 && !S.tracks[ti].bad[k]; });
        if (!nbr || nbr.length < MIN_NBR) {
          // the texture around the marker changed: measure on from the previous frame's real position
          anchor = f - dir; anchorPos = prevReal; nbr = pick(anchor, anchorPos, f);
          if (anchor !== ref) reanchors += 1;
          if (nbr.length < MIN_NBR) break;
        }
        const a = nbr.map((ti) => { const tr = S.tracks[ti]; const k = anchor - tr.f0; return [tr.x[k], tr.y[k]]; });
        const b = nbr.map((ti) => { const tr = S.tracks[ti]; const k = f - tr.f0; return [tr.x[k], tr.y[k]]; });
        let Hm = homography(a, b); if (!Hm) break;
        // one robust pass: neighbours the local homography cannot explain (a drifting track) leave
        const res = a.map((p, i) => { const q = Hm(p[0], p[1]); return Math.hypot(q[0] - b[i][0], q[1] - b[i][1]); });
        const keep = res.map((e, i) => (e < Math.max(1.5, 3 * quantile(res, 0.5)) ? i : -1)).filter((i) => i >= 0);
        if (keep.length >= MIN_NBR - 2 && keep.length < a.length) {
          const Hk = homography(keep.map((i) => a[i]), keep.map((i) => b[i]));
          if (Hk) { Hm = Hk; nbr = keep.map((i) => nbr[i]); }
        }
        const real = Hm(anchorPos[0], anchorPos[1]);
        series[f] = Math.hypot(pred[0] - real[0], pred[1] - real[1]);
        realPath[f] = real; prevReal = real;
        if (opts.debug) opts.debug.push({ f, anchor, n: nbr.length, drift: series[f], tags: nbr.map((ti) => S.tracks[ti].tag).join(','), resid: quantile(a.map((p, i) => { const q = Hm(p[0], p[1]); return Math.hypot(q[0] - b[i][0], q[1] - b[i][1]); }), 0.5), pred, real });
      }
    }
    const vals = series.filter((v) => v !== null && Number.isFinite(v));
    // frame-to-frame jitter: change of the drift between consecutive frames
    const jit = [];
    for (let f = 1; f < S.F; f += 1) if (series[f] !== null && series[f - 1] !== null) jit.push(Math.abs(series[f] - series[f - 1]));
    results.push({ px: mp, X: Xm, series, realPath, reanchors, frames: vals.length, mean: meanOf(vals), p95: quantile(vals, 0.95), max: vals.length ? Math.max(...vals) : NaN, jitter: meanOf(jit) });
  }
  const all = results.flatMap((r) => r.series.filter((v) => v !== null && Number.isFinite(v)));
  return { markers: results, mean: meanOf(all), p95: quantile(all, 0.95), max: all.length ? Math.max(...all) : NaN, jitter: meanOf(results.map((r) => r.jitter).filter(Number.isFinite)), refFrame: ref };
}

/** Against ground truth (synthetic): gt = { cams: [{R, t}], f, plane: {n, d} } in the same pixel space. */
function compareGT(sol, gt, markersPx, refFrame) {
  const { S, K } = sol;
  const A = []; const B = []; const frames = [];
  for (let f = 0; f < S.F; f += 1) if (S.cams[f] && gt.cams[f]) { A.push(center(S.cams[f])); B.push(center(gt.cams[f])); frames.push(f); }
  // Align by the 3D points when the truth knows them (a straight walk leaves the roll about its own line
  // free if only camera centres are matched); camera centres otherwise.
  const PA = []; const PB = [];
  if (gt.points) {
    for (const tr of S.tracks) {
      if (!tr.X || tr.held || tr.point === undefined || ['mover', 'drift', 'jump'].includes(tr.tag)) continue;
      PA.push(tr.X); PB.push(gt.points[tr.point]);
    }
  }
  // trimmed: a drifted track's first observation is not where its solved point is, so the worst residuals
  // are dropped and the similarity refitted (an evaluation detail; the solve never sees any of this)
  let sim = PA.length >= 20 ? umeyama(PA, PB, true) : umeyama(A, B, true);
  if (PA.length >= 20) {
    let ia = PA; let ib = PB;
    for (let round = 0; round < 4; round += 1) {
      const res = ia.map((X, i) => norm3(sub3(add3(scale3(mv33(sim.R, X), sim.s), sim.t), ib[i])));
      const thr = 2.5 * quantile(res, 0.5);
      const keep = res.map((e, i) => (e <= thr ? i : -1)).filter((i) => i >= 0);
      if (keep.length < 20 || keep.length === ia.length) break;
      ia = keep.map((i) => ia[i]); ib = keep.map((i) => ib[i]);
      sim = umeyama(ia, ib, true);
    }
  }
  let path = 0; for (let i = 1; i < B.length; i += 1) path += norm3(sub3(B[i], B[i - 1]));
  const rotErr = []; const posErr = [];
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const Rs = mul33(S.cams[f].R, T33(sim.R));          // solved camera rotation expressed in GT world
    rotErr.push(rotAngleDeg(mul33(Rs, T33(gt.cams[f].R))));
    posErr.push(norm3(sub3(add3(scale3(mv33(sim.R, A[i]), sim.s), sim.t), B[i])));
  }
  const out = {
    frames: frames.length, rotMeanDeg: meanOf(rotErr), rotMaxDeg: Math.max(...rotErr),
    posMeanPct: (100 * meanOf(posErr)) / path, posMaxPct: (100 * Math.max(...posErr)) / path, pathLen: path,
    focalErrPct: (100 * (K.f - gt.f)) / gt.f, fSolved: K.f, fTrue: gt.f,
  };
  if (sol.plane && gt.plane) {
    const n = unit3(mv33(sim.R, sol.plane.n));
    out.planeAngleDeg = Math.acos(Math.min(1, Math.abs(dot3(n, gt.plane.n)))) * DEG;
    // height error of the cameras over the floor, relative to the true height
    const hs = []; for (let i = 0; i < frames.length; i += 1) {
      const hSol = (dot3(sol.plane.n, A[i]) + sol.plane.d) * sim.s; const hTrue = dot3(gt.plane.n, B[i]) + gt.plane.d;
      hs.push(Math.abs(hSol - hTrue) / Math.abs(hTrue));
    }
    out.planeHeightErrPct = 100 * meanOf(hs);
  }
  // exact stick: markers placed on the solved floor at the ref frame vs the same pixel on the true floor
  if (markersPx && sol.plane) {
    const ref = refFrame ?? sol.floor.refFrame; const gc = gt.cams[ref];
    const drift = [];
    for (const mp of markersPx) {
      const Xs = floorHit(sol, ref, mp[0], mp[1]); if (!Xs) continue;
      const n = [(mp[0] - gt.cx) / gt.f, (mp[1] - gt.cy) / gt.f];
      const dir = mtv33(gc.R, [n[0], n[1], 1]); const C = center(gc);
      const s = -(dot3(gt.plane.n, C) + gt.plane.d) / dot3(gt.plane.n, dir);
      const Xt = add3(C, scale3(dir, s));
      for (const f of frames) {
        const p = projectPx(K, S.cams[f].R, S.cams[f].t, Xs);
        const q = projectPx({ f: gt.f, cx: gt.cx, cy: gt.cy, k1: 0 }, gt.cams[f].R, gt.cams[f].t, Xt);
        if (!p || !q) continue;
        if (q[0] < 0 || q[0] > S.W || q[1] < 0 || q[1] > S.H) continue;
        drift.push(Math.hypot(p[0] - q[0], p[1] - q[1]));
      }
    }
    out.stickTrueMean = meanOf(drift); out.stickTrueP95 = quantile(drift, 0.95); out.stickTrueMax = drift.length ? Math.max(...drift) : NaN;
  }
  out.align = sim;
  return out;
}

const CV_TO_THREE_CAM = [1, 0, 0, 0, -1, 0, 0, 0, -1];

/**
 * Align solved SfM cameras onto an authored 3D camera prior (in editor world px)
 * via Sim(3) Procrustes/Umeyama and smoothly bridge any unsolved / motion-blur
 * gap frames using prior-guided residual interpolation.
 */
function alignAndBridgeWithPrior(sol, prior, { width = null, compWidth = null } = {}) {
  const S = sol?.S;
  const K = sol?.K;
  const F = S?.F || 0;
  const priorCams = prior?.cameras || [];
  if (!S || !K || !F || !priorCams.length) return null;

  const solCenters = [];
  const priorCenters = [];
  const solRots = [];
  const priorRots = [];
  const solvedFrames = [];

  for (let f = 0; f < F; f += 1) {
    const cam = S.cams[f];
    const pc = priorCams[f];
    if (!cam || !pc) continue;
    const Rs = mul33(T33(cam.R), CV_TO_THREE_CAM);
    const cs = center(cam);
    solCenters.push(cs);
    priorCenters.push(pc.position);
    solRots.push(Rs);
    priorRots.push(pc.R);
    solvedFrames.push(f);
  }
  if (!solvedFrames.length) return null;

  // Mean relative world rotation solving Wahba's problem min ||R_align R_sol - R_prior||^2
  // via SVD polar projection (`nearestRotation`). Handles general 3D trajectories,
  // 2D planar arcs, 1D linear dollies, and pure stationary tripod pans with zero ambiguity.
  const rotSum = new Float64Array(9);
  for (let i = 0; i < solvedFrames.length; i += 1) {
    const dR = mul33(priorRots[i], T33(solRots[i]));
    for (let k = 0; k < 9; k += 1) rotSum[k] += dR[k];
  }
  const RAlign = nearestRotation(rotSum);
  let scale = 1;
  const meanA = [0, 0, 0];
  const meanB = [0, 0, 0];
  for (let i = 0; i < solvedFrames.length; i += 1) {
    for (let k = 0; k < 3; k += 1) {
      meanA[k] += solCenters[i][k] / solvedFrames.length;
      meanB[k] += priorCenters[i][k] / solvedFrames.length;
    }
  }
  let num = 0;
  let den = 0;
  for (let i = 0; i < solvedFrames.length; i += 1) {
    const ra = mv33(RAlign, sub3(solCenters[i], meanA));
    const b = sub3(priorCenters[i], meanB);
    num += dot3(ra, b);
    den += dot3(ra, ra);
  }
  if (den > 1e-8 && num > 0) scale = num / den;
  const tAlign = sub3(meanB, scale3(mv33(RAlign, meanA), scale));

  const wAnalysis = width || S.W;
  const wTarget = compWidth || prior.compWidth || wAnalysis;
  const fComp = K.f * (wTarget / Math.max(1, wAnalysis));

  const aligned = new Array(F).fill(null);
  for (let i = 0; i < solvedFrames.length; i += 1) {
    const f = solvedFrames[i];
    aligned[f] = {
      position: add3(scale3(mv33(RAlign, solCenters[i]), scale), tAlign),
      R: nearestRotation(mul33(RAlign, solRots[i])),
      f: fComp,
      bridged: false,
    };
  }

  let bridgedCount = 0;
  for (let f = 0; f < F; f += 1) {
    if (aligned[f]) continue;
    let f0 = null;
    let f1 = null;
    for (let j = f - 1; j >= 0; j -= 1) { if (aligned[j]) { f0 = j; break; } }
    for (let j = f + 1; j < F; j += 1) { if (aligned[j]) { f1 = j; break; } }
    if (f0 === null && f1 === null) continue;
    bridgedCount += 1;
    const pcF = priorCams[f];
    if (f0 !== null && f1 !== null) {
      const u = (f - f0) / (f1 - f0);
      const pc0 = priorCams[f0];
      const pc1 = priorCams[f1];
      if (pcF && pc0 && pc1) {
        const err0 = sub3(aligned[f0].position, pc0.position);
        const err1 = sub3(aligned[f1].position, pc1.position);
        const pos = add3(pcF.position, add3(scale3(err0, 1 - u), scale3(err1, u)));
        const dR0 = mul33(aligned[f0].R, T33(pc0.R));
        const dR1 = mul33(aligned[f1].R, T33(pc1.R));
        const R = nearestRotation(mul33(slerpR(dR0, dR1, u), pcF.R));
        aligned[f] = { position: pos, R, f: fComp, bridged: true };
      } else {
        const pos = add3(scale3(aligned[f0].position, 1 - u), scale3(aligned[f1].position, u));
        const R = slerpR(aligned[f0].R, aligned[f1].R, u);
        aligned[f] = { position: pos, R, f: fComp, bridged: true };
      }
    } else {
      const anc = f0 !== null ? f0 : f1;
      const pcAnc = priorCams[anc];
      if (pcF && pcAnc) {
        const deltaPos = sub3(pcF.position, pcAnc.position);
        const dR = mul33(aligned[anc].R, T33(pcAnc.R));
        aligned[f] = {
          position: add3(aligned[anc].position, deltaPos),
          R: nearestRotation(mul33(dR, pcF.R)),
          f: fComp,
          bridged: true,
        };
      } else {
        aligned[f] = { position: [...aligned[anc].position], R: Array.from(aligned[anc].R), f: fComp, bridged: true };
      }
    }
  }

  const rep = reprojStats(sol);
  return {
    cameras: aligned,
    rmsPx: (Number.isFinite(rep.mean) ? rep.mean : 0) * (wTarget / Math.max(1, wAnalysis)),
    inliers: rep.points || solvedFrames.length,
    alignedCount: solvedFrames.length,
    bridgedCount,
    scale,
    R: Array.from(RAlign),
    t: tAlign,
  };
}

export {
  DEFAULTS as SFM_DEFAULTS, solve, prepare, pickKeyframes, twoView, bundleAdjust, registerFrame, refinePose, refinePoint,
  projectPx, normalize, center, findFloor, floorFrame, toFloor, fromFloor, cameraInFloor, floorHit,
  reprojStats, heldOutStats, stickTest, compareGT, homography, pointInPoly, refinePlane,
  alignAndBridgeWithPrior,
};
