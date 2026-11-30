/*
 * VFX on footage — the app's side of the 3D camera solve (vfxSfm.js): a clip's tracks become a real camera with its
 * own lens, standing over the real floor, and that camera becomes the editor's Camera layer.
 *
 *   solveFootage     tracks (cameraTracker.js trajectories, ANALYSIS pixels) → per-frame cameras in the FLOOR world
 *                    (metres, Y up, origin on the floor, three.js camera convention), focal, k1, the floor's own tracks
 *   editorFrame      floor metres ↔ editor px: one composition px is one world millimetre (world3dScene.js WORLD_UNITS),
 *                    the floor lands on the Rig's default cyclorama floor (y = −0.42·H, model3dLayer.js syncCyclorama)
 *   cameraLayerKeys  the Camera layer's tracks (camX … camRoll, camZoom) that projectCamera.js cameraProxyFromPose
 *                    turns back into the solved camera: one key per frame, thinned, checked in pixels
 *   placeOnFloor     a pixel of one frame → the point of the floor under it
 *   floorDrift       does it hold: where a camera puts the placed point against where the floor's own texture went
 *
 * Plain JS, no DOM and no three: it runs in the tracker's worker, on the main thread and in node. The Camera layer's
 * model is mirrored here (cameraFromPose) and checked against the real cameraProxyFromPose in vfxCamera.test.mjs.
 * Everything returned by solveFootage is structured-cloneable; the solver's own state rides along non-enumerable
 * (result.sol), so it never crosses a worker boundary.
 */
import {
  solve, reprojStats, heldOutStats, stickTest, cameraInFloor, normalize, homography, toFloor,
  alignAndBridgeWithPrior,
} from './vfxSfm.js';
import { quantile, meanOf } from './vfxMath.js';

export const CAMERA_FOV = 28;            // projectCamera.js CAMERA_FOV: the comp plane fills the frame at this vertical fov
export const WORLD_PX_PER_M = 1000;      // world3dScene.js WORLD_UNITS = 0.001: a composition px is a world millimetre
export const FLOOR_Y_FRAC = 0.42;        // model3dLayer.js syncCyclorama: the set's floor is 0.42 of a comp height down

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** projectCamera.js perspectiveDistance at the editor's lens. */
export const perspectiveDistance = (H) => (Math.max(1, H) * 0.5) / Math.tan(CAMERA_FOV * D2R * 0.5);

// ── Rotations: row-major 3x3, the way three.js builds them ─────────────────────────────────────────────────────

const mm = (A, B) => {
  const C = new Array(9);
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return C;
};
const tr3 = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const mv = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
const rotY = (a) => { const c = Math.cos(a); const s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };

/** three's Matrix4.makeRotationFromEuler, order XYZ: Rx · Ry · Rz. */
export function rotationFromEulerXYZ(a, b, c) {
  const ca = Math.cos(a); const sa = Math.sin(a); const cb = Math.cos(b); const sb = Math.sin(b); const cc = Math.cos(c); const sc = Math.sin(c);
  return [
    cb * cc, -cb * sc, sb,
    ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb,
    sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb,
  ];
}

/** three's Euler.setFromRotationMatrix, order XYZ. */
export function eulerXYZFromRotation(R) {
  const m13 = Math.max(-1, Math.min(1, R[2]));
  const b = Math.asin(m13);
  if (Math.abs(m13) < 0.9999999) return [Math.atan2(-R[5], R[8]), b, Math.atan2(-R[1], R[0])];
  return [Math.atan2(R[7], R[4]), b, 0];
}

/** three's Quaternion.setFromRotationMatrix → [x, y, z, w]. */
export function quaternionFromRotation(R) {
  const [m11, m12, m13, m21, m22, m23, m31, m32, m33] = R;
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s];
  }
  if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    return [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s];
  }
  if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    return [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s];
  }
  const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
}

/** [x, y, z, w] → row-major rotation (three's Matrix4.makeRotationFromQuaternion). */
export function rotationFromQuaternion([x, y, z, w]) {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

// ── The solve ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The heading a three camera looks along, about +Y: 0 down −Z, positive turning toward −X. */
const headingOf = (R) => Math.atan2(R[2], R[8]);   // forward = R · (0,0,−1) = (−R[2], −R[5], −R[8])

const centreOf = (cam) => { const R = cam.R; const t = cam.t; return [-(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]), -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]), -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2])]; };

/** No floor in the shot: a guessed one, square to the cameras' mean up, through the lowest tenth of the solved points
 *  (or a camera height under the first camera), so the camera still comes out and a person can move the floor. */
function guessedFloor(sol, cameraHeight) {
  const { S } = sol;
  const ups = [];
  for (let f = 0; f < S.F; f += 1) if (S.cams[f]) ups.push([-S.cams[f].R[3], -S.cams[f].R[4], -S.cams[f].R[5]]);
  if (!ups.length) return null;
  let n = ups.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
  const nn = Math.hypot(...n) || 1; n = n.map((v) => v / nn);
  const fRef = sol.regKf.slice().sort((a, b) => a - b)[0];
  const cam = S.cams[fRef]; const C = centreOf(cam);
  const heights = S.tracks.filter((tr) => tr.X && !tr.held).map((tr) => n[0] * tr.X[0] + n[1] * tr.X[1] + n[2] * tr.X[2]);
  const camH = n[0] * C[0] + n[1] * C[1] + n[2] * C[2];
  let low = heights.length >= 12 ? quantile(heights, 0.1) : NaN;
  const spread = heights.length >= 12 ? quantile(heights, 0.9) - low : 1;
  if (!(low < camH - 1e-6)) low = camH - Math.max(1e-3, spread || 1);
  const h = camH - low;
  const foot = [C[0] - n[0] * h, C[1] - n[1] * h, C[2] - n[2] * h];
  const right = [cam.R[0], cam.R[1], cam.R[2]];
  const rd = right[0] * n[0] + right[1] * n[1] + right[2] * n[2];
  let x = [right[0] - rd * n[0], right[1] - rd * n[1], right[2] - rd * n[2]];
  const xn = Math.hypot(...x) || 1; x = x.map((v) => v / xn);
  const z = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]];
  return { A: Float64Array.of(...x, ...n, ...z), c: foot, s: cameraHeight / h, h, refFrame: fRef, guessed: true };
}

function compactOf(sol, { fps, cameraHeight, ms, tried, stick = undefined }) {
  const { S, K, plane } = sol;
  const floor = sol.floor || guessedFloor(sol, cameraHeight);
  const W = S.W; const H = S.H;
  const cams = new Array(S.F).fill(null);
  let solved = 0;
  const headings = [];
  for (let f = 0; f < S.F; f += 1) {
    const cam = S.cams[f];
    if (!cam || !floor) continue;
    const c = cameraInFloor(floor, cam);
    const R = Array.from(c.R);
    cams[f] = { position: [c.position[0], c.position[1], c.position[2]], quaternion: quaternionFromRotation(R) };
    headings.push(headingOf(R));
    solved += 1;
  }
  // The editor's world turns about the vertical so the shot's mean heading looks down −Z, as the Camera layer at rest:
  // its tilts then stay small, far from Euler XYZ's turn at ±90°, on an orbit too.
  let sx = 0; let sy = 0;
  for (const h of headings) { sx += Math.sin(h); sy += Math.cos(h); }
  const editorYawDeg = headings.length ? -Math.atan2(sx, sy) * R2D : 0;
  const rep = reprojStats(sol);
  const held = heldOutStats(sol);
  if (stick === undefined) stick = plane ? stickTest(sol) : null;
  // The floor's own tracks, for floorDrift: what the floor texture really did, pixel by pixel (a rejected sample is NaN).
  const floorTracks = [];
  if (plane) {
    for (const ti of plane.members || plane.inliers) {
      const tr = S.tracks[ti];
      const xs = new Float32Array(tr.n); const ys = new Float32Array(tr.n);
      for (let k = 0; k < tr.n; k += 1) { xs[k] = tr.bad[k] ? NaN : tr.x[k]; ys[k] = tr.bad[k] ? NaN : tr.y[k]; }
      floorTracks.push({ f0: tr.f0, xs, ys });
    }
  }
  const found = !!sol.floor;
  const result = {
    ok: !!floor,
    reason: floor ? null : 'The camera could not be placed over a floor.',
    warning: found ? null : 'No floor was found in the shot (too few points lie on one plane under the camera): the floor is a guess under the camera. Pick the floor (floorRoi) or move it by hand.',
    width: W, height: H, frames: S.F, fps,
    f: K.f, cx: K.cx, cy: K.cy, k1: K.k1 || 0,
    hfovDeg: 2 * Math.atan(W / 2 / K.f) * R2D,
    vfovDeg: 2 * Math.atan(H / 2 / K.f) * R2D,
    cams,
    floor: floor ? {
      found, refFrame: floor.refFrame, cameraHeight, points: found ? plane.count : 0, members: floorTracks.length,
      align: found ? plane.align : null, tiltChangeDeg: found ? plane.refined?.tiltChangeDeg ?? null : null,
    } : null,
    floorTracks,
    editorYawDeg,
    stats: {
      solvedFrames: solved, failedFrames: sol.failedFrames?.length || 0, keyframes: sol.regKf.length,
      reprojMean: rep.mean, reprojP95: rep.p95, rejectedFrac: rep.rejectedFrac, points: rep.points,
      heldOut: { fitMean: held.fitMean, predMean: held.predMean, predP95: held.predP95 },
      stick: stick ? { mean: stick.mean, p95: stick.p95, max: stick.max, refFrame: stick.refFrame, markers: stick.markers.map((m) => m.px) } : null,
      k1Tried: tried, ms, timings: sol.timings,
    },
  };
  Object.defineProperty(result, 'sol', { value: sol, enumerable: false });
  return result;
}

/** cameraTracker.js solveCameraMotion's result (trajectories in 0–1 of the analysis frame) → solveFootage's input. */
export function tracksFromCameraSolve(res) {
  const { w, h } = res.analysis;
  return {
    width: w, height: h, frames: res.frames, fps: res.fps,
    tracks: res.trajs.map((t) => ({ id: t.id, f0: t.f0, xs: Array.from(t.xs, (v) => v * w), ys: Array.from(t.ys, (v) => v * h) })),
  };
}

/**
 * Solve a clip's camera in 3D. `tracks`: [{ id, f0, xs, ys }] in ANALYSIS pixels of width × height (cameraTracker.js
 * trajectories times the analysis size). `cameraHeight`: the first solved camera's height over the floor, in metres
 * (the solve has no scale of its own). `k1`: 'auto' adds one radial term on wide lenses (hfov > 75°) when it makes the
 * floor hold better, true always, false never. `floorRoi`: { frame, poly: [[x, y], …] } a floor region a person picked.
 */
export function solveFootage({
  tracks, width, height, frames, fps = 30, cameraHeight = 1.5, k1 = 'auto', floorRoi = null, prior = null, log = null, options = null,
}) {
  const t0 = now();
  const input = { width, height, frames, tracks };
  const base = { cameraHeight, ...(floorRoi ? { floorRoi } : {}), ...(prior ? { prior } : {}), ...(log ? { log } : {}), ...(options || {}) };
  const tried = [];
  const attempt = (freeK1) => {
    const ta = now();
    const sol = solve(input, { ...base, freeK1 });
    if (!sol.ok) { tried.push({ freeK1, ok: false, reason: sol.reason }); return null; }
    const stick = sol.plane ? stickTest(sol) : null;
    const rep = reprojStats(sol);
    const row = { freeK1, ok: true, f: sol.K.f, k1: sol.K.k1 || 0, stickMean: stick ? stick.mean : null, reprojMean: rep.mean, ms: now() - ta };
    tried.push(row);
    return { sol, row, stick };
  };
  let best = attempt(k1 === true);
  if (k1 === 'auto' && best) {
    const hfov = 2 * Math.atan(width / 2 / best.sol.K.f) * R2D;
    if (hfov > 75) {
      const alt = attempt(true);
      const better = (a, b) => {
        if (a.row.stickMean != null && b.row.stickMean != null) return a.row.stickMean < b.row.stickMean;
        if (a.row.stickMean != null) return true;
        if (b.row.stickMean != null) return false;
        return a.row.reprojMean < b.row.reprojMean;
      };
      if (alt && better(alt, best)) best = alt;
    }
  }
  if (!best) {
    const reason = tried.find((t) => !t.ok)?.reason || 'no solve';
    return { ok: false, reason: `The camera could not be solved: ${reason}.`, width, height, frames, fps, stats: { k1Tried: tried, ms: now() - t0 } };
  }
  const out = compactOf(best.sol, { fps, cameraHeight, ms: now() - t0, tried, stick: best.stick });
  if (prior?.cameras?.length) {
    out.priorAligned = alignAndBridgeWithPrior(best.sol, prior, { width, compWidth: prior.compWidth || width });
  }
  return out;
}

// ── Floor metres ↔ editor px ───────────────────────────────────────────────────────────────────────────────────

/**
 * The editor's world for a solve: x_px = 1000 · Ry(yaw) · (X − origin) + (0, −0.42·H, 0). `origin` is the floor point
 * (metres, [x, z] or [x, y, z]) that lands at the editor's x = 0, z = 0, on the Rig's default floor; `yawDeg` turns the
 * floor about the vertical (default: the solve's own, which centres the shot's heading).
 */
export function editorFrame(result, { H, origin = null, yawDeg = null } = {}) {
  const o = origin ? (origin.length === 2 ? [origin[0], 0, origin[1]] : origin) : [0, 0, 0];
  const yaw = (Number.isFinite(yawDeg) ? yawDeg : (result?.editorYawDeg || 0)) * D2R;
  const Ry = rotY(yaw);
  const floorY = -FLOOR_Y_FRAC * H;
  const toWorld = (X) => {
    const v = mv(Ry, [X[0] - o[0], X[1], X[2] - o[2]]);
    return [v[0] * WORLD_PX_PER_M, v[1] * WORLD_PX_PER_M + floorY, v[2] * WORLD_PX_PER_M];
  };
  const toFloor = (P) => {
    const v = mv(tr3(Ry), [P[0] / WORLD_PX_PER_M, (P[1] - floorY) / WORLD_PX_PER_M, P[2] / WORLD_PX_PER_M]);
    return [v[0] + o[0], v[1], v[2] + o[2]];
  };
  // a camera: position (metres) and rotation (cam → floor world, three) → editor px and rotation
  const camera = (cam) => {
    const R = rotationFromQuaternion(cam.quaternion);
    return { position: toWorld(cam.position), R: mm(Ry, R) };
  };
  return { H, origin: o, yawDeg: yaw * R2D, floorY, Ry, toWorld, toFloor, camera };
}

/** One floor point (metres) as editor px: editorFrame(...).toWorld for a single call. */
export const floorToWorld = (result, X, { H, origin = null, yawDeg = null } = {}) => editorFrame(result, { H, origin, yawDeg }).toWorld(X);

// ── The Camera layer ───────────────────────────────────────────────────────────────────────────────────────────

/** projectCamera.js cameraProxyFromPose, step for step: { position px, R (camera → world), f px, fovDeg } for a pose. */
export function cameraFromPose(pose, W, H) {
  const D = perspectiveDistance(H);
  const n = (v) => (Number.isFinite(v) ? v : 0);
  const zoom = Number.isFinite(pose?.camZoom) && pose.camZoom > 0 ? pose.camZoom : 1;
  const rig = rotationFromEulerXYZ(-n(pose?.camTiltX) * D2R, -n(pose?.camTiltY) * D2R, -n(pose?.camRoll) * D2R);
  const R = tr3(rig);
  const local = [((n(pose?.camX) / 100) * W) / zoom, (-(n(pose?.camY) / 100) * H) / zoom, D - n(pose?.camDolly)];
  const fov = 2 * Math.atan(Math.tan(CAMERA_FOV * D2R * 0.5) / zoom);
  return { position: mv(R, local), R, f: (H / 2) / Math.tan(fov / 2), fovDeg: fov * R2D };
}

/** The pose whose cameraFromPose is this camera (position px, R camera → world, focal px of the composition). The two
 *  Euler XYZ answers, (a, b, c) and (a + 180°, 180° − b, c + 180°), are both taken up to whole turns, nearest `prev`. */
export function poseFromCamera({ position, R, f }, W, H, prev = null) {
  const D = perspectiveDistance(H);
  const rig = tr3(R);
  const [a, b, c] = eulerXYZFromRotation(rig);
  let pick;
  const options = [[a, b, c], [a + Math.PI, Math.PI - b, c + Math.PI]];
  if (!prev) {
    pick = options[0];
  } else {
    const p = [-prev.camTiltX * D2R, -prev.camTiltY * D2R, -prev.camRoll * D2R];
    const near = (v, q) => v + 2 * Math.PI * Math.round((q - v) / (2 * Math.PI));
    const fit = options.map((o) => o.map((v, i) => near(v, p[i])));
    pick = fit.reduce((best, o) => (o.reduce((s, v, i) => s + Math.abs(v - p[i]), 0) < best.reduce((s, v, i) => s + Math.abs(v - p[i]), 0) ? o : best));
  }
  const zoom = f / D;     // tan(14°) / tan(fov/2) with tan(fov/2) = (H/2) / f
  const q = mv(rotationFromEulerXYZ(pick[0], pick[1], pick[2]), position);
  return {
    camX: (q[0] / W) * 100 * zoom,
    camY: (-q[1] / H) * 100 * zoom,
    camDolly: D - q[2],
    camTiltX: -pick[0] * R2D,
    camTiltY: -pick[1] * R2D,
    camRoll: -pick[2] * R2D,
    camZoom: zoom,
  };
}

/** A world point (editor px) through a camera ({ position, R, f }) → composition px, or null behind it. */
export function projectEditor(cam, X, W, H) {
  const d = [X[0] - cam.position[0], X[1] - cam.position[1], X[2] - cam.position[2]];
  const c = mv(tr3(cam.R), d);
  if (c[2] > -1e-6) return null;
  return [W / 2 + (cam.f * c[0]) / -c[2], H / 2 - (cam.f * c[1]) / -c[2]];
}

const CHANNELS = ['camX', 'camY', 'camDolly', 'camTiltX', 'camTiltY', 'camRoll', 'camZoom'];
const DIGITS = { camX: 5, camY: 5, camDolly: 3, camTiltX: 5, camTiltY: 5, camRoll: 5, camZoom: 7 };
const roundKeyPosition = (pct) => Math.round(pct * 1e4) / 1e4;   // shapePath.js

/** matchMove.js simplifyChannel: keep a key wherever linear interpolation between the kept ones misses by more than tol. */
function simplify(keys, tol, forced) {
  if (keys.length <= 2) return keys.map((_, i) => i);
  const keep = new Uint8Array(keys.length);
  keep[0] = 1; keep[keys.length - 1] = 1;
  for (const i of forced) keep[i] = 1;
  const stack = [];
  let last = 0;
  for (let i = 1; i < keys.length; i += 1) if (keep[i]) { stack.push([last, i]); last = i; }
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    const [xa, ya] = keys[a]; const [xb, yb] = keys[b];
    const dx = xb - xa;
    let worst = -1; let at = -1;
    for (let i = a + 1; i < b; i += 1) {
      const lin = Math.abs(dx) < 1e-12 ? ya : ya + (yb - ya) * ((keys[i][0] - xa) / dx);
      const e = Math.abs(keys[i][1] - lin);
      if (e > worst) { worst = e; at = i; }
    }
    if (worst > tol && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = [];
  for (let i = 0; i < keys.length; i += 1) if (keep[i]) out.push(i);
  return out;
}

/** A track's value at `position` (percent), linear between keys and held past the ends: the editor's Linear key. */
export function trackValueAt(track, position) {
  if (!track?.length) return undefined;
  const v = (k) => Number(k.value);
  if (position <= track[0].position) return v(track[0]);
  const last = track[track.length - 1];
  if (position >= last.position) return v(last);
  let lo = 0; let hi = track.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (track[mid].position <= position) lo = mid; else hi = mid; }
  const a = track[lo]; const b = track[hi];
  const u = (position - a.position) / Math.max(1e-12, b.position - a.position);
  return v(a) + (v(b) - v(a)) * u;
}

export const poseAt = (propertyKeyframes, position) => {
  const pose = {};
  for (const ch of CHANNELS) { const val = trackValueAt(propertyKeyframes[ch], position); if (val !== undefined) pose[ch] = val; }
  return pose;
};

/** Where frame f of the solve sits on the camera clip, in percent. */
const positionOf = (f, { fps, startTime, clipStart, duration, positionAt }) => roundKeyPosition(Math.min(100, Math.max(0,
  positionAt ? positionAt(f) : ((startTime + f / fps - clipStart) / duration) * 100)));

/**
 * The Camera layer for a solve. One key per solved frame on every channel, thinned per channel, then checked: every
 * frame's test points (floor and half a metre above it, across the lower frame, and the placed point) are projected
 * through the thinned keys and through the exact camera, and wherever they part by more than `tolerancePx`
 * (composition px) every channel gets that frame's key back, until none do. Timing: frame f sits at
 * (startTime + f / fps − clipStart) / duration of the camera clip (comp seconds), or at `positionAt(f)` percent when given
 * (a trimmed or retimed plate: VideoEditor's sourceTimeToCompTime per frame). Returns
 * { propertyKeyframes, keysPerChannel, maxErrorPx, meanErrorPx, fovDeg, zoom, frames, positions, frame }.
 */
export function cameraLayerKeys(result, {
  W, H, startTime = 0, duration = null, clipStart = null, positionAt = null, origin = null, yawDeg = null, tolerancePx = 0.3,
} = {}) {
  if (!result?.ok) throw new Error(result?.reason || 'No solve');
  const fps = result.fps || 30;
  const dur = duration || result.frames / fps;
  const timing = { fps, startTime, clipStart: clipStart ?? startTime, duration: dur, positionAt };
  const frame = editorFrame(result, { H, origin, yawDeg });
  const s = W / result.width;
  if (Math.abs(result.height * s - H) > 1.5) throw new Error(`The composition (${W}×${H}) does not have the clip's shape (${result.width}×${result.height}): map the tracks into the composition first.`);
  const fComp = result.f * s;
  const solved = [];
  const exact = [];
  const dense = Object.fromEntries(CHANNELS.map((c) => [c, []]));
  let prev = null;
  for (let f = 0; f < result.frames; f += 1) {
    const cam = result.cams[f];
    if (!cam) continue;
    const ec = frame.camera(cam);
    const camera = { position: ec.position, R: ec.R, f: fComp };
    const pose = poseFromCamera(camera, W, H, prev);
    prev = pose;
    const pos = positionOf(f, timing);
    if (dense.camX.length && pos <= dense.camX[dense.camX.length - 1][0]) continue;   // rounding collisions at the edges
    solved.push(f);
    exact.push(camera);
    for (const c of CHANNELS) dense[c].push([pos, pose[c]]);
  }
  if (solved.length < 2) throw new Error('Too few solved frames to animate a camera');
  // Test points: a grid on the floor (and half a metre over it) seen by the exact camera, plus the placed point.
  const grid = [];
  for (let gy = 0; gy < 4; gy += 1) for (let gx = 0; gx < 5; gx += 1) grid.push([W * (0.1 + 0.2 * gx), H * (0.4 + 0.18 * gy)]);
  const lift = 0.5 * WORLD_PX_PER_M;
  const testPoints = exact.map((cam) => {
    const pts = [[0, frame.floorY, 0], [0, frame.floorY + lift, 0]];
    for (const [u, v] of grid) {
      const dir = mv(cam.R, [(u - W / 2) / cam.f, -(v - H / 2) / cam.f, -1]);
      if (dir[1] > -1e-9) continue;
      const t = (frame.floorY - cam.position[1]) / dir[1];
      if (!(t > 0)) continue;
      const P = [cam.position[0] + dir[0] * t, frame.floorY, cam.position[2] + dir[2] * t];
      pts.push(P, [P[0], P[1] + lift, P[2]]);
    }
    return pts;
  });
  const fmt = (c, v) => String(Number(v.toFixed(DIGITS[c])));
  const rounded = Object.fromEntries(CHANNELS.map((c) => [c, dense[c].map(([, v]) => Number(fmt(c, v)))]));
  const pos = dense.camX.map(([p]) => p);
  // How far the picture of frame i lands from the exact camera's, through a given pose: the test points' worst, in px.
  const errorOf = (i, pose) => {
    const played = cameraFromPose(pose, W, H);
    let worst = 0;
    for (const P of testPoints[i]) {
      const a = projectEditor(exact[i], P, W, H);
      if (!a || a[0] < -W * 0.25 || a[0] > W * 1.25 || a[1] < -H * 0.25 || a[1] > H * 1.25) continue;
      const b = projectEditor(played, P, W, H);
      if (!b) return Infinity;
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    return worst;
  };
  const lerpPose = (i, a, b) => {
    const u = (pos[i] - pos[a]) / Math.max(1e-12, pos[b] - pos[a]);
    const pose = {};
    for (const c of CHANNELS) pose[c] = rounded[c][a] + (rounded[c][b] - rounded[c][a]) * u;
    return pose;
  };
  // One set of key frames for every channel, chosen in pixels: Ramer–Douglas–Peucker over the frames with the picture's
  // own error as the distance, so a key stands wherever the shot would part from the solve by more than the budget.
  const keep = new Uint8Array(pos.length);
  keep[0] = 1; keep[pos.length - 1] = 1;
  const stack = [[0, pos.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    let worst = -1; let at = -1;
    for (let i = a + 1; i < b; i += 1) { const e = errorOf(i, lerpPose(i, a, b)); if (e > worst) { worst = e; at = i; } }
    if (worst > tolerancePx * 0.8 && at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const jointFrames = [];
  for (let i = 0; i < pos.length; i += 1) if (keep[i]) jointFrames.push(i);
  // Then each channel drops the keys its neighbours already predict exactly (a fixed lens: two keys).
  const valueTol = { camX: 1e-5, camY: 1e-5, camDolly: 1e-3, camTiltX: 1e-5, camTiltY: 1e-5, camRoll: 1e-5, camZoom: 1e-7 };
  const forced = new Set();
  let keys = null; let errs = null;
  for (let round = 0; round < 40; round += 1) {
    keys = {};
    for (const c of CHANNELS) {
      const frames = [...new Set([...jointFrames, ...forced])].sort((x, y) => x - y);
      const pts = frames.map((i) => [pos[i], rounded[c][i]]);
      const idx = simplify(pts, valueTol[c], []);
      keys[c] = idx.map((k) => ({ position: pts[k][0], value: String(pts[k][1]), easing: 'Linear' }));
    }
    errs = exact.map((cam, i) => errorOf(i, poseAt(keys, pos[i])));
    // the worst frame of every run of frames over the budget gets its keys back
    let added = 0;
    for (let i = 0; i < errs.length;) {
      if (errs[i] <= tolerancePx) { i += 1; continue; }
      let j = i; let w = i;
      while (j < errs.length && errs[j] > tolerancePx) { if (errs[j] > errs[w]) w = j; j += 1; }
      if (!forced.has(w)) { forced.add(w); added += 1; }
      i = j;
    }
    if (!added) break;
  }
  const keysPerChannel = Object.fromEntries(CHANNELS.map((c) => [c, keys[c].length]));
  return {
    propertyKeyframes: keys, keysPerChannel,
    maxErrorPx: Math.max(...errs), meanErrorPx: meanOf(errs),
    fovDeg: 2 * Math.atan(H / 2 / fComp) * R2D, zoom: fComp / perspectiveDistance(H),
    frames: solved.length, positions: Object.fromEntries(solved.map((f, i) => [f, dense.camX[i][0]])),
    frame: { origin: frame.origin, yawDeg: frame.yawDeg, floorY: frame.floorY },
  };
}

/**
 * Convert `alignAndBridgeWithPrior` cameras (already in editor world px) into
 * sparse `propertyKeyframes` for `cameraSolveOverride`.
 */
export function priorAlignedCameraKeys(aligned, {
  W, H, fps = 30, startTime = 0, duration = null, clipStart = null, positionAt = null,
} = {}) {
  const cams = aligned?.cameras || [];
  const dur = duration || cams.length / Math.max(1, fps);
  const timing = { fps, startTime, clipStart: clipStart ?? startTime, duration: dur, positionAt };
  const dense = Object.fromEntries(CHANNELS.map((c) => [c, []]));
  let prev = null;
  for (let f = 0; f < cams.length; f += 1) {
    const cam = cams[f];
    if (!cam) continue;
    const pose = poseFromCamera(cam, W, H, prev);
    prev = pose;
    const pos = positionOf(f, timing);
    if (dense.camX.length && pos <= dense.camX[dense.camX.length - 1][0]) continue;
    for (const c of CHANNELS) {
      dense[c].push([pos, Number(pose[c].toFixed(DIGITS[c]))]);
    }
  }
  const valueTol = { camX: 1e-4, camY: 1e-4, camDolly: 1e-2, camTiltX: 1e-4, camTiltY: 1e-4, camRoll: 1e-4, camZoom: 1e-6 };
  const keys = {};
  for (const c of CHANNELS) {
    const pts = dense[c];
    if (!pts.length) { keys[c] = []; continue; }
    const idx = simplify(pts, valueTol[c], []);
    keys[c] = idx.map((k) => ({ position: pts[k][0], value: String(pts[k][1]), easing: 'Linear' }));
  }
  return {
    propertyKeyframes: keys,
    rmsPx: aligned?.rmsPx ?? null,
    inliers: aligned?.inliers ?? 0,
    alignedCount: aligned?.alignedCount ?? 0,
    bridgedCount: aligned?.bridgedCount ?? 0,
  };
}

// ── Placing on the floor, and whether it holds ────────────────────────────────────────────────────────────────

/** Pixel (x, y) of `frame`, in analysis px, through the solved lens (k1 undone) onto the floor. Returns
 *  { frame, x, y, floor: [x, 0, z] metres, world: [x, y, z] editor px (for `H`, `origin`, `yawDeg`) } or null. */
export function placeOnFloor(result, { frame, x, y, H = null, origin = null, yawDeg = null }) {
  const cam = result?.cams?.[frame];
  if (!cam) return null;
  const [u, v] = normalize({ f: result.f, cx: result.cx, cy: result.cy, k1: result.k1 }, x, y);
  const R = rotationFromQuaternion(cam.quaternion);
  const dir = mv(R, [u, -v, -1]);
  if (dir[1] > -1e-9) return null;                        // at or above the horizon
  const t = -cam.position[1] / dir[1];
  if (!(t > 0)) return null;
  const floor = [cam.position[0] + dir[0] * t, 0, cam.position[2] + dir[2] * t];
  const out = { frame, x, y, floor, distance: t };
  if (H) out.world = editorFrame(result, { H, origin, yawDeg }).toWorld(floor);
  return out;
}

/** The solved camera as a projector for floorDrift: (frame, point) → analysis px (lens distortion included). */
export function solvedProjector(result) {
  return (f, point) => {
    const cam = result.cams[f];
    if (!cam) return null;
    const R = rotationFromQuaternion(cam.quaternion);
    const X = point.floor;
    const c = mv(tr3(R), [X[0] - cam.position[0], X[1] - cam.position[1], X[2] - cam.position[2]]);
    if (c[2] > -1e-9) return null;
    const xn = c[0] / -c[2]; const yn = -c[1] / -c[2];
    const d = 1 + (result.k1 || 0) * (xn * xn + yn * yn);
    return [result.f * xn * d + result.cx, result.f * yn * d + result.cy];
  };
}

/** The Camera layer's keys as a projector for floorDrift: what the editor plays (cameraProxyFromPose), in analysis px.
 *  `k1: true` bends the picture by the solve's lens as a world pass distorted by k1 would. `point.world` in editor px. */
export function keysProjector(result, propertyKeyframes, {
  W, H, startTime = 0, duration = null, clipStart = null, positionAt = null, k1 = false,
}) {
  const fps = result.fps || 30;
  const timing = { fps, startTime, clipStart: clipStart ?? startTime, duration: duration || result.frames / fps, positionAt };
  const s = W / result.width;
  return (f, point) => {
    const cam = cameraFromPose(poseAt(propertyKeyframes, positionOf(f, timing)), W, H);
    const p = projectEditor(cam, point.world, W, H);
    if (!p) return null;
    let [u, v] = p;
    if (k1 && result.k1) {
      const xn = (u - W / 2) / cam.f; const yn = (v - H / 2) / cam.f;
      const d = 1 + result.k1 * (xn * xn + yn * yn);
      u = W / 2 + cam.f * xn * d; v = H / 2 + cam.f * yn * d;
    }
    return [u / s, v / s];
  };
}

/**
 * Does it hold: frame by frame, where `project` puts the point placed at pixel (x, y) of `frame`, against where the
 * floor texture around that pixel really went — a homography of the floor's own tracks that surround it (10–24, three
 * quadrants of four), re-anchored where they die (vfxSfm.js stickTest, for one marker). In analysis px, and in
 * composition px (`comp`, ×compWidth / analysis width). A track ruler grades the tracker by its own tracks, so it is a
 * fair measure of the solve and of the Camera layer, not of the tracker. `H`, `origin`, `yawDeg`: the editor frame the
 * keys were made in (for a keysProjector).
 *
 * `gate` (analysis px): a homography whose own tracks it misses by more than this (median) is a ruler that no longer
 * describes the floor there (tracks off the floor plane, sliding ones, a long reach across a push-in): the ruler starts
 * again from the frame before, and where a fresh one misses too the measurement stops instead of reporting the ruler's
 * own error as drift. The same happens when the surviving tracks no longer surround the point. `gate: Infinity` is the
 * lab's stick test exactly. Measured against the floor's own pixels (tests/vfx-footage/phase2/patch_ruler.mjs).
 */
export function floorDrift(result, { frame, x, y, H = 1080, origin = null, yawDeg = null }, project = null, {
  compWidth = null, radiusFrac = 0.14, gate = 0.6, debug = null,
} = {}) {
  const point = placeOnFloor(result, { frame, x, y, H, origin, yawDeg });
  if (!point) return null;
  const proj = project || solvedProjector(result);
  const W = result.width; const Hh = result.height;
  const radius = radiusFrac * W;
  const tracks = result.floorTracks || [];
  const at = (tr, f) => { const k = f - tr.f0; if (k < 0 || k >= tr.xs.length) return null; const px = tr.xs[k]; return Number.isFinite(px) ? [px, tr.ys[k]] : null; };
  const pick = (anchor, pos, f) => {
    const cand = [];
    for (let i = 0; i < tracks.length; i += 1) {
      const a = at(tracks[i], anchor); if (!a) continue;
      if (!at(tracks[i], f)) continue;
      const d = Math.hypot(a[0] - pos[0], a[1] - pos[1]);
      if (d < radius) cand.push([d, i]);
    }
    cand.sort((p, q) => p[0] - q[0]);
    const sel = cand.slice(0, 24).map((c) => c[1]);
    const quad = new Set(sel.map((i) => { const a = at(tracks[i], anchor); return (a[0] > pos[0] ? 1 : 0) + (a[1] > pos[1] ? 2 : 0); }));
    return quad.size >= 3 ? sel : [];
  };
  const MIN_NBR = 10;
  const strict = Number.isFinite(gate);
  const quadrants = (sel, anchor, pos) => new Set(sel.map((i) => { const a = at(tracks[i], anchor); return (a[0] > pos[0] ? 1 : 0) + (a[1] > pos[1] ? 2 : 0); })).size;
  /** The neighbours' homography anchor → f, with one robust pass; its median miss on the tracks it kept. */
  const fit = (nbr, anchor, f) => {
    const a = nbr.map((i) => at(tracks[i], anchor));
    const b = nbr.map((i) => at(tracks[i], f));
    let Hm = homography(a, b); if (!Hm) return null;
    let res = a.map((p, i) => { const q = Hm(p[0], p[1]); return Math.hypot(q[0] - b[i][0], q[1] - b[i][1]); });
    let kept = nbr;
    const keep = res.map((e, i) => (e < Math.max(1.5, 3 * quantile(res, 0.5)) ? i : -1)).filter((i) => i >= 0);
    if (keep.length >= MIN_NBR - 2 && keep.length < a.length) {
      const Hk = homography(keep.map((i) => a[i]), keep.map((i) => b[i]));
      if (Hk) {
        Hm = Hk; kept = keep.map((i) => nbr[i]);
        res = keep.map((i) => { const q = Hm(a[i][0], a[i][1]); return Math.hypot(q[0] - b[i][0], q[1] - b[i][1]); });
      }
    }
    return { Hm, nbr: kept, resid: quantile(res, 0.5) };
  };
  const series = new Array(result.frames).fill(null);
  const realPath = new Array(result.frames).fill(null);
  series[frame] = 0; realPath[frame] = [x, y];
  let reanchors = 0; let gated = 0;
  for (const dir of [1, -1]) {
    let anchor = frame; let anchorPos = [x, y]; let prevReal = [x, y]; let nbr = null;
    for (let f = frame + dir; f >= 0 && f < result.frames; f += dir) {
      if (!result.cams[f]) break;
      const pred = proj(f, point);
      if (!pred) break;
      if (pred[0] < 0 || pred[0] > W || pred[1] < 0 || pred[1] > Hh) break;
      if (nbr) nbr = nbr.filter((i) => at(tracks[i], f));
      if (nbr && strict && quadrants(nbr, anchor, anchorPos) < 3) nbr = null;     // no longer around the point
      const fresh = () => {
        anchor = f - dir; anchorPos = prevReal; nbr = pick(anchor, anchorPos, f);
        if (anchor !== frame) reanchors += 1;
      };
      if (!nbr || nbr.length < MIN_NBR) { fresh(); if (nbr.length < MIN_NBR) break; }
      let got = fit(nbr, anchor, f); if (!got) break;
      if (strict && got.resid > gate && anchor !== f - dir) {
        // the ruler has reached too far: start one from the frame before, whose reach is a single step
        gated += 1; fresh();
        if (nbr.length < MIN_NBR) break;
        got = fit(nbr, anchor, f); if (!got) break;
      }
      if (strict && got.resid > gate) break;                                     // no ruler here: stop measuring
      nbr = got.nbr;
      const real = got.Hm(anchorPos[0], anchorPos[1]);
      if (debug) debug.push({ f, anchor, n: nbr.length, resid: got.resid });
      series[f] = Math.hypot(pred[0] - real[0], pred[1] - real[1]);
      realPath[f] = real; prevReal = real;
    }
  }
  const vals = series.filter((v) => v !== null && Number.isFinite(v));
  const mean = meanOf(vals); const p95 = quantile(vals, 0.95); const max = vals.length ? Math.max(...vals) : NaN;
  const k = compWidth ? compWidth / W : 1;
  return {
    point, refFrame: frame, frames: vals.length, reanchors, gated,
    mean, p95, max,                                        // analysis px
    comp: { mean: mean * k, p95: p95 * k, max: max * k, scale: k },   // composition px
    series, realPath,
  };
}


/**
 * (vfx34) A second "does it hold" ruler, for floors whose texture is too thin for floorDrift's chained local fits (a white cloth): the
 * solve's own points that lie on the floor round the picked point (within `radius` px of it on the picked frame, within 5 % of the
 * camera's height of the floor), each through `project` (the saved Camera layer's keys, keysProjector) against where it was tracked,
 * frame by frame; the median of a frame's points, in composition px. No chaining, so nothing accumulates; it measures the camera
 * against real floor features a little way off the point rather than at it.
 */
export function floorPointsDrift(result, { frame, x, y, H = 1080, origin = null, yawDeg = null }, project = null, { compWidth = null, radius = 70 } = {}) {
  const sol = result?.sol;
  if (!sol?.S || !sol.floor) return null;
  const ed = editorFrame(result, { H, origin, yawDeg });
  const proj = project || solvedProjector(result);
  const H0 = result.floor?.cameraHeight || 1.5;
  const near = [];
  for (const tr of sol.S.tracks) {
    if (!tr.X || tr.held) continue;
    const k = frame - tr.f0;
    if (k < 0 || k >= tr.n || Math.hypot(tr.x[k] - x, tr.y[k] - y) > radius) continue;
    const P = toFloor(sol.floor, tr.X);
    if (Math.abs(P[1]) > 0.05 * H0) continue;
    near.push({ tr, point: { floor: P, world: ed.toWorld(P) } });
  }
  const scale = (compWidth || result.width) / result.width;
  const per = [];
  for (let f = 0; f < result.frames; f += 1) {
    if (!result.cams[f]) continue;
    const errs = [];
    for (const { tr, point } of near) {
      const k = f - tr.f0;
      if (k < 0 || k >= tr.n || !Number.isFinite(tr.x[k])) continue;
      const p = proj(f, point);
      if (p) errs.push(Math.hypot(p[0] - tr.x[k], p[1] - tr.y[k]) * scale);
    }
    if (errs.length >= 3) { errs.sort((a, b) => a - b); per.push(errs[errs.length >> 1]); }
  }
  if (!per.length) return { tracks: near.length, frames: 0 };
  const sorted = [...per].sort((a, b) => a - b);
  const r2 = (v) => Math.round(v * 100) / 100;
  return { tracks: near.length, frames: per.length, meanPx: r2(per.reduce((a, b) => a + b, 0) / per.length), p95Px: r2(sorted[Math.floor(sorted.length * 0.95)]), maxPx: r2(sorted[sorted.length - 1]) };
}
