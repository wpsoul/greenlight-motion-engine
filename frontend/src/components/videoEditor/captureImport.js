/*
 * GreenLight Capture — a take filmed with the iPhone app (.glcap: capture-ios/GLCAP_FORMAT.md) as the editor needs it.
 *
 * The phone gives the camera of every frame (ARKit), so nothing is solved from scratch; but three things decide whether a layer
 * laid into the shot sticks to the millimetre (measured on real takes, PLANS/IPHONE_CAPTURE_PLAN.md, 2026-11-27):
 *
 *   refineCapture   the phone's poses refined against the footage's own feature tracks, and the lens's one radial term found
 *                   (the pinhole lens ARKit reports misses ~30 px at the edge of a 1080×1920 picture). The editor's solver blocks
 *                   (vfxSfm.js), started from the phone's poses and laid back onto the phone's metres. The focal length is
 *                   never freed: with it free the adjustment runs off (−18 % on the first real take).
 *   surfaceAround   the surface right where something is placed: a plane fitted to the refined 3D points near that spot.
 *                   ARKit's plane anchor is level and was 1–3 cm under a real desk; one plane for the whole desk was ±4 mm
 *                   off locally (points on objects skew it). 1 px ≈ 0.4 mm at half a metre.
 *   captureResult   the camera in the shape the editor's own solve has (vfxCamera.js compactOf), with that surface turned into
 *                   the editor's floor, so cameraLayerKeys / placeOnFloor / applyVfx work unchanged (one surface: a 3D object
 *                   standing on it).
 *   worldSpec       where that one world's origin is and how many editor px a metre gets, from the take alone (worked out
 *                   once at import and kept with it: every later placement lands in the same world);
 *   captureWorld    ONE world for the whole take (level, as the phone's gravity; the origin at an anchor point), so one Camera
 *                   layer serves every layer laid into the shot;
 *   pickSurface     the surface under a pixel of a frame (a person's click, an agent's pick): any orientation — a desk, a
 *                   floor, a wall;
 *   layerOnSurface  an ordinary layer's place and turn (panX/Y/Z, rotateX/Y/Z) so it lies flat on that surface at that spot.
 *
 * The footage is straightened once at import by `lens` (the radial term, the principal point to the middle, zoomed just enough
 * to stay inside): after that the camera is a plain pinhole, which is what every layer and the Camera layer assume.
 *
 * Plain JS, no DOM: it runs in the tracker's worker, in the app, in node tests and in the test tools (tests/iphone-capture/).
 * Conventions. The take: `pose` camera-to-world, column-major, ARKit (camera looks down −Z, +Y up), in the STORED (sensor)
 * picture; `meta.video.rotation` turns it upright. The solver: x_cam = R·X + t, row-major R, the camera looks down +Z, y down.
 */
import { prepare, bundleAdjust, refinePose, refinePoint, projectPx, normalize, SFM_DEFAULTS } from './vfxSfm.js';
import { triangulateDLT, Pmat, nearestRotation, rng, fitPlane } from './vfxMath.js';
import { quaternionFromRotation, rotationFromQuaternion, eulerXYZFromRotation, editorFrame, WORLD_PX_PER_M } from './vfxCamera.js';

const mm = (A, B) => { const C = new Float64Array(9); for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) C[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]; return C; };
const tr3 = (A) => Float64Array.of(A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]);
const mv = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
const FLIP = Float64Array.of(1, 0, 0, 0, -1, 0, 0, 0, -1);   // ARKit / three camera (y up, looks down −Z) ↔ the solver's (y down, +Z)

/** The camera's centre in the world, for a solver camera { R, t }. */
export const cameraCentre = (c) => mv(tr3(c.R), c.t).map((v) => -v);

/** The turn about the view axis that makes the stored picture upright (rotation: clockwise degrees). */
const uprightTurn = (rotation) => { const a = (rotation * Math.PI) / 180; return Float64Array.of(Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1); };

/** The take's lens in the upright picture at `width` px wide: { f, cx, cy, k1: 0 }, the upright size and px scale. */
export function captureLens(frames, meta, width = null) {
  const rot = meta.video.rotation || 0;
  const Ws = meta.video.width; const Hs = meta.video.height;
  const upright = rot % 180 === 0 ? { W: Ws, H: Hs } : { W: Hs, H: Ws };
  const s = (width || upright.W) / upright.W;
  const [fx, fy, cx, cy] = frames[0].K;
  const [cxu, cyu] = rot === 90 ? [Hs - cy, cx] : rot === 180 ? [Ws - cx, Hs - cy] : rot === 270 ? [cy, Ws - cx] : [cx, cy];
  return { K: { f: ((fx + fy) / 2) * s, cx: cxu * s, cy: cyu * s, k1: 0 }, s, upright, rotation: rot };
}

/** The phone's camera of one frame as a solver camera of the UPRIGHT picture: { R, t }. */
export function phoneCamera(frame, rotation = 0) {
  const p = frame.pose;
  const Rs = Float64Array.of(p[0], p[4], p[8], p[1], p[5], p[9], p[2], p[6], p[10]);      // sensor camera → world
  const R = mm(FLIP, tr3(mm(Rs, uprightTurn(rotation))));
  return { R, t: mv(R, [p[12], p[13], p[14]]).map((v) => -v) };
}

/** A solver camera back to the take's `pose` (16 numbers, column-major, sensor picture). */
export function poseOfCamera(cam, rotation = 0) {
  const Rs = mm(mm(tr3(cam.R), FLIP), tr3(uprightTurn(rotation)));
  const C = cameraCentre(cam);
  return [Rs[0], Rs[3], Rs[6], 0, Rs[1], Rs[4], Rs[7], 0, Rs[2], Rs[5], Rs[8], 0, C[0], C[1], C[2], 1];
}

function triangulate(tr, cams, K, step = 2) {
  const use = [];
  for (let k = 0; k < tr.n; k += step) if (!tr.bad[k]) use.push(k);
  if (use.length < 4) return null;
  const obs = use.map((k) => ({ R: cams[tr.f0 + k].R, t: cams[tr.f0 + k].t, x: tr.x[k], y: tr.y[k] }));
  // the first and last rays must open at least 2°: a point seen from one place has no depth
  const ray = (o) => { const [u, v] = normalize(K, o.x, o.y); const d = mv(tr3(o.R), [u, v, 1]); const n = Math.hypot(...d); return d.map((c) => c / n); };
  const a = ray(obs[0]); const b = ray(obs[obs.length - 1]);
  if ((Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI < 2) return null;
  const X = triangulateDLT(obs.map((o) => Pmat(o.R, o.t)), obs.map((o) => normalize(K, o.x, o.y)));
  return X ? refinePoint(K, X, obs, 8, 1.5) || null : null;
}

function residuals(tracks, cams, K, pick) {
  const out = [];
  for (const tr of tracks) {
    if (!pick(tr) || !tr.X) continue;
    for (let k = 0; k < tr.n; k += 1) {
      if (tr.bad[k]) continue;
      const c = cams[tr.f0 + k];
      const p = projectPx(K, c.R, c.t, tr.X);
      if (p) out.push(Math.hypot(p[0] - tr.x[k], p[1] - tr.y[k]));
    }
  }
  return out;
}
const summary = (e) => {
  if (!e.length) return { n: 0, median: NaN, p90: NaN, under1: NaN };
  const b = Float64Array.from(e).sort();
  return { n: b.length, median: b[b.length >> 1], p90: b[Math.min(b.length - 1, Math.floor(0.9 * b.length))], under1: e.filter((v) => v < 1).length / e.length };
};

/**
 * Refine a take's cameras against the footage. `tracks`: { width, height, frames, tracks: [{ id, f0, xs, ys }] } in px of the
 * UPRIGHT picture at `tracks.width` (the editor's tracker). Returns
 *   { cameras: [{ R, t }] per frame (solver cameras, the phone's world and metres), K: { f, cx, cy, k1 } (the lens as seen),
 *     lens: { k1, f, cx, cy, zoom, width, height } (what straightens the footage; null with no radial term),
 *     pinhole: { f, cx, cy } (the straightened picture's lens, at tracks.width), points: [{ X, seen }] (refined 3D points),
 *     stats: { heldBefore, heldAfter (a tenth of the tracks, kept out of everything: the honest before / after), scale,
 *              movedMm, turnedDeg (how far the path left the phone's), frames, tracks } }.
 * `radial: false` keeps the phone's pinhole lens (poses only); `radialFixed: k1` keeps a radial term already known.
 */
export function refineCapture({ frames, meta, tracks }, { keyframeEvery = 6, radial = true, radialFixed = null, seed = 1 } = {}) {
  const { K, rotation } = captureLens(frames, meta, tracks.width);
  if (Number.isFinite(radialFixed)) { K.k1 = radialFixed; radial = false; }      // a known radial term (a lens measured before): kept
  const f0 = K.f;
  const F = Math.min(frames.length, tracks.frames);
  const P = { ...SFM_DEFAULTS, minTrackLen: 10, heldOutFraction: 0.1, seed };
  const S = prepare({ width: tracks.width, height: tracks.height, frames: F, tracks: tracks.tracks.filter((t) => t.f0 + t.xs.length <= F) }, P);
  const phone = Array.from({ length: F }, (_, i) => phoneCamera(frames[i], rotation));
  S.cams = phone.map((c) => ({ R: Float64Array.from(c.R), t: c.t.slice() }));

  for (const tr of S.tracks) tr.X = triangulate(tr, S.cams, K);
  const heldBefore = summary(residuals(S.tracks, S.cams, K, (t) => t.held));
  // a gross outlier is no part of the still scene (a reflection, something moving); never judged on the held-out tracks,
  // so before and after are counted on the same observations
  const dropOver = (px) => {
    for (const tr of S.tracks) {
      if (!tr.X || tr.held) continue;
      for (let k = 0; k < tr.n; k += 1) {
        if (tr.bad[k]) continue;
        const c = S.cams[tr.f0 + k];
        const p = projectPx(K, c.R, c.t, tr.X);
        if (!p || Math.hypot(p[0] - tr.x[k], p[1] - tr.y[k]) > px) tr.bad[k] = 1;
      }
    }
  };
  const poseAll = (skip = null) => {
    for (let f = 0; f < F; f += 1) {
      if (skip && skip.has(f)) continue;
      const X3 = []; const x2 = [];
      for (const ti of S.byFrame[f]) { const tr = S.tracks[ti]; const k = f - tr.f0; if (tr.X && !tr.held && !tr.bad[k]) { X3.push(tr.X); x2.push([tr.x[k], tr.y[k]]); } }
      if (X3.length >= 30) { const c = refinePose(K, S.cams[f], X3, x2, 12, 1.5); if (c) S.cams[f] = { R: c.R, t: c.t }; }
    }
  };
  dropOver(12);
  const kf = []; for (let f = 0; f < F; f += keyframeEvery) kf.push(f); if (kf[kf.length - 1] !== F - 1) kf.push(F - 1);
  const kfSet = new Set(kf);
  for (const [round, thr] of [[0, 4], [1, 3]]) {
    bundleAdjust(S, K, kf, new Set(kf.slice(1)), { iters: 25, huber: 1.5, optF: false, optK1: radial && round === 1 });
    poseAll(kfSet);
    dropOver(thr);
  }
  for (let round = 0; round < 2; round += 1) {
    for (const tr of S.tracks) { if (tr.held) continue; const X = triangulate(tr, S.cams, K, 1); if (X) tr.X = X; }
    poseAll();
  }
  // Back onto the phone's world and metres. The TURN comes from the cameras' orientations (the phone knows gravity and heading
  // to a fraction of a degree), averaged over the take; only the scale and the shift come from the camera centres. A similarity
  // fitted to the centres alone is wrong by degrees: a hand-held arc lies nearly in one plane, and millimetres of pose noise
  // tilt that plane (5.9° on the synthetic take of the test, 1.1° on the first real one: the surfaces came out centimetres off).
  const A = S.cams.map(cameraCentre);
  const B = phone.map(cameraCentre);
  const G = new Float64Array(9);                                // X_phone = G · X_refined: for one camera R_refined = R_phone · G
  for (let i = 0; i < F; i += 1) { const Gi = mm(tr3(phone[i].R), S.cams[i].R); for (let k = 0; k < 9; k += 1) G[k] += Gi[k]; }
  const Rsim = nearestRotation(G);
  const ma = [0, 0, 0]; const mb = [0, 0, 0];
  for (let i = 0; i < F; i += 1) for (let k = 0; k < 3; k += 1) { ma[k] += A[i][k] / F; mb[k] += B[i][k] / F; }
  let num = 0; let den = 0;
  for (let i = 0; i < F; i += 1) {
    const a = mv(Rsim, [A[i][0] - ma[0], A[i][1] - ma[1], A[i][2] - ma[2]]);
    num += a[0] * (B[i][0] - mb[0]) + a[1] * (B[i][1] - mb[1]) + a[2] * (B[i][2] - mb[2]);
    den += a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
  }
  const sc = den > 0 ? num / den : 1;
  const rma = mv(Rsim, ma);
  const sim = { s: sc, R: Rsim, t: [mb[0] - sc * rma[0], mb[1] - sc * rma[1], mb[2] - sc * rma[2]] };
  const toPhone = (X) => { const v = mv(sim.R, X); return [sim.s * v[0] + sim.t[0], sim.s * v[1] + sim.t[1], sim.s * v[2] + sim.t[2]]; };
  const cameras = S.cams.map((c) => { const C = toPhone(cameraCentre(c)); const R = mm(c.R, tr3(sim.R)); return { R, t: mv(R, C).map((v) => -v) }; });
  for (const tr of S.tracks) if (tr.X && !tr.held) tr.X = toPhone(tr.X);
  for (const tr of S.tracks) if (tr.held) tr.X = triangulate(tr, cameras, K);
  const heldAfter = summary(residuals(S.tracks, cameras, K, (t) => t.held));
  const moved = cameras.map((c, i) => Math.hypot(...cameraCentre(c).map((v, k) => v - B[i][k])));
  const turned = cameras.map((c, i) => { const R = mm(c.R, tr3(phone[i].R)); return (Math.acos(Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2))) * 180) / Math.PI; });
  const med = (v) => Float64Array.from(v).sort()[v.length >> 1];

  // the straightened picture: zoomed just enough that it stays inside the footage (a positive term pulls the corners in)
  let zoom = 1;
  if (K.k1 > 0) {
    const hx = tracks.width / 2 + Math.abs(K.cx - tracks.width / 2); const hy = tracks.height / 2 + Math.abs(K.cy - tracks.height / 2);
    const fits = (z) => (1 + (K.k1 * (hx * hx + hy * hy)) / (z * z * K.f * K.f)) / z <= 1;
    let lo = 1; let hi = 1.5;
    for (let it = 0; it < 40; it += 1) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    zoom = hi * 1.003;
  }
  const lens = K.k1 ? { k1: K.k1, f: K.f, cx: K.cx, cy: K.cy, zoom, width: tracks.width, height: tracks.height } : null;
  const points = [];
  for (const tr of S.tracks) if (tr.X && !tr.held) points.push({ X: tr.X, seen: tr.n });
  return {
    cameras, K: { ...K }, lens,
    pinhole: lens ? { f: K.f * zoom, cx: tracks.width / 2, cy: tracks.height / 2 } : { f: K.f, cx: K.cx, cy: K.cy },
    points,
    stats: { heldBefore, heldAfter, scale: sim.s, movedMm: med(moved) * 1000, turnedDeg: med(turned), frames: F, tracks: S.tracks.length, focal: f0 },
  };
}

/**
 * The surface right where something is placed: a plane y = a·x + b·z + c fitted to the 3D points within `radius` (m) of the
 * spot [x, z] (RANSAC at `tol`, then least squares). What stands on the surface falls out as outliers. Returns
 * { a, b, c, tiltDeg, inliers, points, rmsMm } or null when there are too few points there (a plain surface, a short take).
 */
export function surfaceAround(points, [x, z], radius = 0.22, { tol = 0.002, seed = 3, minPoints = 60 } = {}) {
  const near = points.map((p) => p.X).filter((X) => Math.hypot(X[0] - x, X[2] - z) < radius);
  if (near.length < minPoints) return null;
  const rnd = rng(seed);
  let best = null;
  for (let it = 0; it < 3000; it += 1) {
    const p = near[Math.floor(rnd() * near.length)]; const q = near[Math.floor(rnd() * near.length)]; const r = near[Math.floor(rnd() * near.length)];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ln = Math.hypot(...n);
    if (ln < 1e-9) continue;
    n = n.map((c) => c / ln);
    if (Math.abs(n[1]) < 0.95) continue;                       // a level-ish surface (a wall is another fit)
    const inl = near.filter((X) => Math.abs((X[0] - p[0]) * n[0] + (X[1] - p[1]) * n[1] + (X[2] - p[2]) * n[2]) < tol);
    if (!best || inl.length > best.length) best = inl;
  }
  if (!best || best.length < Math.max(12, minPoints / 4)) return null;
  const M = new Float64Array(9); const B = [0, 0, 0];
  for (const X of best) { const row = [X[0], X[2], 1]; for (let i = 0; i < 3; i += 1) { B[i] += row[i] * X[1]; for (let j = 0; j < 3; j += 1) M[i * 3 + j] += row[i] * row[j]; } }
  const det = (A) => A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
  const D = det(M);
  if (Math.abs(D) < 1e-18) return null;
  const [a, b, c] = [0, 1, 2].map((col) => det(M.map((val, i) => (i % 3 === col ? B[Math.floor(i / 3)] : val))) / D);
  let sq = 0;
  for (const X of best) sq += (X[1] - (a * X[0] + b * X[2] + c)) ** 2;
  return { a, b, c, tiltDeg: (Math.atan(Math.hypot(a, b)) * 180) / Math.PI, inliers: best.length, points: near.length, rmsMm: Math.sqrt(sq / best.length) * 1000 };
}

/** The turn that takes a surface's normal to straight up, about nothing (a rotation), row-major. Asserted: with the axis's sign
 *  wrong it doubles the tilt instead of removing it (2026-11-27: a grid lay 44 mm under the far side of a desk). */
export function levelTurn(plane) {
  const nn = [-plane.a, 1, -plane.b]; const L = Math.hypot(...nn); const n = nn.map((c) => c / L);
  const ax = [-n[2], 0, n[0]];                                  // n × (0, 1, 0)
  const sa = Math.hypot(...ax); const ca = n[1];
  let R = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  if (sa > 1e-12) {
    const k = ax.map((c) => c / sa);
    const Kx = Float64Array.of(0, -k[2], k[1], k[2], 0, -k[0], -k[1], k[0], 0);
    const KK = mm(Kx, Kx);
    R = Float64Array.from({ length: 9 }, (_, i) => (i % 4 === 0 ? 1 : 0) + sa * Kx[i] + (1 - ca) * KK[i]);
  }
  const up = mv(R, n);
  if (Math.abs(up[0]) > 1e-6 || Math.abs(up[2]) > 1e-6 || up[1] < 0.999999) throw new Error(`levelTurn: the surface's normal lands at ${up}, not straight up`);
  return R;
}

/**
 * The take's camera as the editor's own solve returns it (vfxCamera.js compactOf): cameras in a FLOOR world (metres, Y up,
 * the origin on the floor, three's camera convention) where the floor is `plane` and the origin the spot [x, z] on it.
 * `refined`: refineCapture's answer; `size`: { width, height } of the straightened picture the lens belongs to; `fps`.
 * Feed it to cameraLayerKeys(result, { W, H, origin: [0, 0, 0], yawDeg: result.editorYawDeg, positionAt }).
 */
export function captureResult(refined, plane, [x, z], { width, height, fps = 30 }) {
  const P0 = [x, plane.a * x + plane.b * z + plane.c, z];
  const Rl = levelTurn(plane);
  const cams = refined.cameras.map((c) => {
    const R = mm(Rl, mm(tr3(c.R), FLIP));                       // three camera (y up, −Z) → the levelled world
    const C = cameraCentre(c);
    return { position: mv(Rl, [C[0] - P0[0], C[1] - P0[1], C[2] - P0[2]]), quaternion: quaternionFromRotation(Array.from(R)) };
  });
  let sx = 0; let sy = 0;
  for (const c of cams) { const R = rotationFromQuaternion(c.quaternion); const h = Math.atan2(R[2], R[8]); sx += Math.sin(h); sy += Math.cos(h); }
  const { f, cx, cy } = refined.pinhole;
  return {
    ok: true, reason: null, warning: null, width, height, frames: cams.length, fps,
    f, cx, cy, k1: 0, hfovDeg: (2 * Math.atan(width / 2 / f) * 180) / Math.PI, vfovDeg: (2 * Math.atan(height / 2 / f) * 180) / Math.PI,
    cams, floor: { found: true, refFrame: 0, cameraHeight: cams[0].position[1], points: plane.inliers || 0, members: 0 }, floorTracks: [],
    editorYawDeg: (-Math.atan2(sx, sy) * 180) / Math.PI,
    stats: { solvedFrames: cams.length, source: 'capture' },
  };
}

// ── One world, any surface ─────────────────────────────────────────────────────────────────────────────────────

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The surface through the 3D points within `radius` (m) of the point X0, of ANY orientation (RANSAC at `tol`, then a
 * least-squares plane). `towards`: a point on the viewer's side (the camera), so the normal faces it; without it the normal
 * points up. Returns { n (unit normal), d (n·X = d), spot (X0 dropped onto the plane), tiltDeg (from level), kind
 * ('level' | 'slope' | 'wall'), inliers, points, rmsMm } or null with fewer than `minPoints` points ON the surface there (a
 * blank wall has none: that is the phone's depth's job, not the texture's).
 */
export function surfaceNear(points, X0, radius = 0.22, { tol = 0.002, seed = 3, minPoints = 24, towards = null } = {}) {
  const near = [];
  for (const p of points) { const X = p.X || p; if (Math.hypot(X[0] - X0[0], X[1] - X0[1], X[2] - X0[2]) < radius) near.push(X); }
  if (near.length < minPoints) return null;
  const rnd = rng(seed);
  let best = null;
  for (let it = 0; it < 2500; it += 1) {
    const p = near[Math.floor(rnd() * near.length)]; const q = near[Math.floor(rnd() * near.length)]; const r = near[Math.floor(rnd() * near.length)];
    const nn = cross([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]);
    const ln = Math.hypot(...nn);
    if (ln < 1e-9) continue;
    const n = nn.map((c) => c / ln);
    const inl = near.filter((X) => Math.abs((X[0] - p[0]) * n[0] + (X[1] - p[1]) * n[1] + (X[2] - p[2]) * n[2]) < tol);
    if (!best || inl.length > best.length) best = inl;
  }
  if (!best || best.length < minPoints) return null;           // a dozen points agree on a plane by chance: a light switch and a thermostat gave a "slope" on a blank wall
  const fit = fitPlane(best);
  let n = unit(fit.n);
  const side = towards ? [towards[0] - fit.c[0], towards[1] - fit.c[1], towards[2] - fit.c[2]] : [0, 1, 0];
  if (dot(n, side) < 0) n = n.map((c) => -c);
  const d = dot(n, fit.c);
  let sq = 0;
  for (const X of best) sq += (dot(n, X) - d) ** 2;
  const tiltDeg = (Math.acos(Math.min(1, Math.abs(n[1]))) * 180) / Math.PI;
  const off = dot(n, X0) - d;
  return {
    n, d, spot: [X0[0] - off * n[0], X0[1] - off * n[1], X0[2] - off * n[2]],
    tiltDeg, kind: tiltDeg < 25 ? 'level' : tiltDeg > 65 ? 'wall' : 'slope', inliers: best.length, points: near.length, rmsMm: Math.sqrt(sq / best.length) * 1000,
  };
}

/**
 * The surface under a pixel of one frame: `cam` that frame's refined camera (refineCapture's), `lens` the straightened
 * picture's { f, cx, cy } at the pixel's scale, [u, v] the pixel. The ray is walked to the first dense depth among the points
 * beside it, a surface is fitted there, and the ray laid onto that surface (twice, so the fit sits round the spot itself).
 * Returns { spot (world), plane (surfaceNear's, its spot the hit), distance (m) } or null where the scene has no points of its
 * own (a plain wall, the sky): the phone's depth answers there, not the texture.
 */
export function pickSurface(points, cam, lens, [u, v], { radius = 0.22, tol = 0.002, cone = 0.045 } = {}) {
  const C = cameraCentre(cam);
  const dir = unit(mv(tr3(cam.R), [(u - lens.cx) / lens.f, (v - lens.cy) / lens.f, 1]));
  // the points beside the ray, by the angle they stand off it: those inside `cone`, or (a sparse surface: a wall, a plain desk)
  // the eight nearest within four cones
  const beside = [];
  for (const p of points) {
    const X = p.X || p;
    const w = [X[0] - C[0], X[1] - C[1], X[2] - C[2]];
    const t = dot(w, dir);
    if (t <= 0.05) continue;
    const off = Math.hypot(w[0] - t * dir[0], w[1] - t * dir[1], w[2] - t * dir[2]) / t;
    if (off < cone * 4) beside.push([off, t]);
  }
  if (beside.length < 8) return null;
  beside.sort((a, b) => a[0] - b[0]);
  let n = 8;
  while (n < beside.length && beside[n][0] < cone) n += 1;
  const along = beside.slice(0, n).map((b) => b[1]).sort((a, b) => a - b);
  let t = along[Math.floor(0.2 * along.length)];               // the first dense depth: a stray near point does not stop the ray
  // fit the surface round the spot, lay the ray onto it, fit again round where it landed: the answer is a hit whose OWN
  // neighbourhood holds the surface. A ray that only meets a surface's plane far from its points (a click on a blank wall "hit"
  // the floor behind it, 2–3 m on, or the desk in front) is no hit.
  let plane = null; let fitAt = null; let hit = null;
  for (let it = 0; it < 5; it += 1) {
    const spot = [C[0] + t * dir[0], C[1] + t * dir[1], C[2] + t * dir[2]];
    const fit = surfaceNear(points, spot, radius, { tol, towards: C }) || (it === 0 ? surfaceNear(points, spot, radius * 1.6, { tol, towards: C }) : null);
    if (!fit) return null;
    const den = dot(fit.n, dir);
    if (Math.abs(den) < 1e-6) return null;
    const tt = (fit.d - dot(fit.n, C)) / den;
    if (!(tt > 0.05)) return null;
    plane = fit; fitAt = spot; t = tt;
    hit = [C[0] + t * dir[0], C[1] + t * dir[1], C[2] + t * dir[2]];
    if (Math.hypot(hit[0] - fitAt[0], hit[1] - fitAt[1], hit[2] - fitAt[2]) < 0.25 * radius) break;
  }
  if (!plane || Math.hypot(hit[0] - fitAt[0], hit[1] - fitAt[1], hit[2] - fitAt[2]) > 0.5 * radius) return null;
  return { spot: hit, plane: { ...plane, spot: hit.slice() }, distance: t };
}


/**
 * The take's one world, from the take alone: { anchor, pxPerMetre, reachM }. The anchor is the middle of the picture's own 3D
 * points (per coordinate): a place in the thick of the scene, so layers' offsets from it stay small. A metre gets 1000 editor
 * px (a px is a millimetre) while nearly all the scene is within a layer's reach of the anchor (panZ is held to ±3000 px);
 * a bigger scene gets fewer: 500, 250, 100, 50.
 */
export function worldSpec(points) {
  const P = points.map((p) => p.X || p);
  if (!P.length) return { anchor: [0, 0, 0], pxPerMetre: WORLD_PX_PER_M, reachM: 0 };
  const mid = (k) => { const v = P.map((X) => X[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const anchor = [mid(0), mid(1), mid(2)];
  const far = P.map((X) => Math.hypot(X[0] - anchor[0], X[1] - anchor[1], X[2] - anchor[2])).sort((a, b) => a - b);
  const reachM = far[Math.floor(0.95 * (far.length - 1))];
  const pxPerMetre = [1000, 500, 250, 100, 50].find((p) => reachM * p <= 2800) || 50;
  return { anchor, pxPerMetre, reachM };
}

/**
 * ONE world for the take, for the editor: level as the phone's gravity, its origin at `anchor` (a world point: where the first
 * thing is placed, or what the camera looked at), `pxPerMetre` editor px to a metre (1000 = the editor's own, a px is a
 * millimetre; a street needs fewer: a layer's panZ is held to ±3000 px). Returns { result (the camera, vfxCamera.js compactOf's
 * shape: feed it to cameraLayerKeys with origin [0, 0, 0] and yawDeg result.editorYawDeg), anchor, pxPerMetre }.
 */
export function captureWorld(refined, anchor, { width, height, fps = 30, pxPerMetre = WORLD_PX_PER_M } = {}) {
  const k = pxPerMetre / WORLD_PX_PER_M;
  const cams = refined.cameras.map((c) => {
    const C = cameraCentre(c);
    return { position: [(C[0] - anchor[0]) * k, (C[1] - anchor[1]) * k, (C[2] - anchor[2]) * k], quaternion: quaternionFromRotation(Array.from(mm(tr3(c.R), FLIP))) };
  });
  let sx = 0; let sy = 0;
  for (const c of cams) { const R = rotationFromQuaternion(c.quaternion); const h = Math.atan2(R[2], R[8]); sx += Math.sin(h); sy += Math.cos(h); }
  const { f, cx, cy } = refined.pinhole;
  const result = {
    ok: true, reason: null, warning: null, width, height, frames: cams.length, fps,
    f, cx, cy, k1: 0, hfovDeg: (2 * Math.atan(width / 2 / f) * 180) / Math.PI, vfovDeg: (2 * Math.atan(height / 2 / f) * 180) / Math.PI,
    cams, floor: { found: true, refFrame: 0, cameraHeight: cams[0].position[1], points: 0, members: 0 }, floorTracks: [],
    editorYawDeg: (-Math.atan2(sx, sy) * 180) / Math.PI,
    stats: { solvedFrames: cams.length, source: 'capture' },
  };
  return { result, anchor: anchor.slice(), pxPerMetre };
}

/**
 * An ordinary layer lying flat on a surface: its fields in the take's world (captureWorld). `plane`: surfaceNear's /
 * pickSurface's; `spot`: the world point the layer's middle sits on; { W, H }: the composition. The layer's top points up a
 * wall; on a level surface it points away from the viewer (the camera's mean heading), or along `up` (a world direction).
 * `turnDeg` turns it on the surface about its own middle. Returns { panX, panY, panZ, rotateX, rotateY, rotateZ, zoom (the
 * scale of a layer drawn at a millimetre a px, when the world has fewer px to the metre), pxPerMetre (a layer of S metres
 * is S · pxPerMetre px at zoom 1), axes: { x, y, n } (world directions) }.
 * Throws when the spot is out of a layer's reach (panZ beyond ±3000 px): make the world with fewer px to the metre.
 */
export function layerOnSurface(world, plane, spot, { W, H, up = null, turnDeg = 0 } = {}) {
  const { result, anchor, pxPerMetre } = world;
  const k = pxPerMetre / WORLD_PX_PER_M;
  const frame = editorFrame(result, { H, origin: [0, 0, 0], yawDeg: result.editorYawDeg });
  const Ry = frame.Ry;
  const n = unit(mv(Ry, plane.n));
  const wall = Math.abs(plane.n[1]) < 0.7;
  const want = wall ? [0, 1, 0] : (up ? unit(mv(Ry, up)) : [0, 0, -1]);
  let y = [want[0] - dot(want, n) * n[0], want[1] - dot(want, n) * n[1], want[2] - dot(want, n) * n[2]];
  if (Math.hypot(...y) < 1e-6) y = wall ? [0, 0, -1] : [1, 0, 0];
  y = unit(y);
  let x = unit(cross(y, n));
  if (turnDeg) {
    const a = (turnDeg * Math.PI) / 180; const c = Math.cos(a); const sn = Math.sin(a);
    const x2 = [c * x[0] + sn * y[0], c * x[1] + sn * y[1], c * x[2] + sn * y[2]];
    y = [-sn * x[0] + c * y[0], -sn * x[1] + c * y[1], -sn * x[2] + c * y[2]];
    x = x2;
  }
  // the layer's own turn in the editor: R = Rx(−rotateX)·Ry(−rotateY)·Rz(−rotateZ) (keyframeParenting.js ownPrs / prsLinear)
  const [ea, eb, ec] = eulerXYZFromRotation([x[0], y[0], n[0], x[1], y[1], n[1], x[2], y[2], n[2]]);
  const P = frame.toWorld([(spot[0] - anchor[0]) * k, (spot[1] - anchor[1]) * k, (spot[2] - anchor[2]) * k]);
  if (Math.abs(P[2]) > 3000) throw new Error(`layerOnSurface: the spot is ${(P[2] / pxPerMetre).toFixed(1)} m deep, out of a layer's reach (panZ ±3000 px at ${pxPerMetre} px to the metre): make the world with fewer px to the metre`);
  const deg = 180 / Math.PI;
  const toWorldDir = (d) => mv([Ry[0], Ry[3], Ry[6], Ry[1], Ry[4], Ry[7], Ry[2], Ry[5], Ry[8]], d);
  return {
    panX: (P[0] / W) * 100, panY: (-P[1] / H) * 100, panZ: P[2],
    rotateX: -ea * deg, rotateY: -eb * deg, rotateZ: -ec * deg,
    zoom: k, pxPerMetre,
    axes: { x: toWorldDir(x), y: toWorldDir(y), n: toWorldDir(n) },
  };
}
