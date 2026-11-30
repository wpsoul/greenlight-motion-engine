// Kept separate from videoRenderer.js on purpose: App Settings is part of the
// lightweight application shell. Importing the renderer adapter here would pull
// Three.js into that shell before the Video Editor is ever opened. It imports
// nothing at all: videoRenderer.js is an input of the 3D engine's bundles.
export const VIDEO_RENDERER_PREF = 'videoEditorRenderer';
// 'auto' is WebGPU on a computer that can run it and WebGL otherwise; 'webgl' and
// 'webgpu' are explicit picks and are never overridden.
export const DEFAULT_VIDEO_RENDERER = 'auto';
// WebGPU failed to start on this page (noteWebGpuUnavailable).
export const WEBGPU_UNAVAILABLE_EVENT = 'gl:webgpu-unavailable';
// The open editor's engine changed (noteEditorEngine).
export const EDITOR_ENGINE_EVENT = 'gl:video-editor-engine';

export function normalizeVideoRenderer(value) {
  return value === 'webgpu' || value === 'webgl' ? value : DEFAULT_VIDEO_RENDERER;
}

let webGpuFailure = null;
let editorEngine = null;

function announce(name) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name));
}

/** Why WebGPU cannot run on this computer, or null while nothing says so. Kept for the page's life. */
export function webGpuUnavailableReason() {
  if (webGpuFailure) return webGpuFailure;
  if (typeof navigator === 'undefined' || !navigator.gpu) return 'navigator.gpu is not present';
  return null;
}

/** WebGPU failed to start here (no adapter, no device, init failed): from now on the automatic choice is WebGL. */
export function noteWebGpuUnavailable(reason) {
  if (webGpuFailure) return;
  webGpuFailure = String(reason || 'WebGPU did not start');
  announce(WEBGPU_UNAVAILABLE_EVENT);
}

/**
 * The engine a preference stands for on this computer. `projectEngine` is the open project's own need under the automatic
 * choice ('webgl' for a feature WebGPU cannot draw, webgpuPreflight.automaticProjectEngine); explicit picks ignore it.
 */
export function engineForPreference(value, projectEngine = null) {
  const pref = normalizeVideoRenderer(value);
  if (pref !== 'auto') return pref;
  if (webGpuUnavailableReason()) return 'webgl';
  return projectEngine === 'webgl' ? 'webgl' : 'webgpu';
}

/** The engine the open editor runs, or null when it closes. */
export function noteEditorEngine(engine) {
  const next = engine === 'webgpu' || engine === 'webgl' ? engine : null;
  if (next === editorEngine) return;
  editorEngine = next;
  announce(EDITOR_ENGINE_EVENT);
}

/** The engine video projects render with now: the open editor's, else what the App Settings value stands for here. */
export function currentVideoEngine(preference) {
  return editorEngine || engineForPreference(preference);
}
