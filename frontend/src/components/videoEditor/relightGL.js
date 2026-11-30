/*
 * Depth Relight · the renderer (look-dev: html/INTERFACE/capture-relight-lab/relight-gl.js). WebGL 2 of its own, on a canvas
 * the engine hands to three as the AR layer's picture (engine/relightPass.js), so it works the same under either backend.
 *
 * The footage is relit by the phone's own LiDAR, never a mesh: passes over the picture (1–2c at relightPassSize's: ≤ 480 px).
 *   1 depth    the LiDAR record (metres and confidence, the sensor's way up) read through the AR layer's lens at every pixel and
 *              snapped to the footage's edges: a 9 × 9 joint bilateral filter in inverse depth, the footage's colour deciding
 *              which LiDAR pixels belong to this one (the LiDAR's edges are ~2 of its pixels soft and off the picture's), each
 *              weighted by its confidence
 *   2 surface  a normal per pixel from the slope of that depth (on each axis the side with the smaller jump, so an edge does not
 *              bend it; two reaches averaged), replaced by a measured surface's own normal where the depth lies on it and the
 *              pixel faces the way it does, within the surface's measured box (flat stays flat; the desk's front lip, near the
 *              desk's plane in depth but facing the camera, keeps its own); and contact occlusion from the depth round it
 *   2b shadow  per light (four: RGBA), how open the way to it is, marched through the depth with a per-pixel jitter
 *   2c blur    that, across then down, kept to one surface (a depth step stops it): soft shadows without grain
 *   3 light    footage × (the room's own light, dimmed and tinted, × occlusion + each light: Lambert with wrap, its falloff, a
 *              lamp's beam, its shadow) + a little gloss. The added light rolls off toward white so it never clips, and with
 *              nothing added the picture is the footage itself.
 * Camera space: metres, x right, y DOWN, z along the view; a picture point p (0–1) has the ray ((p · foot − (cx, cy)) / f, 1).
 *
 *   const r = createRelightRenderer(canvas, { lens: { f, cx, cy, k1 } (the sensor's lens, upright px), sensor: [W, H],
 *     rotation, depthSize: [w, h], pinhole: { f, cx, cy }, foot: [w, h] (the size the pinhole is in) })  → null without WebGL 2
 *     and float targets
 *   r.setFrame(source, width, height, metresAndConfidence)   (Float32Array w × h × 2, confidence 0–1; Steady depth:
 *     relightSteady.js). The canvas takes the source's size, the passes relightPassSize's.
 *   r.render({ planes (≤ 8, camera metres: { n, d, c, u, v, box }: packPlanes), lights (≤ 4), room, ao, snap, planeTol, split,
 *     view })  → ms (CPU side)
 *     a light: { v (place, or a sun's direction), sun, aim, beam (°, 180 all round), color (linear × intensity), reach (m: where
 *     it falls to half), shadows (0–1), soft, wrap, gloss }
 */
export const RELIGHT_MAX_PLANES = 8;
export const RELIGHT_MAX_LIGHTS = 4;
// The passes' kernels (edge snap, slopes, contact shadows, the shadow blur) are counted in pass pixels and were tuned in the
// lab at 270 × 480 on a 540 × 960 picture: at half of a 1080 × 1920 picture each covered half as much and the normals came
// out twice as noisy (the desk's lip speckled). The passes keep the lab's size whatever the picture's; the edge-snap guide
// reads the picture at the lab's sharpness (mip 1.5 of a 960 px picture).
export const RELIGHT_PASS_LONG = 480;
const GUIDE_LOD_AT_960 = 1.5;
const BOX_FADE_M = 0.08;
/** The passes' size for a picture of w × h: { rw, rh, lod (the edge-snap guide's mip level) }. */
export function relightPassSize(w, h) {
  const long = Math.max(w, h);
  const k = Math.min(0.5, RELIGHT_PASS_LONG / long);
  return { rw: Math.max(1, Math.round(w * k)), rh: Math.max(1, Math.round(h * k)), lod: Math.max(0, GUIDE_LOD_AT_960 + Math.log2(long / 960)) };
}

const VS = `#version 300 es
out vec2 v;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// a picture point p: (0, 0) top left, (1, 1) bottom right; a render target keeps the picture's top at its last row
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v;
out vec4 o;
uniform vec3 uPin;
uniform vec2 uFoot;
vec2 rt(vec2 p) { return vec2(p.x, 1.0 - p.y); }
vec3 rayOf(vec2 p) { return vec3((p * uFoot - uPin.yz) / uPin.x, 1.0); }
`;

const FS_DEPTH = `${HEAD}
uniform sampler2D uVideo;
uniform sampler2D uLidar;
uniform vec4 uLens;
uniform vec2 uSensor;
uniform int uRot;
uniform vec2 uOut;
uniform float uSnap;
uniform float uGuideLod;
vec2 toDepth(vec2 n) {
  float g = 1.0 + uLens.w * dot(n, n);
  vec2 up = uLens.x * n * g + uLens.yz;
  vec2 s = uRot == 90 ? vec2(up.y, uSensor.y - up.x) : uRot == 180 ? uSensor - up : uRot == 270 ? vec2(uSensor.x - up.y, up.x) : up;
  return s * vec2(textureSize(uLidar, 0)) / uSensor;
}
// bilinear between the four LiDAR pixels round d, in inverse depth, each by its confidence: (metres, confidence)
vec2 lidar(vec2 d) {
  ivec2 sz = textureSize(uLidar, 0);
  vec2 q = d - 0.5; vec2 b = floor(q); vec2 f = q - b; ivec2 i0 = ivec2(b);
  float sw = 0.0; float si = 0.0; float sc = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 off = ivec2(k & 1, k >> 1);
    vec2 t = texelFetch(uLidar, clamp(i0 + off, ivec2(0), sz - 1), 0).rg;
    if (t.r <= 0.0) continue;
    float w = (off.x == 1 ? f.x : 1.0 - f.x) * (off.y == 1 ? f.y : 1.0 - f.y) * (0.05 + t.g);
    sw += w; si += w / t.r; sc += w * t.g;
  }
  return sw > 0.0 ? vec2(sw / si, sc / sw) : vec2(0.0);
}
vec3 guide(vec2 px) { return textureLod(uVideo, px / uFoot, uGuideLod).rgb; }
void main() {
  vec2 px = rt(v) * uFoot;
  vec3 c0 = guide(px);
  float st = uFoot.x / uOut.x;
  float sw = 0.0; float si = 0.0;
  for (int j = -4; j <= 4; j++) {
    for (int i = -4; i <= 4; i++) {
      vec2 q = px + vec2(float(i), float(j)) * st;
      vec2 L = lidar(toDepth((q - uPin.yz) / uPin.x));
      if (L.x <= 0.0) continue;
      vec3 dc = guide(q) - c0;
      float w = exp(-float(i * i + j * j) * 0.125) * mix(1.0, exp(-dot(dc, dc) * 90.0), uSnap) * (0.05 + L.y);
      sw += w; si += w / L.x;
    }
  }
  o = vec4(sw > 1e-6 ? sw / si : 0.0, sw, 0.0, 1.0);
}`;

const FS_SURFACE = `${HEAD}
uniform sampler2D uDepth;
uniform vec4 uPlane[${RELIGHT_MAX_PLANES}];
uniform vec4 uPlaneC[${RELIGHT_MAX_PLANES}];
uniform vec4 uPlaneU[${RELIGHT_MAX_PLANES}];
uniform vec4 uPlaneV[${RELIGHT_MAX_PLANES}];
uniform vec4 uPlaneBox[${RELIGHT_MAX_PLANES}];
uniform int uPlanes;
uniform float uPlaneTol;
uniform vec2 uOut;
float dep(vec2 p) { return texture(uDepth, rt(p)).r; }
vec3 pos(vec2 p) { return dep(p) * rayOf(p); }
vec3 slopeNormal(vec2 p, vec3 C, vec2 e) {
  vec3 l = pos(p - vec2(e.x, 0.0)); vec3 r = pos(p + vec2(e.x, 0.0));
  vec3 u = pos(p - vec2(0.0, e.y)); vec3 d = pos(p + vec2(0.0, e.y));
  vec3 dx = abs(r.z - C.z) < abs(C.z - l.z) ? r - C : C - l;
  vec3 dy = abs(d.z - C.z) < abs(C.z - u.z) ? d - C : C - u;
  return normalize(cross(dy, dx));
}
void main() {
  vec2 p = rt(v);
  float D = dep(p);
  if (D <= 0.0) { o = vec4(0.0, 0.0, -1.0, 1.0); return; }
  vec3 r = rayOf(p);
  vec3 C = D * r;
  vec2 e = 1.0 / uOut;
  vec3 N = normalize(slopeNormal(p, C, e * 1.5) + slopeNormal(p, C, e * 4.0));
  if (dot(N, r) > 0.0) N = -N;
  float w = 0.0; vec3 bn = N;
  for (int k = 0; k < ${RELIGHT_MAX_PLANES}; k++) {
    if (k >= uPlanes || uPlaneTol <= 0.0) break;
    float den = dot(uPlane[k].xyz, r);
    if (abs(den) < 1e-4) continue;
    float z = uPlane[k].w / den;
    if (z <= 0.05) continue;
    vec3 pn = den > 0.0 ? -uPlane[k].xyz : uPlane[k].xyz;
    float wk = (1.0 - smoothstep(uPlaneTol * 0.5, uPlaneTol, abs(z - D) / D)) * smoothstep(0.5, 0.8, dot(N, pn));
    // only within the surface's measured box: a small plane (a screen) carried on past its edge flattened half the tablet
    // beside it, cut on a slant where the two met
    vec3 q = z * r - uPlaneC[k].xyz;
    vec2 ab = vec2(dot(q, uPlaneU[k].xyz), dot(q, uPlaneV[k].xyz));
    vec2 ob = max(uPlaneBox[k].xy - ab, ab - uPlaneBox[k].zw);
    wk *= 1.0 - smoothstep(0.0, ${BOX_FADE_M.toFixed(3)}, max(ob.x, ob.y));
    if (wk > w) { w = wk; bn = pn; }
  }
  N = normalize(mix(N, bn, w));
  float occ = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853982 + 0.39;
    vec2 dir = vec2(cos(a), sin(a));
    for (int s = 0; s < 2; s++) {
      vec3 Vq = pos(p + dir * e * (s == 0 ? 3.0 : 9.0)) - C;
      float l = length(Vq);
      if (l < 1e-4) continue;
      occ += max(0.0, dot(N, Vq) / l - 0.15) * (1.0 - smoothstep(0.06, 0.3, l));
    }
  }
  o = vec4(N, clamp(1.0 - occ / 8.0, 0.0, 1.0));
}`;

// the lights, shared by the shadow and light passes: uLPos xyz a point light's place (camera, metres) or a sun's direction
// toward it, w 0 point / 1 sun; uLAim xyz where a lamp points, w the cosine of its beam's half angle (−2: all round)
const LIGHTS = `
uniform int uLights;
uniform vec4 uLPos[4];
uniform vec4 uLAim[4];
vec3 toLight(int i, vec3 P, out float d) {
  if (uLPos[i].w < 0.5) { vec3 t = uLPos[i].xyz - P; d = length(t); return t / max(d, 1e-4); }
  d = 2.5; return uLPos[i].xyz;
}
float beam(int i, vec3 L) {
  if (uLAim[i].w < -1.0) return 1.0;
  float c = dot(-L, uLAim[i].xyz);
  float outer = uLAim[i].w;
  return smoothstep(outer, mix(outer, 1.0, 0.45), c);
}
`;

// 2b shadows: for each light, how open the way from the pixel to it is (1 open), marched through the depth; the march is
// jittered per pixel and the result blurred (2c), so 16 steps read as a soft shadow, not as bands or grain
const FS_SHADOW = `${HEAD}${LIGHTS}
uniform sampler2D uDepth;
uniform sampler2D uSurf;
uniform vec4 uLSoft;
uniform vec4 uLOn;
float dep(vec2 p) { return texture(uDepth, rt(p)).r; }
float ign(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }
float open(vec3 P0, vec3 L, float reach, float soft, float jit) {
  float occ = 0.0;
  for (int s = 0; s < 16; s++) {
    float t = 0.012 + reach * pow((float(s) + jit) / 16.0, 1.6);
    vec3 Q = P0 + L * t;
    if (Q.z < 0.05) break;
    vec2 q = (uPin.x * Q.xy / Q.z + uPin.yz) / uFoot;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
    float dq = dep(q);
    if (dq <= 0.0) continue;
    float gap = Q.z - dq - (0.006 + 0.012 * t);
    float thick = 0.08 + 0.4 * t;
    occ = max(occ, smoothstep(0.0, 0.004 + soft * t, gap) * (1.0 - smoothstep(thick, thick * 1.6, gap)));
  }
  return 1.0 - occ;
}
void main() {
  vec2 p = rt(v);
  float D = dep(p);
  vec4 res = vec4(1.0);
  if (D > 0.0) {
    vec3 N = normalize(texture(uSurf, rt(p)).xyz);
    vec3 P = D * rayOf(p);
    float jit = ign(gl_FragCoord.xy);
    for (int i = 0; i < 4; i++) {
      if (i >= uLights || uLOn[i] <= 0.0) continue;
      float d; vec3 L = toLight(i, P, d);
      if (dot(N, L) < -0.2 || beam(i, L) <= 0.0) continue;
      res[i] = open(P + N * 0.015 * D, L, min(d, 2.5), uLSoft[i], jit);
    }
  }
  o = res;
}`;

// 2c the shadows blurred along one axis, kept to the same surface (a depth step stops it)
const FS_BLUR = `${HEAD}
uniform sampler2D uSrc;
uniform sampler2D uDepth;
uniform vec2 uDir;
void main() {
  vec2 p = rt(v);
  float D = texture(uDepth, rt(p)).r;
  vec4 sum = vec4(0.0); float sw = 0.0;
  for (int k = -6; k <= 6; k++) {
    vec2 q = p + uDir * float(k);
    float Dq = texture(uDepth, rt(q)).r;
    float w = exp(-float(k * k) / 18.0) * exp(-pow((Dq - D) / max(0.02 * D, 1e-3), 2.0));
    sum += texture(uSrc, rt(q)) * w; sw += w;
  }
  o = sum / max(sw, 1e-5);
}`;

const FS_LIGHT = `${HEAD}${LIGHTS}
uniform sampler2D uVideo;
uniform sampler2D uDepth;
uniform sampler2D uSurf;
uniform sampler2D uShadow;
uniform vec4 uLCol[4];
uniform vec4 uLOpt[4];
uniform vec3 uRoom;
uniform float uAO;
uniform float uSplit;
uniform int uView;
float dep(vec2 p) { return texture(uDepth, rt(p)).r; }
vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toOut(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
void main() {
  vec2 p = rt(v);
  vec4 srcA = texture(uVideo, p);
  vec3 src = srcA.rgb;
  if (uSplit >= 0.0 && p.x < uSplit) { o = srcA; return; }
  vec3 alb = toLin(src);
  float D = dep(p);
  vec4 G = texture(uSurf, rt(p));
  vec3 N = normalize(G.xyz);
  vec3 P = D * rayOf(p);
  vec3 V = normalize(-P);
  float ao = mix(1.0, G.w, uAO);
  vec4 open = texture(uShadow, rt(p));
  vec3 add = vec3(0.0); vec3 gloss = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= uLights) break;
    float d; vec3 L = toLight(i, P, d);
    float r = uLCol[i].a;
    float att = uLPos[i].w < 0.5 ? r * r / (r * r + d * d) : 1.0;
    float ndl = dot(N, L);
    float dif = D > 0.0 ? max(0.0, (ndl + uLOpt[i].z) / (1.0 + uLOpt[i].z)) : 0.0;
    float sh = 1.0 - uLOpt[i].x * (1.0 - open[i]);
    vec3 c = uLCol[i].rgb * att * sh * beam(i, L);
    add += c * dif;
    gloss += c * pow(max(dot(N, normalize(L + V)), 0.0), 48.0) * uLOpt[i].w * step(0.0, ndl);
  }
  vec3 base = min(alb * uRoom * ao, vec3(1.0));
  vec3 more = alb * add + gloss * (0.3 + 0.7 * dot(alb, vec3(0.2126, 0.7152, 0.0722)));
  vec3 lin = base + (1.0 - base) * (1.0 - exp(-more / max(1.0 - base, vec3(1e-3))));
  vec3 c = toOut(lin);
  if (uView == 1) c = toOut(min(vec3(1.0), 0.18 * (uRoom * ao + add)));
  else if (uView == 2) c = vec3(N.x, -N.y, -N.z) * 0.5 + 0.5;
  else if (uView == 3) c = vec3(D > 0.0 ? clamp((1.0 / D - 0.25) / 3.0, 0.0, 1.0) : 0.0);
  else if (uView == 4) c = vec3(min(min(open.x, open.y), min(open.z, open.w)));
  o = vec4(c, srcA.a);
}`;

/** The uniform arrays for `lights` (≤ 4, see the top): { pos, aim, col, opt, soft, on }. Plain arrays, so node tests read them. */
export function packLights(lights) {
  const pos = new Float32Array(16); const aim = new Float32Array(16); const col = new Float32Array(16); const opt = new Float32Array(16);
  const soft = new Float32Array(4); const on = new Float32Array(4);
  (lights || []).slice(0, RELIGHT_MAX_LIGHTS).forEach((l, k) => {
    pos.set([l.v[0], l.v[1], l.v[2], l.sun ? 1 : 0], k * 4);
    aim.set(l.aim && l.beam < 179 ? [l.aim[0], l.aim[1], l.aim[2], Math.cos(((l.beam / 2) * Math.PI) / 180)] : [0, 0, 1, -2], k * 4);
    col.set([l.color[0], l.color[1], l.color[2], l.reach || 1], k * 4);
    opt.set([l.shadows, l.soft, l.wrap, l.gloss], k * 4);
    soft[k] = l.soft; on[k] = l.shadows > 0 && Math.max(...l.color) > 0 ? 1 : 0;
  });
  return { pos, aim, col, opt, soft, on, count: Math.min(RELIGHT_MAX_LIGHTS, (lights || []).length) };
}

/** The uniform arrays for `planes` (≤ 8, camera metres: { n, d, c, u, v, box }; one without c, u, v and box has no edge). */
export function packPlanes(planes) {
  const N = RELIGHT_MAX_PLANES;
  const plane = new Float32Array(N * 4); const c = new Float32Array(N * 4); const u = new Float32Array(N * 4);
  const v = new Float32Array(N * 4); const box = new Float32Array(N * 4);
  const list = (planes || []).slice(0, N);
  list.forEach((q, k) => {
    plane.set([q.n[0], q.n[1], q.n[2], q.d], k * 4);
    const boxed = [q.c, q.u, q.v, q.box].every(Array.isArray);
    c.set(boxed ? [q.c[0], q.c[1], q.c[2], 0] : [0, 0, 0, 0], k * 4);
    u.set(boxed ? [q.u[0], q.u[1], q.u[2], 0] : [1, 0, 0, 0], k * 4);
    v.set(boxed ? [q.v[0], q.v[1], q.v[2], 0] : [0, 1, 0, 0], k * 4);
    box.set(boxed ? q.box.slice(0, 4) : [-1e4, -1e4, 1e4, 1e4], k * 4);
  });
  return { plane, c, u, v, box, count: list.length };
}

export function createRelightRenderer(canvas, opts) {
  const gl = canvas?.getContext?.('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: true });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const shaders = [];
  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'A relight shader did not compile');
    shaders.push(s);
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const programs = [];
  const program = (fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'A relight program did not link');
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i += 1) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name); }
    programs.push(p);
    return { p, u };
  };
  const P1 = program(FS_DEPTH); const P2 = program(FS_SURFACE); const PS = program(FS_SHADOW); const PB = program(FS_BLUR); const P3 = program(FS_LIGHT);
  const vao = gl.createVertexArray();
  const textures = [];
  const tex = (filter) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.push(t);
    return t;
  };
  let targets = null;
  const makeTargets = (w, h) => {
    if (targets) for (const tg of Object.values(targets)) { gl.deleteFramebuffer(tg.fb); gl.deleteTexture(tg.t); }
    const target = () => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A half-float render target is not supported');
      return { t, fb };
    };
    targets = { depth: target(), surf: target(), shA: target(), shB: target() };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  const tVideo = tex(gl.LINEAR_MIPMAP_LINEAR);
  const tLidar = tex(gl.NEAREST);
  const [DW, DH] = opts.depthSize;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, DW, DH, 0, gl.RG, gl.FLOAT, null);
  const L = opts.lens;
  const [FW, FH] = opts.foot;
  let W = 0; let H = 0; let RW = 0; let RH = 0; let guideLod = GUIDE_LOD_AT_960;
  const common = (u) => {
    gl.uniform3f(u.uPin, opts.pinhole.f, opts.pinhole.cx, opts.pinhole.cy);
    gl.uniform2f(u.uFoot, FW, FH);
  };
  const bindTex = (u, name, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[name], unit); };
  let geoDirty = true; let geoKey = '';
  let haveVideo = false;
  let lost = false;
  canvas.addEventListener?.('webglcontextlost', (e) => { e.preventDefault?.(); lost = true; });

  function setFrame(source, width, height, lidar) {
    if (lost) return;
    const w = Math.max(2, Math.round(width)); const h = Math.max(2, Math.round(height));
    if (w !== W || h !== H) {
      const ps = relightPassSize(w, h);
      W = w; H = h; RW = ps.rw; RH = ps.rh; guideLod = ps.lod;
      canvas.width = W; canvas.height = H;
      makeTargets(RW, RH);
    }
    gl.bindTexture(gl.TEXTURE_2D, tVideo);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    haveVideo = true;
    if (lidar) {
      gl.bindTexture(gl.TEXTURE_2D, tLidar);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, DW, DH, gl.RG, gl.FLOAT, lidar);
    }
    geoDirty = true;
  }

  function render(s) {
    if (!haveVideo || lost || !targets) return 0;
    const t0 = performance.now();
    gl.bindVertexArray(vao);
    const planes = (s.planes || []).slice(0, RELIGHT_MAX_PLANES);
    const key = `${s.snap}|${s.planeTol}|${JSON.stringify(planes)}`;
    if (geoDirty || key !== geoKey) {
      gl.viewport(0, 0, RW, RH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.depth.fb);
      gl.useProgram(P1.p); common(P1.u);
      bindTex(P1.u, 'uVideo', 0, tVideo); bindTex(P1.u, 'uLidar', 1, tLidar);
      gl.uniform4f(P1.u.uLens, L.f, L.cx, L.cy, L.k1 || 0);
      gl.uniform2f(P1.u.uSensor, opts.sensor[0], opts.sensor[1]);
      gl.uniform1i(P1.u.uRot, opts.rotation || 0);
      gl.uniform2f(P1.u.uOut, RW, RH);
      gl.uniform1f(P1.u.uSnap, s.snap);
      gl.uniform1f(P1.u.uGuideLod, guideLod);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.surf.fb);
      gl.useProgram(P2.p); common(P2.u);
      bindTex(P2.u, 'uDepth', 0, targets.depth.t);
      const pp = packPlanes(planes);
      gl.uniform4fv(P2.u.uPlane, pp.plane); gl.uniform4fv(P2.u.uPlaneC, pp.c); gl.uniform4fv(P2.u.uPlaneU, pp.u);
      gl.uniform4fv(P2.u.uPlaneV, pp.v); gl.uniform4fv(P2.u.uPlaneBox, pp.box);
      gl.uniform1i(P2.u.uPlanes, pp.count);
      gl.uniform1f(P2.u.uPlaneTol, s.planeTol);
      gl.uniform2f(P2.u.uOut, RW, RH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      geoDirty = false; geoKey = key;
    }
    const pk = packLights(s.lights);
    const setLights = (u) => { gl.uniform1i(u.uLights, pk.count); gl.uniform4fv(u.uLPos, pk.pos); gl.uniform4fv(u.uLAim, pk.aim); };
    // 2b + 2c: each light's shadows, then blurred across and down
    gl.viewport(0, 0, RW, RH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.shA.fb);
    gl.useProgram(PS.p); common(PS.u); setLights(PS.u);
    bindTex(PS.u, 'uDepth', 0, targets.depth.t); bindTex(PS.u, 'uSurf', 1, targets.surf.t);
    gl.uniform4fv(PS.u.uLSoft, pk.soft); gl.uniform4fv(PS.u.uLOn, pk.on);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(PB.p); common(PB.u);
    for (const [from, to, dir] of [[targets.shA, targets.shB, [1 / RW, 0]], [targets.shB, targets.shA, [0, 1 / RH]]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
      bindTex(PB.u, 'uSrc', 0, from.t); bindTex(PB.u, 'uDepth', 1, targets.depth.t);
      gl.uniform2f(PB.u.uDir, dir[0], dir[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(P3.p); common(P3.u); setLights(P3.u);
    bindTex(P3.u, 'uVideo', 0, tVideo); bindTex(P3.u, 'uDepth', 1, targets.depth.t); bindTex(P3.u, 'uSurf', 2, targets.surf.t); bindTex(P3.u, 'uShadow', 3, targets.shA.t);
    gl.uniform4fv(P3.u.uLCol, pk.col); gl.uniform4fv(P3.u.uLOpt, pk.opt);
    gl.uniform3f(P3.u.uRoom, s.room[0], s.room[1], s.room[2]);
    gl.uniform1f(P3.u.uAO, s.ao);
    gl.uniform1f(P3.u.uSplit, s.split == null ? -1 : s.split);
    gl.uniform1i(P3.u.uView, s.view || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return performance.now() - t0;
  }

  function dispose() {
    try {
      if (targets) for (const tg of Object.values(targets)) { gl.deleteFramebuffer(tg.fb); gl.deleteTexture(tg.t); }
      for (const t of textures) gl.deleteTexture(t);
      for (const p of programs) gl.deleteProgram(p);
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteVertexArray(vao);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { /* already gone */ }
    targets = null; lost = true;
  }

  return { setFrame, render, dispose, get lost() { return lost; }, get size() { return { w: W, h: H, rw: RW, rh: RH }; } };
}
