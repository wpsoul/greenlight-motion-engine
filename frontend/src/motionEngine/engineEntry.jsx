/*
 * GreenLight Motion Engine — the engine entry (PLANS/GREENLIGHT_MOTION_ENGINE_PLAN.md, Part 3 "Step 1 — wrap").
 *
 * Drives the motion engine without React's editor (engine/motionEngine.js createMotionEngine, through
 * ./EngineCanvas.jsx — Stage 9 step 28e5; it wrapped the editor's own Player until then) behind a small
 * imperative API, built as ONE classic script
 * (`npm run build:motion-engine` → motion-engine/dist/greenlight-motion.js) that a double-clicked
 * file:// page can load:
 *
 *   const engine = await GreenLightMotion.create(containerEl, { renderer: 'webgpu', assets });
 *   const { missing } = await engine.load(project, { assets }); // a NORMALIZED project (see below)
 *   const png = await engine.renderFrame(t); // PNG data URL of the frame at t seconds
 *   const { blob } = await engine.export({ format: 'mp4', fps: 30, onProgress });
 *   engine.missingAssets();                  // refs asked for and not provided (models, HDRs …)
 *   GreenLightMotion.pluginStatus();         // the page's plugin packages (assets/plugins/) and their proofs
 *   GreenLightMotion.htmlLayers();           // HTML layers: can this browser draw pages, and the pages that failed
 *   GreenLightMotion.setHtmlPageScripts(false); // before mounting: HTML layers' pages run no scripts (a chat, a shared link)
 *   engine.dispose();
 *
 *   GreenLightMotion.mountPage(el, { project, assets, theme }); // the viewer's page: preview, layers, options, Render (PlayerPage.jsx)
 *   GreenLightMotion.mountStudio(el, { project, sources, config }); // that page with the review interface (studio/)
 *
 * Also an ES module (motion-engine/dist/greenlight-motion.mjs) exporting `create` and `version`.
 *
 * `project` = a saved GreenLight Dash project's data, or one an agent wrote ({ channels, clips,
 * videoSize, background?, template? … } — any subset): the editor's own normalizeEditorState
 * (videoEditor/editorState.js) fills and sanitizes the rest, see ./normalize.js.
 * `assets` (map or function, see ./assets.js) supplies every file the project or the engine
 * refers to — `/media/…`, `/hdr/…`, `asset:…`, the model presets; a file:// page cannot read
 * local files itself.
 */
import { createRoot } from 'react-dom/client';
import { EngineCanvas, assertRendererAlive, engineSettle, onLiveRenderer } from './EngineCanvas';
import { activateVideoRenderer } from '../components/videoEditor/videoRenderer';
import { activateMaterialBackendForRenderer } from '../components/videoEditor/materialFactory';
import { installGpuResetWatch } from '../components/videoEditor/gpuReset';
import { waitForMediaReady } from '../components/videoEditor/renderWarmup';
import { PlayerPage } from './PlayerPage';
import { toEngineProject } from './normalize';
import { checkSoundCues } from './soundCues';
import { traceProject, matteGaps } from './trace';
import { textWraps } from './textWraps';
import { SOUNDS } from './sfx';
import { checkTemplate } from './template';
import { installFetchLayer, createResolver, setActiveResolver, resolveProject, missingAssets, clearMissingAssets, pluginStatus } from './assets';
import { htmlLayerStatus, setHtmlPageScripts } from './htmlPages';
// the shared review interface (left rail, inspector, Edit · Notes · Highlight) every host mounts: studio/index.js
import { mountStudio } from './studio';
import { PREVIEW_TIER } from '../components/videoEditor/engine/previewMedia';
import { setPhoneMode } from '../components/videoEditor/engine/phoneMode';
// a 3D Scene: its world is the 3D plugin (greenlight-motion-3d: a folder the host names, else jsDelivr at the release range this engine
// takes; world3dPlugin.js), loaded only when a Scene needs it or the page asks; its critique; and the cap a host may set on a Final render
import { world3d, setBase as setWorldBase } from './world3dPlugin';
import { hasWorld } from './world3dContract';
import { finalCost, checkFinalCap, setFinalCap, CHAT_FINAL_CAP } from './finalCap';
import { critiqueFrame } from './critique';
// (chatswitch) a film's own Draft | Final (its 3D Scenes' render.mode; null with no Scene), and the film in the other one
import { filmWorldMode, withWorldMode } from './worldMode';
// (chatfarm2) a render shared by several machines: the parts' ranges, the plan, and the remux that joins them in the page
import { joinParts, partRanges, readMp4 } from './joinParts';
import { planFarm, estimateHere, FARM_LIMITS } from './farmPlan';
import { setRenderFarm, farmEstimate } from './FarmPane';

// the package version, put in at build time (vite.motion-engine.config.js); 'dev' when built some other way
const VERSION = typeof __GLM_VERSION__ === 'string' ? __GLM_VERSION__ : 'dev';
const noop = () => {};

installGpuResetWatch();
installFetchLayer();

function EngineView({ project, playerRef }) {
  const size = project.videoSize || { w: 1920, h: 1080 };
  return (
    <div style={{ width: size.w, height: size.h, background: '#000' }}>
      <EngineCanvas
        ref={playerRef}
        channels={project.channels || []}
        clips={project.clips || []}
        isPlaying={false}
        setIsPlaying={noop}
        currentTime={0}
        playheadTime={0}
        setCurrentTime={noop}
        setPlayheadTime={noop}
        soundEnabled={false}
        forceMuteAudio={false}
        videoWidth={size.w}
        videoHeight={size.h}
        outputSize={null}
        previewQuality="full"
        motionBlurEnabled={project.motionBlurEnabled === true}
        background={project.background || null}
        markers={project.markers || []}
        textVariables={project.textVariables || []}
        timecodeFps={project.fps || 30}
      />
    </div>
  );
}

const waitFor = async (test, timeoutMs, label) => {
  const until = performance.now() + timeoutMs;
  while (!test()) {
    if (performance.now() > until) throw new Error(`GreenLightMotion: timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 30));
  }
};

async function create(container, { renderer = 'webgpu', assets = null, worldBase = null } = {}) {
  if (!container) throw new Error('GreenLightMotion.create needs a container element');
  if (worldBase) setWorldBase(worldBase);
  if (renderer === 'webgpu' && !navigator.gpu) throw new Error('This browser has no WebGPU');
  activateVideoRenderer(renderer);
  activateMaterialBackendForRenderer(renderer);
  const root = createRoot(container);
  const playerRef = { current: null };
  let disposed = false;
  let resolver = createResolver(assets);
  setActiveResolver(resolver);
  let current = null;
  // Media warmed, fonts ready, 3D layers primed — the render page's own gate (renderWarmup.js).
  // (smallfix) with the canvas's settle: no fixed paints around the warm-ups (renderSettle.js)
  const settle = engineSettle(() => playerRef.current);
  const warmUp = (range) => waitForMediaReady({
    channels: current?.channels || [], clips: current?.clips || [], getPlayer: () => playerRef.current, range, settle,
  });

  const player = () => {
    if (disposed) throw new Error('GreenLightMotion: disposed');
    if (!playerRef.current) throw new Error('GreenLightMotion: load a project first');
    return playerRef.current;
  };

  return {
    version: VERSION,
    async load(project, { assets: loadAssets } = {}) {
      if (!project || typeof project !== 'object') throw new Error('GreenLightMotion.load needs a project');
      if (loadAssets) {
        resolver.dispose();
        resolver = createResolver(loadAssets);
        setActiveResolver(resolver);
      }
      clearMissingAssets();
      const normalized = await toEngineProject(project);
      const resolved = await resolveProject(normalized, resolver);
      current = resolved;
      root.render(<EngineView project={resolved} playerRef={playerRef} />);
      await waitFor(() => playerRef.current, 10000, 'the player');
      return { missing: missingAssets() };
    },
    missingAssets,
    async renderFrame(t, opts = {}) {
      const time = Math.max(0, Number(t) || 0);
      const p = player();
      await warmUp({ start: time, end: time + 1e-3 });
      await assertRendererAlive(p, 'before the still');
      return onLiveRenderer(p, 'while drawing the still', () => p.captureFrameAtTime(time, opts));
    },
    /** A 3D Scene's still with its critique: the frame at t, what the shot shows, the lights, the picture's numbers and hints.
     *  `png`: the frame at t just drawn by renderFrame(t) (the last call), so a Final frame is not traced twice. */
    async critique(t, { objects = null, png: drawn = null } = {}) {
      const time = Math.max(0, Number(t) || 0);
      const p = player();
      await warmUp({ start: time, end: time + 1e-3 });
      let png = drawn;
      if (!(typeof png === 'string' && png.startsWith('data:image/'))) {
        await assertRendererAlive(p, 'before the still');
        png = await onLiveRenderer(p, 'while drawing the still', () => p.captureFrameAtTime(time));
      }
      return { png, ...(await critiqueFrame(png, { project: current, objects, time })) };
    },
    isExportSupported() {
      try { return Boolean(player().isWebCodecsSupported?.()); } catch { return false; }
    },
    async export({ format = 'mp4', fps = 30, onProgress = noop, signal } = {}) {
      const p = player();
      if (!p.isWebCodecsSupported?.()) throw new Error('This browser cannot encode video (WebCodecs)');
      await warmUp(null);
      await assertRendererAlive(p, 'before the render');
      return onLiveRenderer(p, 'during the render', () => p.exportVideo(format, onProgress, signal, fps));
    },
    dispose() {
      disposed = true;
      root.unmount();
      resolver.dispose();
      setActiveResolver(null);
    },
  };
}

/** The viewer's page in EL (WebGPU). theme: 'dark' (default), 'light' or 'auto' (follows the system).
 *  Returns { unmount }. */
function mountPage(el, { project, assets = null, theme = 'dark', worldBase = null, pinCameraRows = false } = {}) {
  if (!el) throw new Error('GreenLightMotion.mountPage needs an element');
  if (worldBase) setWorldBase(worldBase);
  if (!project) throw new Error('GreenLightMotion.mountPage needs a project');
  activateVideoRenderer('webgpu');
  activateMaterialBackendForRenderer('webgpu');
  if (PREVIEW_TIER.touch) setPhoneMode(true);
  const root = createRoot(el);
  root.render(<PlayerPage project={project} assets={assets} theme={theme} pinCameraRows={pinCameraRows} />);
  return { unmount: () => root.unmount() };
}

window.GreenLightMotion = { create, mountPage, mountStudio, farm: { joinParts, partRanges, readMp4, planFarm, estimateHere, estimate: farmEstimate, limits: FARM_LIMITS }, setRenderFarm, setWorldBase, world3d, hasWorld, filmWorldMode, withWorldMode, finalCost, checkFinalCap, setFinalCap, CHAT_FINAL_CAP, checkTemplate, checkSoundCues, sounds: SOUNDS, missingAssets, pluginStatus, htmlLayers: htmlLayerStatus, setHtmlPageScripts, normalize: toEngineProject, trace: async (project, opts) => traceProject(await toEngineProject(project), opts), matteGaps: async (project) => matteGaps(await toEngineProject(project)), textWraps: async (project) => textWraps(await toEngineProject(project)), version: VERSION };

export { joinParts, partRanges, planFarm, estimateHere, setRenderFarm, create, mountPage, mountStudio, setWorldBase, world3d, hasWorld, filmWorldMode, withWorldMode, finalCost, checkFinalCap, setFinalCap, CHAT_FINAL_CAP, checkTemplate, checkSoundCues, SOUNDS as sounds, missingAssets, pluginStatus, htmlLayerStatus as htmlLayers, setHtmlPageScripts, toEngineProject as normalize, traceProject, matteGaps, textWraps, VERSION as version };
