/*
 * BEHIND picture by picture — the engine's half (../behindDepth.js holds the data, the maths and why).
 *
 *   wantsSequenceBehindDepth(item, levelIndex)                  does a top-level sequence item need its nested layers' depth?
 *   renderSequenceBehindDepth(engine, st, channels, time, cam)  that depth: the nested scene once more, depth only, through the
 *                                                               camera that filmed it (sequenceComposite.js renderSequenceFrame)
 *   releaseSequenceBehindDepth(st)                              its target, once no BEHIND asks for it
 *   sequenceBehindDepth(engine, itemId)                         this frame's { texture, near, far } or null
 *   behindGateFor(engine, item, clip, matte, srcEntry, t)       a consumer's gate for frameRender: { masks, depth } or null
 *   applyBehindGate(engine, { out, gate, matteFor, rt })        the composite's pass, one per object: the plate cut per pixel
 *   disposeBehindGatePass(engine)                               with the renderer
 *
 * Costs nothing unless a top-level Unbound sequence has a BEHIND matte with distances (captureEditor.js setBehind writes them on
 * an AR video only): no target, no material, no pass, one property read per such item a frame. With one: one depth-only render
 * of the sequence's nested layers into a target the size of its plate, and the gate pass instead of the plain matte pass (one
 * per object the layer is behind; one extra matte isolate per object when it is behind more than one).
 */
import * as THREE from 'three';
import { behindGate, pictureChannels, wantsBehindGate } from '../behindDepth.js';
import { materials as makeMaterial } from '../materialFactory';
import { compTimeToSourceTime } from '../motionTracking';
import { isUnboundSequence } from '../sequenceUnbound';
import { getTrackMatte } from '../trackMatte';
import { resolveActiveIndex } from './compositeHelpers';

/** A top-level sequence item whose track matte is a BEHIND matte with distances (`levelIndex`: the level's parent index). */
export function wantsSequenceBehindDepth(item, levelIndex) {
  const matte = getTrackMatte(item);
  if (!matte) return false;
  return wantsBehindGate(matte, levelIndex?.get?.(matte.sourceId)?.item || null);
}

// A quad that stands in for a pass filmed elsewhere (a model, a particle plate, a container nested here): its z is not where
// its pixels are.
const isProxyQuad = (mesh) => !!(mesh?.userData?.cameraBaked3d || mesh?.userData?.particlePlate || mesh?.userData?.gridWorldPos);

/**
 * The nested layers' depth, after the sequence's colour render: the picture channels' quads (behindDepth.js pictureChannels)
 * drawn depth only through `cam` — the camera that just filmed them, so each pixel holds the view depth of the picture there —
 * with the depth mode's cut (a fragment under 2 % coverage writes nothing: a card's transparent margin is not a wall). Every
 * flag it touches is put back. Stores and returns st.behindDepth = { texture, near, far, stamp }.
 */
export function renderSequenceBehindDepth(engine, st, seqChannels, localTime, cam) {
  const renderer = engine.renderer;
  if (!renderer || !st?.rt || !st.scene || !cam) return null;
  const w = st.rt.width; const h = st.rt.height;
  let target = st.behindDepthRT;
  if (!target) {
    target = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    target.depthTexture = new THREE.DepthTexture(w, h);
    target.depthTexture.type = THREE.UnsignedIntType;
    target.depthTexture.minFilter = THREE.NearestFilter;
    target.depthTexture.magFilter = THREE.NearestFilter;
    st.behindDepthRT = target;
  } else if (target.width !== w || target.height !== h) {
    target.setSize(w, h);
  }
  const keep = pictureChannels(seqChannels, st.clipsMap, (ch) => {
    const layout = st.layouts.get(ch.id);
    const ai = layout ? resolveActiveIndex(layout, localTime) : -1;
    return ai >= 0 ? ch.items[ai] : null;
  });
  const undo = [];
  const hide = (obj) => { if (obj?.visible) { obj.visible = false; undo.push(() => { obj.visible = true; }); } };
  for (const [id, cs] of st.channelStates) {
    if (!keep.has(id)) { hide(cs.group); continue; }
    for (const child of cs.group.children) {
      if (child !== cs.currMesh && child !== cs.prevMesh) { hide(child); continue; }
      if (!child.visible) continue;
      if (isProxyQuad(child)) { hide(child); continue; }
      const m = child.material;
      if (!m) continue;
      const cut = m.uniforms?.uDepthCut;
      const was = [m.colorWrite, m.depthTest, m.depthWrite, cut ? cut.value : null];
      m.colorWrite = false;
      m.depthTest = true;
      m.depthWrite = true;
      if (cut) cut.value = 1;
      undo.push(() => {
        [m.colorWrite, m.depthTest, m.depthWrite] = was;
        if (cut) cut.value = was[3];
      });
    }
  }
  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  try {
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(st.scene, cam);
  } finally {
    renderer.setRenderTarget(prevTarget || null);
    renderer.autoClear = prevAutoClear;
    for (let i = undo.length - 1; i >= 0; i -= 1) undo[i]();
  }
  st.behindDepth = { texture: target.depthTexture, near: cam.near, far: cam.far, stamp: engine.sequenceFrameStamp };
  return st.behindDepth;
}

/** The depth target goes when nothing asks for it (a BEHIND unticked, the sequence no longer unbound). */
export function releaseSequenceBehindDepth(st) {
  if (!st) return;
  try { st.behindDepthRT?.depthTexture?.dispose(); st.behindDepthRT?.dispose(); } catch { /* no-op */ }
  st.behindDepthRT = null;
  st.behindDepth = null;
}

/** The nested layers' depth a sequence item rendered THIS frame, or null. */
export function sequenceBehindDepth(engine, itemId) {
  const d = engine.sequenceStates?.get(itemId)?.behindDepth;
  return d && d.stamp === engine.sequenceFrameStamp ? d : null;
}

/**
 * The BEHIND gate of a top-level consumer this frame (frameRender's track matte pairs): `item` / `clip` the consumer, `matte`
 * its track matte, `srcEntry` the source's parent-index entry (the holder: item, span, clip). { masks: [{ mid, z, band }],
 * depth } when the consumer is an Unbound sequence that rendered its depth and the holder carries distances; null keeps the
 * plain matte (every mask on: behind wherever the object is).
 */
export function behindGateFor(engine, item, clip, matte, srcEntry, t) {
  if (!srcEntry?.item || !wantsBehindGate(matte, srcEntry.item) || !isUnboundSequence(clip, item)) return null;
  const depth = sequenceBehindDepth(engine, item.id);
  if (!depth) return null;
  const masks = behindGate(srcEntry.item, compTimeToSourceTime(srcEntry.item, srcEntry, t));
  return masks?.length ? { masks, depth } : null;
}

/**
 * The gate's GLSL (WebGL); compositeNodes.js createBehindGateNodeMaterial is its twin and says why each read is where it is.
 * Plain reads here: WebGL keeps one V axis for camera-rendered targets and quad plates.
 */
export function createBehindGateMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uTexture: { value: null },
      uMatte: { value: null },
      uDepth: { value: null },
      uDepthTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      uNear: { value: 1 },
      uFar: { value: 100000 },
      uZ: { value: 0 },
      uBand: { value: 1 },
    },
    vertexShader: `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
precision highp float;
uniform sampler2D uTexture; // the layer's finished plate (premultiplied)
uniform sampler2D uMatte;   // the object's matte isolate (premultiplied: coverage in .a)
uniform sampler2D uDepth;   // the layer's own depth (window depth, the same camera's planes)
uniform vec2 uDepthTexel;
uniform float uNear;
uniform float uFar;
uniform float uZ;           // the object's view distance (editor px)
uniform float uBand;        // half the soft band round it
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTexture, vUv);
  float m = texture(uMatte, vUv).a;
  float d = texture(uDepth, vUv).r;
  if (d >= 0.999999) {
    d = min(
      min(texture(uDepth, vUv + vec2(uDepthTexel.x, 0.0)).r, texture(uDepth, vUv - vec2(uDepthTexel.x, 0.0)).r),
      min(texture(uDepth, vUv + vec2(0.0, uDepthTexel.y)).r, texture(uDepth, vUv - vec2(0.0, uDepthTexel.y)).r));
  }
  float behind = 1.0;
  if (d < 0.999999) {
    float z = (uNear * uFar) / (uFar - d * (uFar - uNear));
    behind = smoothstep(uZ - uBand, uZ + uBand, z);
  }
  fragColor = c * (1.0 - m * behind);
}
`,
    transparent: false,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
}

function ensureBehindGatePass(engine) {
  let pass = engine.behindGatePass;
  if (!pass) {
    const material = makeMaterial.behindGate() ?? createBehindGateMaterial();
    const geometry = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geometry, material));
    pass = { scene, material, geometry };
    engine.behindGatePass = pass;
  }
  return pass;
}

export function disposeBehindGatePass(engine) {
  const pass = engine.behindGatePass;
  if (!pass) return;
  pass.material?.dispose();
  pass.geometry?.dispose();
  engine.behindGatePass = null;
}

/**
 * The finished plate `out` cut by each object of `gate` (behindGateFor's) where it is farther, ping-ponging rt.c / rt.d as the
 * plain matte does. `matteFor(mid)`: that object's matte isolate (a target), or null. Returns the target holding the result,
 * or null when no object had a matte (the caller keeps `out`).
 */
export function applyBehindGate(engine, { out, gate, matteFor, rt }) {
  const renderer = engine.renderer;
  const ortho = engine.orthoCamera;
  if (!renderer || !ortho || !out || !gate?.depth?.texture || !rt?.c || !rt?.d) return null;
  const pass = ensureBehindGatePass(engine);
  const u = pass.material.uniforms;
  const depthTex = gate.depth.texture;
  u.uDepth.value = depthTex;
  u.uDepthTexel.value.set(1 / Math.max(1, depthTex.image?.width || out.width), 1 / Math.max(1, depthTex.image?.height || out.height));
  u.uNear.value = gate.depth.near;
  u.uFar.value = gate.depth.far;
  let cur = out;
  for (const g of gate.masks) {
    const matte = matteFor(g.mid);
    if (!matte?.texture) continue;
    const dest = cur === rt.c ? rt.d : rt.c;
    u.uTexture.value = cur.texture;
    u.uMatte.value = matte.texture;
    u.uZ.value = g.z;
    u.uBand.value = g.band;
    renderer.setRenderTarget(dest);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(pass.scene, ortho);
    cur = dest;
  }
  return cur === out ? null : cur;
}
