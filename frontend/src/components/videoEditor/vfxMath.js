/*
 * VFX on footage — small dense linear algebra and two-view geometry, written from the textbooks.
 *
 *   Hartley & Zisserman, "Multiple View Geometry", 2nd ed.: essential-matrix decomposition (9.6),
 *     linear triangulation (12.2), DLT camera resection (7.1), polar decomposition for a rotation.
 *   D. Nistér, "An efficient solution to the five-point relative pose problem", PAMI 2004: the 10x20
 *     elimination and the 10th-degree polynomial in z. Built here with generic polynomial arithmetic so the
 *     coefficients are never typed by hand.
 *
 * Pure JS, no dependencies, an ES module for the camera-tracking worker and node (ported from the lab,
 * html/vfx-lab/vfx-math.js, unchanged maths). Matrices are row-major Float64Arrays.
 */

// ── 3-vectors and 3x3 ────────────────────────────────────────────────────────────────────────
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => Math.hypot(a[0], a[1], a[2]);
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const unit3 = (a) => { const n = norm3(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

function mul33(A, B) {
  const C = new Float64Array(9);
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) {
    C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  }
  return C;
}
const T33 = (A) => Float64Array.of(A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]);
const mv33 = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
const mtv33 = (A, v) => [A[0] * v[0] + A[3] * v[1] + A[6] * v[2], A[1] * v[0] + A[4] * v[1] + A[7] * v[2], A[2] * v[0] + A[5] * v[1] + A[8] * v[2]];
const det33 = (A) => A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
const I33 = () => Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
const skew = (v) => Float64Array.of(0, -v[2], v[1], v[2], 0, -v[0], -v[1], v[0], 0);

/** Rotation from an axis-angle vector (Rodrigues). */
function expSO3(w) {
  const th = norm3(w);
  if (th < 1e-12) return Float64Array.of(1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1);
  const k = [w[0] / th, w[1] / th, w[2] / th];
  const c = Math.cos(th); const s = Math.sin(th); const v = 1 - c;
  return Float64Array.of(
    c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * s, k[0] * k[2] * v + k[1] * s,
    k[1] * k[0] * v + k[2] * s, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * s,
    k[2] * k[0] * v - k[1] * s, k[2] * k[1] * v + k[0] * s, c + k[2] * k[2] * v,
  );
}
/** Axis-angle vector of a rotation. */
function logSO3(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2));
  const th = Math.acos(c);
  if (th < 1e-9) return [(R[7] - R[5]) / 2, (R[2] - R[6]) / 2, (R[3] - R[1]) / 2];
  if (Math.PI - th < 1e-6) {
    // near pi: axis from the diagonal
    const x = Math.sqrt(Math.max(0, (R[0] + 1) / 2));
    const y = Math.sqrt(Math.max(0, (R[4] + 1) / 2)) * (R[1] >= 0 ? 1 : -1);
    const z = Math.sqrt(Math.max(0, (R[8] + 1) / 2)) * (R[2] >= 0 ? 1 : -1);
    return scale3(unit3([x, y, z]), th);
  }
  const s = th / (2 * Math.sin(th));
  return [(R[7] - R[5]) * s, (R[2] - R[6]) * s, (R[3] - R[1]) * s];
}
const rotAngleDeg = (R) => norm3(logSO3(R)) * 180 / Math.PI;

/** Quaternion (w,x,y,z) of a rotation matrix. */
function quatFromR(R) {
  const tr = R[0] + R[4] + R[8];
  let w; let x; let y; let z;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s; x = (R[7] - R[5]) * s; y = (R[2] - R[6]) * s; z = (R[3] - R[1]) * s;
  } else if (R[0] > R[4] && R[0] > R[8]) {
    const s = 2 * Math.sqrt(1 + R[0] - R[4] - R[8]);
    w = (R[7] - R[5]) / s; x = 0.25 * s; y = (R[1] + R[3]) / s; z = (R[2] + R[6]) / s;
  } else if (R[4] > R[8]) {
    const s = 2 * Math.sqrt(1 + R[4] - R[0] - R[8]);
    w = (R[2] - R[6]) / s; x = (R[1] + R[3]) / s; y = 0.25 * s; z = (R[5] + R[7]) / s;
  } else {
    const s = 2 * Math.sqrt(1 + R[8] - R[0] - R[4]);
    w = (R[3] - R[1]) / s; x = (R[2] + R[6]) / s; y = (R[5] + R[7]) / s; z = 0.25 * s;
  }
  const n = Math.hypot(w, x, y, z);
  return [w / n, x / n, y / n, z / n];
}
function RFromQuat(q) {
  const [w, x, y, z] = q;
  return Float64Array.of(
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  );
}
function slerpR(Ra, Rb, u) {
  const d = logSO3(mul33(Rb, T33(Ra)));
  return mul33(expSO3(scale3(d, u)), Ra);
}

// ── Symmetric eigen (cyclic Jacobi) ─────────────────────────────────────────────────────────
/** Eigen-decomposition of a symmetric n x n matrix. Returns ascending values and column vectors (vecs[k] = k-th). */
function eigSym(Ain, n) {
  const A = Float64Array.from(Ain);
  const V = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) V[i * n + i] = 1;
  for (let sweep = 0; sweep < 60; sweep += 1) {
    let off = 0;
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) off += A[p * n + q] * A[p * n + q];
    if (off < 1e-30) break;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const apq = A[p * n + q];
        if (Math.abs(apq) < 1e-300) continue;
        const app = A[p * n + p]; const aqq = A[q * n + q];
        const theta = (aqq - app) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1); const s = t * c;
        for (let k = 0; k < n; k += 1) {
          const akp = A[k * n + p]; const akq = A[k * n + q];
          A[k * n + p] = c * akp - s * akq; A[k * n + q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k += 1) {
          const apk = A[p * n + k]; const aqk = A[q * n + k];
          A[p * n + k] = c * apk - s * aqk; A[q * n + k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k += 1) {
          const vkp = V[k * n + p]; const vkq = V[k * n + q];
          V[k * n + p] = c * vkp - s * vkq; V[k * n + q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[a * n + a] - A[b * n + b]);
  return {
    values: idx.map((i) => A[i * n + i]),
    vectors: idx.map((i) => { const v = new Float64Array(n); for (let k = 0; k < n; k += 1) v[k] = V[k * n + i]; return v; }),
  };
}

/** SVD of a 3x3: A = U diag(s) V^T with U, V proper rotations (the sign goes into s[2]). */
function svd33(A) {
  const AtA = mul33(T33(A), A);
  const { values, vectors } = eigSym(AtA, 3);
  // descending
  let v1 = Array.from(vectors[2]); let v2 = Array.from(vectors[1]);
  let v3 = cross3(v1, v2);
  const s1 = Math.sqrt(Math.max(0, values[2])); const s2 = Math.sqrt(Math.max(0, values[1]));
  let u1 = mv33(A, v1); const n1 = norm3(u1); u1 = n1 > 1e-300 ? scale3(u1, 1 / n1) : [1, 0, 0];
  let u2 = mv33(A, v2); u2 = sub3(u2, scale3(u1, dot3(u1, u2)));
  const n2 = norm3(u2);
  if (n2 > 1e-14 * Math.max(1, n1)) u2 = scale3(u2, 1 / n2);
  else { u2 = unit3(cross3(u1, Math.abs(u1[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])); }
  const u3 = cross3(u1, u2);
  const s3 = dot3(u3, mv33(A, v3));
  const U = Float64Array.of(u1[0], u2[0], u3[0], u1[1], u2[1], u3[1], u1[2], u2[2], u3[2]);
  const V = Float64Array.of(v1[0], v2[0], v3[0], v1[1], v2[1], v3[1], v1[2], v2[2], v3[2]);
  return { U, s: [s1, s2, s3], V };
}
/** The rotation nearest to A (polar decomposition). */
function nearestRotation(A) {
  const { U, V } = svd33(A);
  const R = mul33(U, T33(V));
  if (det33(R) < 0) { // cannot happen with proper U, V, kept as a guard
    for (let i = 0; i < 3; i += 1) U[i * 3 + 2] *= -1;
    return mul33(U, T33(V));
  }
  return R;
}

/** Solve the symmetric positive (semi-)definite system A x = b in place by Cholesky; returns x or null. */
function cholSolve(A, b, n) {
  const L = Float64Array.from(A);
  for (let j = 0; j < n; j += 1) {
    let d = L[j * n + j];
    for (let k = 0; k < j; k += 1) d -= L[j * n + k] * L[j * n + k];
    if (!(d > 1e-300)) return null;
    d = Math.sqrt(d);
    L[j * n + j] = d;
    for (let i = j + 1; i < n; i += 1) {
      let s = L[i * n + j];
      for (let k = 0; k < j; k += 1) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = s / d;
    }
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    let s = b[i];
    for (let k = 0; k < i; k += 1) s -= L[i * n + k] * y[k];
    y[i] = s / L[i * n + i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = y[i];
    for (let k = i + 1; k < n; k += 1) s -= L[k * n + i] * x[k];
    x[i] = s / L[i * n + i];
  }
  return x;
}
/** Inverse of a symmetric positive-definite 3x3 (row-major), or null. */
function inv33sym(A) {
  const d = det33(A);
  if (!(Math.abs(d) > 1e-300)) return null;
  const i = 1 / d;
  return Float64Array.of(
    (A[4] * A[8] - A[5] * A[7]) * i, (A[2] * A[7] - A[1] * A[8]) * i, (A[1] * A[5] - A[2] * A[4]) * i,
    (A[5] * A[6] - A[3] * A[8]) * i, (A[0] * A[8] - A[2] * A[6]) * i, (A[2] * A[3] - A[0] * A[5]) * i,
    (A[3] * A[7] - A[4] * A[6]) * i, (A[1] * A[6] - A[0] * A[7]) * i, (A[0] * A[4] - A[1] * A[3]) * i,
  );
}

// ── Polynomials in (x, y, z) of degree <= 3, for the five-point problem ──────────────────────
// Monomial order of Nistér's 10x20 matrix: the first ten are eliminated, the last ten stay.
const MONO = [
  [3, 0, 0], [0, 3, 0], [2, 1, 0], [1, 2, 0], [2, 0, 1], [2, 0, 0], [0, 2, 1], [0, 2, 0], [1, 1, 1], [1, 1, 0],
  [1, 0, 2], [1, 0, 1], [1, 0, 0], [0, 1, 2], [0, 1, 1], [0, 1, 0], [0, 0, 3], [0, 0, 2], [0, 0, 1], [0, 0, 0],
];
const MKEY = new Int16Array(64).fill(-1);
MONO.forEach((m, i) => { MKEY[m[0] * 16 + m[1] * 4 + m[2]] = i; });
const PIDX = (() => {
  const t = new Int8Array(400).fill(-1);
  for (let i = 0; i < 20; i += 1) for (let j = 0; j < 20; j += 1) {
    const e0 = MONO[i][0] + MONO[j][0]; const e1 = MONO[i][1] + MONO[j][1]; const e2 = MONO[i][2] + MONO[j][2];
    if (e0 + e1 + e2 <= 3) t[i * 20 + j] = MKEY[e0 * 16 + e1 * 4 + e2];
  }
  return t;
})();
function pmul(a, b) {
  const c = new Float64Array(20);
  for (let i = 0; i < 20; i += 1) {
    const ai = a[i]; if (ai === 0) continue;
    for (let j = 0; j < 20; j += 1) {
      const bj = b[j]; if (bj === 0) continue;
      const k = PIDX[i * 20 + j];
      if (k < 0) throw new Error('degree overflow');
      c[k] += ai * bj;
    }
  }
  return c;
}
const padd = (a, b, s = 1) => { const c = new Float64Array(20); for (let i = 0; i < 20; i += 1) c[i] = a[i] + s * b[i]; return c; };
const pscale = (a, s) => { const c = new Float64Array(20); for (let i = 0; i < 20; i += 1) c[i] = a[i] * s; return c; };

// ── Polynomials in one variable (coefficients low -> high) ──────────────────────────────────
const zmul = (a, b) => { const c = new Float64Array(a.length + b.length - 1); for (let i = 0; i < a.length; i += 1) for (let j = 0; j < b.length; j += 1) c[i + j] += a[i] * b[j]; return c; };
const zadd = (a, b, s = 1) => { const n = Math.max(a.length, b.length); const c = new Float64Array(n); for (let i = 0; i < n; i += 1) c[i] = (a[i] || 0) + s * (b[i] || 0); return c; };
const zeval = (a, x) => { let v = 0; for (let i = a.length - 1; i >= 0; i -= 1) v = v * x + a[i]; return v; };

/** Real roots of a polynomial: sign changes on a tan-spaced grid over the whole real line, then a
 *  safeguarded Newton/bisection inside each bracket. */
const ROOT_GRID = (() => {
  const n = 720; const lim = Math.PI / 2 - 1e-6; const g = new Float64Array(n + 1);
  for (let k = 0; k <= n; k += 1) g[k] = Math.tan(-lim + (2 * lim * k) / n);
  return g;
})();
function realRoots(p) {
  let deg = p.length - 1;
  let scale = 0;
  for (let i = 0; i <= deg; i += 1) scale = Math.max(scale, Math.abs(p[i]));
  if (!(scale > 0)) return [];
  while (deg > 0 && Math.abs(p[deg]) < 1e-14 * scale) deg -= 1;
  if (deg < 1) return [];
  const q = p.subarray ? p.subarray(0, deg + 1) : p.slice(0, deg + 1);
  const dq = new Float64Array(deg);
  for (let i = 1; i <= deg; i += 1) dq[i - 1] = i * q[i];
  const roots = [];
  const G = ROOT_GRID;
  let x0 = G[0]; let f0 = zeval(q, x0);
  for (let k = 1; k < G.length; k += 1) {
    const x1 = G[k];
    const f1 = zeval(q, x1);
    if (f0 === 0) roots.push(x0);
    else if (f0 * f1 < 0) {
      let a = x0; let b = x1; let fa = f0;
      let x = 0.5 * (a + b);
      for (let it = 0; it < 60; it += 1) {
        const fx = zeval(q, x);
        if (fx === 0) break;
        if (fa * fx < 0) b = x; else { a = x; fa = fx; }
        const d = zeval(dq, x);
        let nx = d !== 0 ? x - fx / d : NaN;
        if (!(nx > a && nx < b)) nx = 0.5 * (a + b);
        if (Math.abs(nx - x) <= 1e-15 * Math.max(1, Math.abs(x))) { x = nx; break; }
        x = nx;
      }
      roots.push(x);
    }
    x0 = x1; f0 = f1;
  }
  return roots;
}

/** Null space (dimension n - r) of an r x n matrix by Gauss-Jordan with full pivoting. Rows of the result. */
function nullSpace(M, r, n) {
  const A = Float64Array.from(M);
  const piv = []; const colPerm = Array.from({ length: n }, (_, i) => i);
  let rank = 0;
  for (let k = 0; k < r; k += 1) {
    let best = 0; let bi = -1; let bj = -1;
    for (let i = k; i < r; i += 1) for (let j = k; j < n; j += 1) {
      const v = Math.abs(A[i * n + colPerm[j]]); if (v > best) { best = v; bi = i; bj = j; }
    }
    if (best < 1e-12) break;
    if (bi !== k) for (let j = 0; j < n; j += 1) { const t = A[k * n + j]; A[k * n + j] = A[bi * n + j]; A[bi * n + j] = t; }
    const tc = colPerm[k]; colPerm[k] = colPerm[bj]; colPerm[bj] = tc;
    const c = colPerm[k];
    const pv = A[k * n + c];
    for (let j = 0; j < n; j += 1) A[k * n + j] /= pv;
    for (let i = 0; i < r; i += 1) {
      if (i === k) continue;
      const f = A[i * n + c]; if (f === 0) continue;
      for (let j = 0; j < n; j += 1) A[i * n + j] -= f * A[k * n + j];
    }
    piv.push(c); rank += 1;
  }
  const free = colPerm.slice(rank);
  return free.map((fc) => {
    const v = new Float64Array(n);
    v[fc] = 1;
    for (let k = 0; k < rank; k += 1) v[piv[k]] = -A[k * n + fc];
    let nv = 0; for (let j = 0; j < n; j += 1) nv += v[j] * v[j]; nv = Math.sqrt(nv);
    for (let j = 0; j < n; j += 1) v[j] /= nv;
    return v;
  });
}

/**
 * Nistér's five-point relative pose. x1, x2: five NORMALIZED points each ([x, y], z = 1). Returns the
 * essential matrices E (row-major) with x2^T E x1 = 0, up to 10.
 */
function fivePoint(x1, x2) {
  const Q = new Float64Array(45);
  for (let i = 0; i < 5; i += 1) {
    const a = [x1[i][0], x1[i][1], 1]; const b = [x2[i][0], x2[i][1], 1];
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) Q[i * 9 + r * 3 + c] = b[r] * a[c];
  }
  const ns = nullSpace(Q, 5, 9);
  if (ns.length !== 4) return [];
  const [X, Y, Z, W] = ns;
  // E_k as a linear polynomial x X_k + y Y_k + z Z_k + W_k
  const E = [];
  for (let k = 0; k < 9; k += 1) {
    const p = new Float64Array(20); p[12] = X[k]; p[15] = Y[k]; p[18] = Z[k]; p[19] = W[k]; E.push(p);
  }
  const e = (i, j) => E[i * 3 + j];
  const rows = [];
  // det(E) = 0
  let det = pmul(e(0, 0), padd(pmul(e(1, 1), e(2, 2)), pmul(e(1, 2), e(2, 1)), -1));
  det = padd(det, pmul(e(0, 1), padd(pmul(e(1, 0), e(2, 2)), pmul(e(1, 2), e(2, 0)), -1)), -1);
  det = padd(det, pmul(e(0, 2), padd(pmul(e(1, 0), e(2, 1)), pmul(e(1, 1), e(2, 0)), -1)));
  rows.push(det);
  // 2 E E^T E - tr(E E^T) E = 0
  const EEt = [];
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) {
    let s = new Float64Array(20);
    for (let k = 0; k < 3; k += 1) s = padd(s, pmul(e(i, k), e(j, k)));
    EEt.push(s);
  }
  const tr = padd(padd(EEt[0], EEt[4]), EEt[8]);
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) {
    let s = new Float64Array(20);
    for (let k = 0; k < 3; k += 1) s = padd(s, pscale(pmul(EEt[i * 3 + k], e(k, j)), 2));
    s = padd(s, pmul(tr, e(i, j)), -1);
    rows.push(s);
  }
  // Gauss-Jordan on the 10 x 20 matrix over its first ten columns
  const A = rows.map((r) => Float64Array.from(r));
  for (let c = 0; c < 10; c += 1) {
    let bi = c; let bv = Math.abs(A[c][c]);
    for (let i = c + 1; i < 10; i += 1) if (Math.abs(A[i][c]) > bv) { bv = Math.abs(A[i][c]); bi = i; }
    if (bv < 1e-12) return [];
    if (bi !== c) { const t = A[c]; A[c] = A[bi]; A[bi] = t; }
    const pv = A[c][c];
    for (let j = 0; j < 20; j += 1) A[c][j] /= pv;
    for (let i = 0; i < 10; i += 1) {
      if (i === c) continue;
      const f = A[i][c]; if (f === 0) continue;
      for (let j = 0; j < 20; j += 1) A[i][j] -= f * A[c][j];
    }
  }
  // <k> = row(x^2 z) - z row(x^2), <l> = row(y^2 z) - z row(y^2), <m> = row(xyz) - z row(xy)
  const brow = (ra, rb) => {
    const a = A[ra]; const b = A[rb];
    const cx = Float64Array.of(a[12], a[11] - b[12], a[10] - b[11], -b[10]);
    const cy = Float64Array.of(a[15], a[14] - b[15], a[13] - b[14], -b[13]);
    const c1 = Float64Array.of(a[19], a[18] - b[19], a[17] - b[18], a[16] - b[17], -b[16]);
    return [cx, cy, c1];
  };
  const B = [brow(4, 5), brow(6, 7), brow(8, 9)];
  const minor = (r1, r2, c1, c2) => zadd(zmul(B[r1][c1], B[r2][c2]), zmul(B[r1][c2], B[r2][c1]), -1);
  let n = zmul(B[0][0], minor(1, 2, 1, 2));
  n = zadd(n, zmul(B[0][1], minor(1, 2, 0, 2)), -1);
  n = zadd(n, zmul(B[0][2], minor(1, 2, 0, 1)));
  const zs = realRoots(n);
  // A planar scene puts DOUBLE roots in n(z) (the two solutions of the plane's homography meet), and noise
  // turns a double root into a complex pair: neither crosses zero. So the minima of |n| that come close to
  // zero count as roots too; a wrong one only costs RANSAC one extra hypothesis to score.
  const dn = new Float64Array(n.length - 1);
  for (let i = 1; i < n.length; i += 1) dn[i - 1] = i * n[i];
  for (const r of realRoots(dn)) {
    const v = zeval(n, r);
    let mag = 0; let pw = 1;
    for (let i = 0; i < n.length; i += 1) { mag += Math.abs(n[i]) * pw; pw *= Math.abs(r); }
    if (Math.abs(v) < 2e-3 * mag && !zs.some((z) => Math.abs(z - r) < 1e-7 * Math.max(1, Math.abs(r)))) zs.push(r);
  }
  const out = [];
  const emit = (x, y, z) => {
    const Em = new Float64Array(9);
    for (let k = 0; k < 9; k += 1) Em[k] = x * X[k] + y * Y[k] + z * Z[k] + W[k];
    let nE = 0; for (let k = 0; k < 9; k += 1) nE += Em[k] * Em[k]; nE = Math.sqrt(nE);
    if (!(nE > 0) || !Number.isFinite(nE)) return;
    for (let k = 0; k < 9; k += 1) Em[k] /= nE;
    out.push(Em);
  };
  for (const z of zs) {
    const Bz = B.map((row) => row.map((p) => zeval(p, z)));
    const c01 = cross3(Bz[0], Bz[1]); const c02 = cross3(Bz[0], Bz[2]); const c12 = cross3(Bz[1], Bz[2]);
    let v = c01; let best = norm3(c01);
    if (norm3(c02) > best) { v = c02; best = norm3(c02); }
    if (norm3(c12) > best) { v = c12; best = norm3(c12); }
    if (Math.abs(v[2]) > 1e-14 * best) emit(v[0] / v[2], v[1] / v[2], z);
    // At a double root B(z) drops to rank 1: (x, y) is only known to lie on a line. Walk that line and
    // keep the points where det(E) = 0 (a cubic along it).
    const { s, V } = svd33(Float64Array.from([...Bz[0], ...Bz[1], ...Bz[2]]));
    if (s[1] < 1e-3 * s[0]) {
      const a = V[0]; const b = V[3]; const c = V[6];         // first right singular vector: a x + b y + c = 0
      const at = Math.abs(b) > Math.abs(a)
        ? (u) => [u, -(c + a * u) / b]
        : (u) => [-(c + b * u) / a, u];
      // On a plane det(E) can vanish along the whole line, so the line is searched with ALL ten cubic
      // constraints: the minima of their sum of squares (degree 6 in u).
      const consAt = (u) => {
        const [x, y] = at(u);
        const Em = new Float64Array(9);
        for (let k = 0; k < 9; k += 1) Em[k] = x * X[k] + y * Y[k] + z * Z[k] + W[k];
        const EEtm = mul33(Em, T33(Em));
        const trm = EEtm[0] + EEtm[4] + EEtm[8];
        const C = mul33(EEtm, Em);
        const r = [det33(Em)];
        for (let k = 0; k < 9; k += 1) r.push(2 * C[k] - trm * Em[k]);
        return r;
      };
      const us = [-1, 0, 1, 2]; const S = us.map(consAt);
      let f = new Float64Array(7);
      for (let k = 0; k < 10; k += 1) {
        const d = S.map((r) => r[k]);
        const c0 = d[1];
        const c3 = (d[3] - 3 * d[2] + 3 * d[1] - d[0]) / 6;
        const c2 = (d[2] + d[0] - 2 * d[1]) / 2;
        const c1 = d[2] - c0 - c2 - c3;
        const cub = Float64Array.of(c0, c1, c2, c3);
        f = zadd(f, zmul(cub, cub));
      }
      const df = new Float64Array(6);
      for (let i = 1; i < 7; i += 1) df[i - 1] = i * f[i];
      for (const u of realRoots(df)) {
        if (zeval(f, u) < 1e-6 * Math.max(1e-30, zeval(f, 0) + zeval(f, 1))) { const [x, y] = at(u); emit(x, y, z); }
      }
    }
  }
  return out;
}

/** Sampson distance (squared, normalized units) of x2^T E x1. */
function sampson2(E, a, b) {
  const Ex1 = [E[0] * a[0] + E[1] * a[1] + E[2], E[3] * a[0] + E[4] * a[1] + E[5], E[6] * a[0] + E[7] * a[1] + E[8]];
  const Etx2 = [E[0] * b[0] + E[3] * b[1] + E[6], E[1] * b[0] + E[4] * b[1] + E[7], E[2] * b[0] + E[5] * b[1] + E[8]];
  const r = b[0] * Ex1[0] + b[1] * Ex1[1] + Ex1[2];
  const d = Ex1[0] * Ex1[0] + Ex1[1] * Ex1[1] + Etx2[0] * Etx2[0] + Etx2[1] * Etx2[1];
  return d > 0 ? (r * r) / d : Infinity;
}

/** The four (R, t) of an essential matrix, ||t|| = 1. Camera 1 = [I|0], camera 2 = [R|t]. */
function decomposeE(E) {
  const { U, V } = svd33(E);
  const Wm = Float64Array.of(0, -1, 0, 1, 0, 0, 0, 0, 1);
  const R1 = mul33(mul33(U, Wm), T33(V));
  const R2 = mul33(mul33(U, T33(Wm)), T33(V));
  const t = [U[2], U[5], U[8]];
  return [[R1, t], [R1, scale3(t, -1)], [R2, t], [R2, scale3(t, -1)]];
}

/** Linear (DLT) triangulation from N views. Ps: 3x4 row-major (12) in normalized camera coordinates. */
function triangulateDLT(Ps, xs) {
  const AtA = new Float64Array(16);
  for (let v = 0; v < Ps.length; v += 1) {
    const P = Ps[v]; const [x, y] = xs[v];
    const r1 = [x * P[8] - P[0], x * P[9] - P[1], x * P[10] - P[2], x * P[11] - P[3]];
    const r2 = [y * P[8] - P[4], y * P[9] - P[5], y * P[10] - P[6], y * P[11] - P[7]];
    for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) AtA[i * 4 + j] += r1[i] * r1[j] + r2[i] * r2[j];
  }
  const { vectors } = eigSym(AtA, 4);
  const h = vectors[0];
  if (Math.abs(h[3]) < 1e-12) return null;
  return [h[0] / h[3], h[1] / h[3], h[2] / h[3]];
}
const Pmat = (R, t) => Float64Array.of(R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2]);

/** Pick the (R, t) of E that puts the most points in front of both cameras. */
function chooseRT(E, x1, x2, idx) {
  const P0 = Pmat(I33(), [0, 0, 0]);
  let best = null;
  for (const [R, t] of decomposeE(E)) {
    const P1 = Pmat(R, t);
    let good = 0;
    for (const i of idx) {
      const X = triangulateDLT([P0, P1], [x1[i], x2[i]]);
      if (!X) continue;
      const z2 = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
      if (X[2] > 0 && z2 > 0) good += 1;
    }
    if (!best || good > best.good) best = { R, t, good };
  }
  return best;
}

/** DLT camera resection from >= 6 normalized 2D-3D pairs: R, t (H&Z 7.1 + polar decomposition). */
function pnpDLT(X3, x2) {
  const n = X3.length;
  if (n < 6) return null;
  // normalize 3D points
  let cx = 0; let cy = 0; let cz = 0;
  for (const X of X3) { cx += X[0]; cy += X[1]; cz += X[2]; }
  cx /= n; cy /= n; cz /= n;
  let sd = 0;
  for (const X of X3) sd += Math.hypot(X[0] - cx, X[1] - cy, X[2] - cz);
  const s = (Math.sqrt(3) * n) / (sd || 1);
  const AtA = new Float64Array(144);
  const r = new Float64Array(12);
  for (let i = 0; i < n; i += 1) {
    const X = [(X3[i][0] - cx) * s, (X3[i][1] - cy) * s, (X3[i][2] - cz) * s, 1];
    const [u, v] = x2[i];
    for (let pass = 0; pass < 2; pass += 1) {
      r.fill(0);
      if (pass === 0) { for (let k = 0; k < 4; k += 1) { r[k] = X[k]; r[8 + k] = -u * X[k]; } }
      else { for (let k = 0; k < 4; k += 1) { r[4 + k] = X[k]; r[8 + k] = -v * X[k]; } }
      for (let a = 0; a < 12; a += 1) { const ra = r[a]; if (ra === 0) continue; for (let b = 0; b < 12; b += 1) AtA[a * 12 + b] += ra * r[b]; }
    }
  }
  const { vectors } = eigSym(AtA, 12);
  const p = vectors[0];
  // P' acts on normalized X: P = P' T, T = [sI, -s c; 0 1]
  const M = Float64Array.of(p[0] * s, p[1] * s, p[2] * s, p[4] * s, p[5] * s, p[6] * s, p[8] * s, p[9] * s, p[10] * s);
  const p4 = [p[3] - s * (p[0] * cx + p[1] * cy + p[2] * cz), p[7] - s * (p[4] * cx + p[5] * cy + p[6] * cz), p[11] - s * (p[8] * cx + p[9] * cy + p[10] * cz)];
  let sign = det33(M) < 0 ? -1 : 1;
  const Ms = M.map((v) => v * sign);
  const { s: sv } = svd33(Ms);
  const lam = (sv[0] + sv[1] + sv[2]) / 3;
  const R = nearestRotation(Ms);
  const t = scale3(p4, sign / lam);
  // cheirality: most points in front
  let front = 0;
  for (const X of X3) if (R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2] > 0) front += 1;
  if (front < n / 2) return null;
  return { R, t };
}

/** Least-squares plane through points: { n (unit), d } with n.X + d = 0. */
function fitPlane(P) {
  const n = P.length;
  let cx = 0; let cy = 0; let cz = 0;
  for (const X of P) { cx += X[0]; cy += X[1]; cz += X[2]; }
  cx /= n; cy /= n; cz /= n;
  const C = new Float64Array(9);
  for (const X of P) {
    const d = [X[0] - cx, X[1] - cy, X[2] - cz];
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) C[i * 3 + j] += d[i] * d[j];
  }
  const { vectors } = eigSym(C, 3);
  const nv = Array.from(vectors[0]);
  return { n: nv, d: -(nv[0] * cx + nv[1] * cy + nv[2] * cz), c: [cx, cy, cz] };
}

/** Similarity aligning A onto B (Umeyama): B ~ s R A + t. */
function umeyama(A, B, withScale = true) {
  const n = A.length;
  const ma = [0, 0, 0]; const mb = [0, 0, 0];
  for (let i = 0; i < n; i += 1) for (let k = 0; k < 3; k += 1) { ma[k] += A[i][k] / n; mb[k] += B[i][k] / n; }
  const S = new Float64Array(9); let va = 0;
  for (let i = 0; i < n; i += 1) {
    const a = sub3(A[i], ma); const b = sub3(B[i], mb);
    va += dot3(a, a) / n;
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) S[r * 3 + c] += (b[r] * a[c]) / n;
  }
  const { U, s, V } = svd33(S);
  const R = mul33(U, T33(V));
  const scale = withScale ? (s[0] + s[1] + s[2]) / (va || 1) : 1;
  const t = sub3(mb, scale3(mv33(R, ma), scale));
  return { s: scale, R, t };
}

/** Mulberry32 — a seeded PRNG so every lab run is repeatable. */
function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rnd) => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
const quantile = (arr, q) => { if (!arr.length) return NaN; const a = Float64Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))]; };
const meanOf = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : NaN);

export {
  dot3, cross3, norm3, sub3, add3, scale3, unit3, mul33, T33, mv33, mtv33, det33, I33, skew,
  expSO3, logSO3, rotAngleDeg, quatFromR, RFromQuat, slerpR,
  eigSym, svd33, nearestRotation, cholSolve, inv33sym,
  zmul, zadd, zeval, realRoots, nullSpace,
  fivePoint, sampson2, decomposeE, triangulateDLT, Pmat, chooseRT, pnpDLT, fitPlane, umeyama,
  rng, gauss, quantile, meanOf,
};
