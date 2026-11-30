/*
 * The WebGL build of three, loaded only when something draws through WebGL.
 *
 * 'three' is three.module.js: three's core (three.core.js) plus seven names only the classic renderer needs (WebGLRenderer,
 * PMREMGenerator, ShaderChunk, ShaderLib, UniformsLib, WebGLCubeRenderTarget, WebGLUtils), 345 KB. Every chunk whose source
 * imports 'three' keeps a static edge to that build's chunk while anything in the app includes it, so it loaded with every project,
 * WebGPU ones included (until 16.7.63). Now, in the app's build, 'three' IS three.core.js for the app's own files (vite.config.js,
 * the greenlight-three-core plugin), and this file is the door to the rest:
 *
 *   - `THREE.Vector3`-style use and named imports of core names stay as they are.
 *   - one of the seven names comes from `classicThree()` (after the load) or `await loadClassicThree()`. Read off 'three' it fails
 *     the build.
 *   - "all of three" as a value is `threeNamespace()`.
 *
 * WHO LOADS IT. materialFactory's initMaterialBackend() on the WebGL engine, which the Player gates its build pass on
 * (materialBackendReady), so a WebGL renderer, a GLSL package or a shader-chunk patch never runs before it has landed. On WebGPU
 * nothing loads it. A lazy chunk with a WebGL renderer of its own (the Looks preview, an effect package's proof, the Flipbook
 * builder) imports the whole 'three' itself: vite.config.js lists those files.
 *
 * Outside the app's build (the dev server, the 3D engine's bundles, the motion engine, a Node test) 'three' is whatever that
 * bundler makes it and this file works the same: the import below resolves to it.
 */
import { THREE_CORE } from './threeCoreNamespace.js';

let classic = null;
let loading = null;
const waiting = [];

/** Load the WebGL build (once). Resolves to its namespace. */
export function loadClassicThree() {
  if (classic) return Promise.resolve(classic);
  loading ??= import('three').then((mod) => {
    classic = mod;
    for (const fn of waiting.splice(0)) {
      try { fn(mod); } catch (err) { console.error('[three] a WebGL-build hook failed', err); }
    }
    return mod;
  }, (err) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** The WebGL build's namespace, or null while it has not been loaded (always null in a WebGPU-only session). */
export const classicThree = () => classic;

/** Run `fn(three)` with the WebGL build: now when it is loaded, else when it loads. Never loads it. */
export function whenClassicThree(fn) {
  if (classic) fn(classic);
  else waiting.push(fn);
}

/** "All of three" as one object: the WebGL build when it is loaded, else three's core (the same classes, without the seven). */
export const threeNamespace = () => classic || THREE_CORE;
