/*
 * Background blur · the renderer. WebGL 2 of its own, on a canvas the engine hands to three as the AR layer's picture
 * (engine/depthBlurRender.js), so it works the same under either backend, as Depth Relight does (relightGL.js: the same canvas,
 * the same hop to three, the same picture conventions).
 *
 * Three passes, two of them on a smaller grid (blurPassSize: half the picture or less, so the widest blur is ≤ 24 of its pixels):
 *   A  maps    the CPU's maps (captureBlurMaps.js blurFields: the background's and the person's inverse depth, the person mask, at
 *              ≤ 320 px) snapped to the picture's edges: a 5 × 5 joint bilateral, the picture's colour deciding which map pixels
 *              belong to this one; the person is their matte where the AR layer has one (the import's steadied matte of each
 *              person: sharp at the picture's half size), else the snapped mask. Writes the picture (prefiltered) with its signed
 *              blur radius, and the snapped maps for C.
 *   B  blur    a gather of 40 taps in the pixel's own disc, scatter-as-gather (cameraDof.js; each tap's colour prefiltered at the
 *              taps' spacing from the picture's mips, its blur from A at full sharpness): a tap counts only when its own blur
 *              reaches this pixel, and a tap behind the pixel blurs over it no more than the pixel blurs itself, so the sharp
 *              person never smears into the blurred wall round them and the blurred wall never over the person's edge; then, only
 *              when something lies in front of the focus, the blurred foreground's reach over what is behind it (16 taps).
 *   C  result  at the picture's size: the pixel's own blur from the snapped maps and the matte at full size; under half a pixel the
 *              picture as filmed, else the blurred picture from B's four pixels round it, each by how close its blur is to this
 *              pixel's (no colour of the sharp person crosses into the blurred background). View 1: the focus map.
 * Picture points p: (0, 0) top left; an uploaded picture (the footage, the matte, the maps) has its top at row 0, a render target at
 * its last row (rt).
 *
 *   const r = createDepthBlurRenderer(canvas)   → null without WebGL 2 and half-float targets
 *   r.setFrame(source, width, height)            the picture (canvas = its size)
 *   r.setFields(fields)                          blurFields' { data, w, h }
 *   r.setMatte(source | null)                    the person's matte (any size, the picture's shape), or none
 *   r.render({ focus (m), reach, cap (shares of the width), nearInv (blurFields'), personInv (the person's inverse depth when the
 *     focus is on them: all of them sharp; else none: their own), view, snap })  → ms (CPU side)
 */
export const DB_GATHER_MAX_PX = 24;      // the widest blur on the gather grid
export const DB_GATHER_LONG = 960;

/** The gather grid for a picture of w × h whose widest blur is `maxCocPx` (picture px): { gw, gh, k (grid px a picture px) }. */
export function blurPassSize(w, h, maxCocPx) {
  const want = maxCocPx > 0 ? DB_GATHER_MAX_PX / maxCocPx : 0.5;
  // quantised, so a focus that moves does not resize the grid every frame
  const k0 = want >= 0.5 ? 0.5 : want >= 0.375 ? 0.375 : 0.25;
  const k = Math.min(k0, DB_GATHER_LONG / Math.max(w, h));
  return { gw: Math.max(1, Math.round(w * k)), gh: Math.max(1, Math.round(h * k)), k };
}

const VS = `#version 300 es
out vec2 v;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v;
vec2 rt(vec2 p) { return vec2(p.x, 1.0 - p.y); }
uniform float uFocus;
uniform float uReach;
uniform float uCap;
uniform float uPersonInv;
// the person's inverse depth: their own (the map's), or with the focus on them, the focus (the whole person sharp)
float personOf(float g) { return uPersonInv >= 0.0 ? uPersonInv : g; }
// captureBlurMaps.js cocShare, in this pass's pixels: + behind the focus, - in front
float cocOf(float inv) {
  float s = 1.0 - uFocus * max(inv, 0.0);
  float c = min(uCap, uReach * abs(s));
  return s < 0.0 ? -c : c;
}
`;

const FS_MAPS = `${HEAD}
uniform sampler2D uVideo;
uniform sampler2D uFields;
uniform sampler2D uMatte;
uniform float uHasMatte;
uniform vec2 uFieldStep;
uniform float uGuideLod;
uniform float uColorLod;
uniform float uSnap;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main() {
  vec2 p = rt(v);
  vec3 c0 = textureLod(uVideo, p, uColorLod).rgb;
  vec3 acc = vec3(0.0); float sw = 0.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 q = p + vec2(float(i), float(j)) * uFieldStep;
      vec3 dc = textureLod(uVideo, q, uGuideLod).rgb - c0;
      float w = exp(-float(i * i + j * j) * 0.2) * mix(1.0, exp(-dot(dc, dc) * 60.0), uSnap) + 1e-5;
      acc += w * texture(uFields, q).rgb; sw += w;
    }
  }
  vec3 f = acc / sw;
  float other = f.b;
  float m = smoothstep(0.3, 0.7, f.b);
  if (uHasMatte > 0.5) {
    // the matte is the person; the phone's mask only for someone the matte does not hold (it is coarse: kept off the matte)
    other = f.b * (1.0 - smoothstep(0.02, 0.15, textureLod(uMatte, p, 3.0).r));
    m = max(textureLod(uMatte, p, 0.0).r, smoothstep(0.3, 0.7, other));
  }
  o0 = vec4(c0, cocOf(mix(f.r, personOf(f.g), m)));
  o1 = vec4(f.r, f.g, other, 1.0);
}`;

const FS_BLUR = `${HEAD}
precision highp int;
uniform sampler2D uSrc;
uniform sampler2D uVideo;
uniform vec2 uSize;
uniform float uNearReach;
uniform float uK;
uniform float uColorLod;
// a tap's colour from the picture prefiltered at half the spacing between taps (in picture px), so a wide blur of fine detail
// (tiles, leaves) averages it instead of landing on it in one pixel and beside it in the next (salt noise); its blur and depth
// stay the gather grid's own (A's), so which taps count is decided at full sharpness
vec3 tapColor(vec2 q, float spacing) {
  float lod = max(uColorLod, clamp(log2(max(1.0, spacing / uK)) - 1.0, 0.0, 2.5));
  return textureLod(uVideo, rt(q), lod).rgb;
}
float hash12(vec2 p) {
  uint ix = uint(p.x); uint iy = uint(p.y);
  uint h = ix * 747796405u + iy * 2891336453u + 1u;
  uint w = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  uint r = (w >> 22u) ^ w;
  return float(r & 0xffffffu) / 16777216.0;
}
out vec4 o;
void main() {
  vec4 C = texture(uSrc, v);
  float cc = abs(C.a);
  float rot = hash12(gl_FragCoord.xy) * 6.2831853;
  vec3 sum = C.rgb; float total = 1.0;
  if (cc >= 0.5) {
    float spacing = cc * 1.4 / sqrt(40.0);
    for (int i = 0; i < 40; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / 40.0) * cc;
      float a = fi * 2.39996323 + rot;
      vec2 q = v + vec2(cos(a), sin(a)) * r / uSize;
      vec4 T = texture(uSrc, q);
      float tc = abs(T.a);
      if (T.a > C.a) tc = min(tc, cc);
      float w = smoothstep(r - 1.0, r, tc);
      sum += tapColor(q, spacing) * w; total += w;
    }
  }
  vec3 own = sum / total;
  vec3 fg = vec3(0.0); float cover = 0.0;
  if (uNearReach > cc + 0.5) {
    float span = uNearReach - cc;
    for (int j = 0; j < 16; j++) {
      float fj = float(j) + 0.5;
      float r = cc + span * fj / 16.0;
      float a = fj * 2.39996323 + rot + 1.0;
      vec2 q = v + vec2(cos(a), sin(a)) * r / uSize;
      vec4 T = texture(uSrc, q);
      float tc = -T.a;
      float w = (T.a < 0.0 && T.a < C.a - 0.5 && tc >= 1.0) ? smoothstep(r - 1.0, r, tc) : 0.0;
      float c = min(0.5, w * 2.0 * r * span / (16.0 * max(tc * tc, 1.0)));
      fg += tapColor(q, span / 16.0 * 1.4) * c; cover += c;
    }
  }
  o = vec4(cover > 0.0 ? mix(own, fg / cover, min(cover, 1.0)) : own, min(cover, 1.0));
}`;

const FS_RESULT = `${HEAD}
uniform sampler2D uVideo;
uniform sampler2D uMaps;
uniform sampler2D uSrc;
uniform sampler2D uBlur;
uniform sampler2D uMatte;
uniform float uHasMatte;
uniform vec2 uGSize;
uniform float uRatio;
uniform int uView;
out vec4 o;
void main() {
  vec2 p = rt(v);
  vec4 S = textureLod(uVideo, p, 0.0);
  vec4 F = texture(uMaps, v);
  float m = uHasMatte > 0.5 ? max(texture(uMatte, p).r, smoothstep(0.3, 0.7, F.b)) : smoothstep(0.3, 0.7, F.b);
  float c = cocOf(mix(F.r, personOf(F.g), m));
  float ac = abs(c);
  // B's four pixels round this one, each by how close its blur is to this pixel's
  float cg = c * uRatio;
  vec2 g = v * uGSize - 0.5; vec2 b = floor(g); vec2 fr = g - b;
  vec4 acc = vec4(0.0); float sw = 0.0; vec4 plain = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 off = vec2(float(k & 1), float(k >> 1));
    vec2 tv = (b + off + 0.5) / uGSize;
    float bw = (off.x > 0.5 ? fr.x : 1.0 - fr.x) * (off.y > 0.5 ? fr.y : 1.0 - fr.y);
    vec4 B = texture(uBlur, tv);
    float d = abs(texture(uSrc, tv).a - cg);
    float w = bw * exp(-d / max(0.5, 0.15 * abs(cg)));
    acc += B * w; sw += w; plain += B * bw;
  }
  vec4 Bl = sw > 1e-4 ? acc / sw : plain;
  float wb = max(smoothstep(0.5, 1.5, ac), Bl.a);
  vec3 col = mix(S.rgb, Bl.rgb, wb);
  if (uView == 1) {
    float t = clamp(ac / max(1.0, 0.5 * uCap), 0.0, 1.0);
    float lum = dot(S.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 tint = c < 0.0 ? vec3(0.2, 0.5, 1.0) : vec3(1.0, 0.55, 0.1);
    col = mix(vec3(lum * 0.85), tint, t * 0.75);
  }
  o = vec4(col, S.a);
}`;

/** The shaders' sources (checks: tests/capture-blur/shader_check.mjs compiles them with glslang). */
export const DB_SHADERS = Object.freeze({ VS, FS_MAPS, FS_BLUR, FS_RESULT });

export function createDepthBlurRenderer(canvas) {
  const gl = canvas?.getContext?.('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: true });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const shaders = [];
  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'A blur shader did not compile');
    shaders.push(s);
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const programs = [];
  const program = (fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'A blur program did not link');
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i += 1) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name); }
    programs.push(p);
    return { p, u };
  };
  const PA = program(FS_MAPS); const PB = program(FS_BLUR); const PC = program(FS_RESULT);
  const vao = gl.createVertexArray();
  const textures = [];
  const tex = (min, mag = gl.LINEAR) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.push(t);
    return t;
  };
  const tVideo = tex(gl.LINEAR_MIPMAP_LINEAR);
  const tFields = tex(gl.LINEAR);
  const tMatte = tex(gl.LINEAR_MIPMAP_LINEAR);
  // no matte yet: one black pixel, so the passes never sample an empty texture
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.generateMipmap(gl.TEXTURE_2D);
  let targets = null;
  const freeTargets = () => {
    if (!targets) return;
    for (const t of [targets.src, targets.maps, targets.blur]) gl.deleteTexture(t);
    gl.deleteFramebuffer(targets.fbA); gl.deleteFramebuffer(targets.fbB);
    targets = null;
  };
  const makeTargets = (w, h) => {
    freeTargets();
    const target = () => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      return t;
    };
    const src = target(); const maps = target(); const blur = target();
    const fbA = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, src, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, maps, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A half-float render target is not supported');
    const fbB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blur, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('A half-float render target is not supported');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    targets = { src, maps, blur, fbA, fbB, w, h };
  };
  let W = 0; let H = 0;
  let FW = 0; let FH = 0;
  let haveVideo = false; let haveFields = false; let hasMatte = false;
  let lost = false;
  canvas.addEventListener?.('webglcontextlost', (e) => { e.preventDefault?.(); lost = true; });
  const bindTex = (u, name, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[name], unit); };
  const upload = (t, source) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  function setFrame(source, width, height) {
    if (lost) return;
    const w = Math.max(2, Math.round(width)); const h = Math.max(2, Math.round(height));
    if (w !== W || h !== H) { W = w; H = h; canvas.width = W; canvas.height = H; }
    upload(tVideo, source);
    haveVideo = true;
  }

  function setFields(f) {
    if (lost || !f?.data) return;
    gl.bindTexture(gl.TEXTURE_2D, tFields);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, f.w, f.h, 0, gl.RGBA, gl.FLOAT, f.data);
    FW = f.w; FH = f.h; haveFields = true;
  }

  function setMatte(source) {
    if (lost) return;
    hasMatte = !!source;
    if (source) upload(tMatte, source);
  }

  function render(s) {
    if (!haveVideo || !haveFields || lost) return 0;
    const t0 = performance.now();
    const capPx = s.cap * W;
    const reachPx = s.reach * W;
    const ps = blurPassSize(W, H, Math.min(capPx, reachPx * Math.max(1, Math.abs(1 - s.focus * (s.nearInv || 0)))));
    if (!targets || targets.w !== ps.gw || targets.h !== ps.gh) makeTargets(ps.gw, ps.gh);
    const k = ps.gw / W;
    const set = (u, scale) => {
      gl.uniform1f(u.uFocus, s.focus); gl.uniform1f(u.uReach, reachPx * scale); gl.uniform1f(u.uCap, capPx * scale);
      gl.uniform1f(u.uPersonInv, Number.isFinite(s.personInv) ? s.personInv : -1);
    };
    gl.bindVertexArray(vao);
    // A: the maps snapped, the picture with its blur
    gl.viewport(0, 0, ps.gw, ps.gh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.fbA);
    gl.useProgram(PA.p); set(PA.u, k);
    bindTex(PA.u, 'uVideo', 0, tVideo); bindTex(PA.u, 'uFields', 1, tFields); bindTex(PA.u, 'uMatte', 2, tMatte);
    gl.uniform1f(PA.u.uHasMatte, hasMatte ? 1 : 0);
    gl.uniform2f(PA.u.uFieldStep, 1 / FW, 1 / FH);
    gl.uniform1f(PA.u.uGuideLod, Math.max(0, Math.log2(W / FW)));
    gl.uniform1f(PA.u.uColorLod, Math.max(0, Math.log2(1 / k)));
    gl.uniform1f(PA.u.uSnap, Number.isFinite(s.snap) ? s.snap : 0.85);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // B: the blur
    const nearCoc = s.nearInv * s.focus > 1 ? Math.min(capPx, reachPx * (s.nearInv * s.focus - 1)) * k : 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.fbB);
    gl.useProgram(PB.p); set(PB.u, k);
    bindTex(PB.u, 'uSrc', 0, targets.src); bindTex(PB.u, 'uVideo', 1, tVideo);
    gl.uniform2f(PB.u.uSize, ps.gw, ps.gh);
    gl.uniform1f(PB.u.uK, k);
    gl.uniform1f(PB.u.uColorLod, Math.max(0, Math.log2(1 / k)));
    gl.uniform1f(PB.u.uNearReach, nearCoc >= 1 ? nearCoc : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // C: the result at the picture's size
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(PC.p); set(PC.u, 1);
    bindTex(PC.u, 'uVideo', 0, tVideo); bindTex(PC.u, 'uMaps', 1, targets.maps); bindTex(PC.u, 'uSrc', 2, targets.src);
    bindTex(PC.u, 'uBlur', 3, targets.blur); bindTex(PC.u, 'uMatte', 4, tMatte);
    gl.uniform1f(PC.u.uHasMatte, hasMatte ? 1 : 0);
    gl.uniform2f(PC.u.uGSize, ps.gw, ps.gh);
    gl.uniform1f(PC.u.uRatio, k);
    gl.uniform1i(PC.u.uView, s.view || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return performance.now() - t0;
  }

  function dispose() {
    try {
      freeTargets();
      for (const t of textures) gl.deleteTexture(t);
      for (const p of programs) gl.deleteProgram(p);
      for (const s of shaders) gl.deleteShader(s);
      gl.deleteVertexArray(vao);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { /* already gone */ }
    lost = true;
  }

  return { setFrame, setFields, setMatte, render, dispose, get lost() { return lost; }, get size() { return { w: W, h: H, grid: targets ? [targets.w, targets.h] : null }; } };
}
