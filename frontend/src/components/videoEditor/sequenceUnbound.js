/*
 * Unbound sequences.
 *
 * A sequence renders its nested timeline to a plate the size of the frame, and the plate is then placed in the parent
 * like any other layer. So whatever a nested layer draws outside the sequence's own frame is cut at the plate's edge,
 * and it stays cut when the sequence is scaled down or moved in the parent, where there is room for it.
 *
 * `item.unbound` on the sequence's timeline item lifts that. The nested layers are filmed by the camera that films the
 * PARENT level, moved into the sequence's space: with the item's resolved transform G and that camera C, the nested
 * scene is filmed through G⁻¹·C, which is the same picture as filming G·scene through C. The only frame that cuts the
 * nested layers is then the parent's. The plate becomes a screen-aligned intermediate, drawn at frame identity through
 * the neutral lens: the contract a real-3D grid already has (engine/gridMockup.js), with no layout. What it brings:
 * - the item's Position / Rotation / Scale (keys, parenting, Motion Follow) move the nested LAYERS, in 3D;
 * - the nested layers are drawn at the parent's resolution: a sequence scaled up stays sharp;
 * - the item's opacity, filters, blend mode, effects, masks and transitions still apply, to the whole-frame plate.
 *
 * A sequence with a camera of its own keeps its frame: the camera's frame IS its picture, and a camera's view placed
 * in the parent is not one camera's view of the nested layers. Unless the item also sets `item.parentCamera` (the
 * panel's Parent camera switch, which writes both): then that camera is set aside for this item, and the parent's
 * camera films the nested layers like any unbound sequence's. The camera stays in the nested timeline, and it still
 * films the sequence when you open it.
 *
 * Only `three` and sequenceUnboundKind.js are imported: `sequenceUnbound.test.mjs` loads this file with node's own resolver.
 */
import * as THREE from 'three';

// The pure checks live in sequenceUnboundKind.js (no three: captureEditor.js and the Node import script read them).
import { sequenceHasOwnCamera, isUnboundSequence, usesParentCamera } from './sequenceUnboundKind.js';

export { sequenceHasOwnCamera, isUnboundSequence, usesParentCamera };

const _g = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

// A scale of 0 has no inverse: the layer is invisible there anyway, and the frame after must not carry a NaN camera.
const safeScale = (v, fallback = 1) => {
  const n = Number.isFinite(v) ? v : fallback;
  if (Math.abs(n) >= 1e-6) return n;
  return n < 0 ? -1e-6 : 1e-6;
};

/**
 * G⁻¹·C into `out`: the world matrix of the camera that films an unbound sequence's nested scene. `prs` is the item's
 * resolved transform (keyframeParenting.js: px/py/pz, rx/ry/rz in three's XYZ order, sx/sy/sz), `baseMatrixWorld` the
 * world matrix of the camera that films the item's own level.
 *
 * Kept as a matrix, never decomposed for the render: Scale X ≠ Scale Y on a turned sequence makes G⁻¹·C a sheared
 * camera, which position / quaternion / scale cannot hold.
 */
export function unboundCameraMatrix(out, prs, baseMatrixWorld) {
  const sx = safeScale(prs?.sx);
  const sy = safeScale(prs?.sy);
  const sz = safeScale(prs?.sz, Math.sqrt(Math.abs(sx * sy)));
  _g.compose(
    _p.set(prs?.px || 0, prs?.py || 0, prs?.pz || 0),
    _q.setFromEuler(_e.set(prs?.rx || 0, prs?.ry || 0, prs?.rz || 0, 'XYZ')),
    _s.set(sx, sy, sz),
  );
  return out.copy(_g).invert().multiply(baseMatrixWorld);
}

/**
 * The camera object an unbound sequence is filmed with. three leaves a camera's scale out of its view matrix (Camera
 * .updateMatrixWorld: "exclude scale from view matrix to be glTF conform"), which is harmless for the uniform scale a
 * grid's camera carries (it cancels in the perspective divide) and wrong for Scale X ≠ Scale Y. So this camera's world
 * matrix is `matrix` as written by poseUnboundCamera and its view matrix the exact inverse, whoever asks for an update:
 * the renderers (which skip a camera with `matrixWorldAutoUpdate` off) and the engine's own explicit calls alike.
 */
export class UnboundCamera extends THREE.PerspectiveCamera {
  constructor() {
    super();
    this.matrixAutoUpdate = false;
    this.matrixWorldAutoUpdate = false;
  }

  updateMatrixWorld() {
    this.matrixWorld.copy(this.matrix);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }

  updateWorldMatrix() {
    this.updateMatrixWorld();
  }
}

/**
 * Point `camera` (an UnboundCamera) at the unbound view of `base` through `prs`: the base camera's lens, with G⁻¹·C as
 * its world matrix. position / quaternion / scale get the matrix's nearest decomposition, for a reader that takes the
 * eye from them; nothing is rebuilt from them.
 */
export function poseUnboundCamera(camera, base, prs) {
  base.updateMatrixWorld();
  camera.fov = base.fov;
  camera.aspect = base.aspect;
  camera.near = base.near;
  camera.far = base.far;
  camera.zoom = base.zoom;
  // The base camera's lens shift (its view offset) films the nested layers too.
  const view = base.view;
  if (view?.enabled) camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
  else if (camera.view?.enabled) camera.clearViewOffset();
  camera.updateProjectionMatrix();
  unboundCameraMatrix(camera.matrix, prs, base.matrixWorld);
  camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
  camera.updateMatrixWorld();
  return camera;
}
