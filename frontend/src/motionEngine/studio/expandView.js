// Expand View lightbox for GreenLight Motion Studio (Standalone & Chat Connector).
// - Single [ ] trigger in .glm-transport, zero canvas remount, exact dotted #111111 editor canvas
// - Exact PreviewStage pinch/wheel/trackpad-pan/reset zoom & CameraCaptureOverlay camera controls
// - Integrates seamlessly with Chat Connector fullscreen display-mode when available (and inline fallback)
import {
  clampZoomFactor,
  createWheelGestureClassifier,
  pinchFactor,
  wheelNotchFactor,
} from '../../utils/zoomRate.js';
import { canMoveCameraWhilePlaying } from '../../components/videoEditor/cameraPathCapture.js';

const svg = (paths, w = 14) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const IC = {
  fit: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6V3h3M13 6V3h-3M3 10v3h3M13 10v3h-3"/></svg>',
  collapse: svg('<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>', 14),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14),
  cursor: svg('<path d="m5 3 14 7-6 2-2 6z"/>', 13),
  camera: svg('<rect x="2.5" y="7" width="13" height="10" rx="2"/><path d="m15.5 12 6-3.4v6.8z"/>', 13),
  hand: svg('<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10V5a2 2 0 0 0-4 0v9a6 6 0 0 0 12 0v-3a2 2 0 0 0-4 0"/>', 13),
  reset: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', 13),
  key: svg('<path d="M12 3.5 20.5 12 12 20.5 3.5 12Z"/>', 12),
  minus: svg('<path d="M5 12h14"/>', 12),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 12),
  resetView: svg('<circle cx="12" cy="12" r="9"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/>', 13),
};

const MIN_SCALE = 0.1;
const MAX_SCALE = 8;
const ZOOM_PRESETS = [0.25, 0.5, 1, 2, 4];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clampScale = (s) => Math.min(Math.max(s, MIN_SCALE), MAX_SCALE);

export function install(STUDIO) {
  const B = document.body;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const api = () => window.GreenLightMotion && window.GreenLightMotion.page;

  let expanded = false;
  let hostExpandedByLightbox = false;
  let panTool = false;
  let touchCamMode = 'orbit';
  let zoom = { scale: 1, x: 0, y: 0 };
  let zoomMenuOpen = false;
  let camDefault = null;
  let camId = null;
  let syncRaf = 0;

  const classifyWheel = createWheelGestureClassifier();

  // Single [ ] Expand / Collapse toggle in .glm-transport
  const expandBtn = document.createElement('button');
  expandBtn.type = 'button';
  expandBtn.className = 'ev-expand-toggle';
  expandBtn.dataset.evTrigger = 'bar';
  expandBtn.innerHTML = IC.fit;
  expandBtn.title = 'Expand View (F)';
  expandBtn.setAttribute('aria-label', 'Expand View');
  expandBtn.setAttribute('aria-expanded', 'false');

  // Transparent top row (title · plain status · hint · Exit)
  const topbar = document.createElement('div');
  topbar.className = 'ev-topbar';
  topbar.innerHTML =
    '<div class="ev-top-title"><strong data-ev-title></strong><span class="ev-top-sep" aria-hidden="true">·</span><span class="ev-top-status" data-ev-status></span></div>' +
    '<div class="ev-top-hint" data-ev-hint></div>' +
    `<button type="button" class="ev-close-btn" data-ev-close aria-label="Exit Expanded View">${IC.close}<span>Exit</span></button>`;

  // Left tools block (Select | Camera | Pan · Orbit/Pan · Capture · Reset)
  const tools = document.createElement('div');
  tools.className = 'ev-tools';
  tools.innerHTML =
    '<div class="ev-seg" role="group" aria-label="Interaction mode">' +
      `<button type="button" class="ev-tool-btn" data-ev-mode="select" aria-pressed="true" title="Select and move objects (V)">${IC.cursor}<span>Select</span></button>` +
      `<button type="button" class="ev-tool-btn" data-ev-mode="camera" aria-pressed="false" hidden title="Control 3D camera (O)">${IC.camera}<span>Camera</span></button>` +
      `<button type="button" class="ev-tool-btn" data-ev-mode="pan" aria-pressed="false" hidden title="Pan zoomed preview">${IC.hand}<span>Pan</span></button>` +
    '</div>' +
    '<div class="ev-seg" data-ev-touch-seg role="group" aria-label="Touch camera mode" hidden>' +
      '<button type="button" class="ev-tool-btn" data-ev-cam-touch="orbit" aria-pressed="true">Orbit</button>' +
      '<button type="button" class="ev-tool-btn" data-ev-cam-touch="pan" aria-pressed="false">Pan</button>' +
    '</div>' +
    `<button type="button" class="ev-tool-btn is-icon-only is-capture" data-ev-capture aria-pressed="false" hidden title="Capture camera keyframes" aria-label="Capture">${IC.key}</button>` +
    `<button type="button" class="ev-tool-btn is-icon-only" data-ev-reset-cam hidden title="Reset camera pose" aria-label="Reset camera">${IC.reset}</button>`;

  // Right preview zoom controls (exact PreviewZoomControls: − | 100% menu | + | ⌖ reset)
  const zoomGrp = document.createElement('div');
  zoomGrp.className = 'ev-zoom-grp';
  zoomGrp.setAttribute('data-ev-zoom-grp', '');
  zoomGrp.innerHTML =
    `<button type="button" class="ev-zbtn" data-ev-zoom="out" aria-label="Zoom out preview" title="Zoom out (Cmd/Ctrl −)">${IC.minus}</button>` +
    '<button type="button" class="ev-zval" data-ev-zoom="menu" title="Preview zoom — double-click empty area or Cmd/Ctrl 0 to reset">100%</button>' +
    `<button type="button" class="ev-zbtn" data-ev-zoom="in" aria-label="Zoom in preview" title="Zoom in (Cmd/Ctrl +)">${IC.plus}</button>` +
    `<button type="button" class="ev-zbtn" data-ev-zoom="fit" disabled aria-label="Reset preview zoom" title="Fit to window, 100% (Cmd/Ctrl 0)">${IC.resetView}</button>` +
    '<div class="ev-zmenu" data-ev-zoom-menu role="menu" hidden></div>';

  const mobZoomReset = document.createElement('button');
  mobZoomReset.type = 'button';
  mobZoomReset.className = 'ev-mobile-zoom-reset';
  mobZoomReset.dataset.evZoom = 'fit';
  mobZoomReset.hidden = true;
  mobZoomReset.title = 'Fit to window, 100%';
  mobZoomReset.setAttribute('aria-label', 'Reset preview zoom');
  mobZoomReset.innerHTML = `${IC.resetView}<span data-ev-mob-zval>100%</span>`;

  const panSurface = document.createElement('div');
  panSurface.className = 'ev-pan-surface';
  panSurface.setAttribute('aria-hidden', 'true');

  function findCameraLayer() {
    const p = api();
    if (!p || !p.ready) return null;
    const layers = p.layers ? p.layers() : [];
    return layers.find((l) => l.type === 'camera') || null;
  }

  function readItem(id) {
    const proj = window.GL_LAB_PROJECT;
    if (!proj || !proj.channels) return null;
    for (const ch of proj.channels) {
      for (const it of (ch.items || [])) {
        if (it.id === id) {
          const ed = (api()?.edits?.().itemEdits?.[id]) || {};
          return { ...it, ...ed };
        }
      }
    }
    return null;
  }

  function snapshotCameraDefault() {
    const cam = findCameraLayer();
    camId = cam ? cam.id : null;
    if (!camId) { camDefault = null; return; }
    let raw = null;
    const proj = window.GL_LAB_PROJECT;
    if (proj && proj.channels) {
      for (const ch of proj.channels) {
        for (const it of (ch.items || [])) if (it.id === camId) raw = it;
      }
    }
    raw = raw || {};
    camDefault = {
      camX: Number(raw.camX) || 0,
      camY: Number(raw.camY) || 0,
      camDolly: Number(raw.camDolly) || 0,
      camTiltX: Number(raw.camTiltX) || 0,
      camTiltY: Number(raw.camTiltY) || 0,
      camRoll: Number(raw.camRoll) || 0,
    };
  }

  const isCameraSelected = () => !!(camId && api()?.ready && api().selected?.() === camId);
  const isCapturing = () => {
    const realCap = $('[data-cam-action="capture"]');
    return !!(realCap && realCap.getAttribute('aria-pressed') === 'true');
  };
  const gesturesDisabled = () => !!(isCapturing() && isCameraSelected());
  const isIdentityView = () => Math.abs(zoom.scale - 1) < 1e-4 && Math.abs(zoom.x) < 0.5 && Math.abs(zoom.y) < 0.5;

  function zoomAbout(factor, ax = 0, ay = 0) {
    const nextScale = clampScale(zoom.scale * factor);
    const ratio = nextScale / zoom.scale;
    if (ratio === 1) return;
    zoom.scale = nextScale;
    zoom.x = ax - (ax - zoom.x) * ratio;
    zoom.y = ay - (ay - zoom.y) * ratio;
  }

  function renderZoomMenu() {
    const menu = zoomGrp.querySelector('[data-ev-zoom-menu]');
    if (!menu) return;
    if (!zoomMenuOpen) { menu.hidden = true; return; }
    const fr = $('.glm-frame');
    const vw = window.GL_LAB_PROJECT?.videoSize?.w || 1920;
    const fw = (fr && fr.getBoundingClientRect().width / Math.max(0.05, zoom.scale)) || 1;
    const oneToOne = vw / Math.max(1, fw);
    const atOne = Math.abs(zoom.scale - oneToOne) < 0.005;
    menu.innerHTML = ZOOM_PRESETS.map((preset) => {
      const active = Math.abs(zoom.scale - preset) < 0.005;
      return `<button type="button" class="ev-zitem${active ? ' active' : ''}" role="menuitem" data-ev-zoom-preset="${preset}">` +
        `<span class="ev-zchk" aria-hidden="true">${active ? '✓' : ''}</span>` +
        `<span>${preset === 1 ? 'Fit to window (100%)' : `${Math.round(preset * 100)}%`}</span></button>`;
    }).join('') +
      '<div class="ev-zdiv"></div>' +
      `<button type="button" class="ev-zitem${atOne ? ' active' : ''}" role="menuitem" data-ev-zoom-preset="${oneToOne.toFixed(5)}">` +
        `<span class="ev-zchk" aria-hidden="true">${atOne ? '✓' : ''}</span>` +
        `<span>1:1 pixels (${Math.round(oneToOne * 100)}%)</span></button>`;
    menu.hidden = false;
  }

  function closeZoomMenu() {
    if (zoomMenuOpen) { zoomMenuOpen = false; renderZoomMenu(); }
  }

  function applyZoom() {
    const view = $('.glm-view');
    if (!view) return;
    const dis = gesturesDisabled();
    const ident = isIdentityView();
    const zoomed = expanded && !dis && !ident;
    B.classList.toggle('ev-zoomed', zoomed);
    if (zoomed) {
      const w = view.clientWidth || 1;
      const h = view.clientHeight || 1;
      view.style.transformOrigin = '50% 50%';
      view.style.transform = `translate(${zoom.x.toFixed(1)}px, ${zoom.y.toFixed(1)}px) scale(${zoom.scale.toFixed(4)})`;
      const cL = Math.max(0, w / 2 + (-w / 2 - zoom.x) / zoom.scale);
      const cR = Math.max(0, w - (w / 2 + (w / 2 - zoom.x) / zoom.scale));
      const cT = Math.max(0, h / 2 + (-h / 2 - zoom.y) / zoom.scale);
      const cB = Math.max(0, h - (h / 2 + (h / 2 - zoom.y) / zoom.scale));
      view.style.clipPath = (cT > 0.5 || cR > 0.5 || cB > 0.5 || cL > 0.5)
        ? `inset(${cT.toFixed(1)}px ${cR.toFixed(1)}px ${cB.toFixed(1)}px ${cL.toFixed(1)}px)`
        : '';
    } else {
      view.style.transform = '';
      view.style.clipPath = '';
    }
    const pct = Math.round(zoom.scale * 100);
    const zv = zoomGrp.querySelector('[data-ev-zoom="menu"]');
    if (zv) { zv.textContent = `${pct}%`; zv.classList.toggle('changed', !ident); zv.disabled = dis; }
    const zOut = zoomGrp.querySelector('[data-ev-zoom="out"]');
    const zIn = zoomGrp.querySelector('[data-ev-zoom="in"]');
    const zFit = zoomGrp.querySelector('[data-ev-zoom="fit"]');
    if (zOut) zOut.disabled = dis || zoom.scale <= MIN_SCALE + 1e-6;
    if (zIn) zIn.disabled = dis || zoom.scale >= MAX_SCALE - 1e-6;
    if (zFit) zFit.disabled = dis || ident;
    zoomGrp.classList.toggle('is-off', dis);
    mobZoomReset.hidden = dis || ident;
    const mzv = mobZoomReset.querySelector('[data-ev-mob-zval]');
    if (mzv) mzv.textContent = `${pct}%`;
    if (zoom.scale <= 1.02 && panTool) panTool = false;
    panSurface.classList.toggle('is-active', expanded && panTool && !ident && !dis);
    if (panSurface.parentNode !== view) view.appendChild(panSurface);
    if (zoomMenuOpen) renderZoomMenu();
  }

  function resetZoom() {
    zoom = { scale: 1, x: 0, y: 0 };
    panTool = false;
    closeZoomMenu();
    applyZoom();
  }

  function setZoom(nextScale) {
    if (gesturesDisabled()) return;
    zoomAbout(clampScale(nextScale) / zoom.scale, 0, 0);
    applyZoom();
    syncUI();
  }

  // Hand pan surface
  let panDrag = null;
  panSurface.addEventListener('pointerdown', (e) => {
    if (!panTool || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    panDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, bx: zoom.x, by: zoom.y };
    panSurface.classList.add('is-dragging');
    panSurface.setPointerCapture?.(e.pointerId);
  });
  panSurface.addEventListener('pointermove', (e) => {
    if (!panDrag || panDrag.id !== e.pointerId) return;
    zoom.x = panDrag.bx + (e.clientX - panDrag.x0);
    zoom.y = panDrag.by + (e.clientY - panDrag.y0);
    applyZoom();
  });
  const endPan = (e) => {
    if (!panDrag || (e && panDrag.id !== e.pointerId)) return;
    panSurface.classList.remove('is-dragging');
    try { panSurface.releasePointerCapture?.(panDrag.id); } catch { /* ignore */ }
    panDrag = null;
  };
  panSurface.addEventListener('pointerup', endPan);
  panSurface.addEventListener('pointercancel', endPan);

  function setExpanded(next) {
    next = !!next;
    if (next === expanded) return;
    expanded = next;
    closeZoomMenu();
    if (!expanded) resetZoom();
    B.classList.toggle('ev-expanded', expanded);
    B.dataset.evExpanded = expanded ? '1' : '0';
    expandBtn.title = expanded ? 'Exit Expanded View (Esc)' : 'Expand View (F)';
    expandBtn.setAttribute('aria-label', expanded ? 'Exit Expanded View' : 'Expand View');
    expandBtn.setAttribute('aria-expanded', String(expanded));
    if (expanded && window.RV?.mode && window.RV.mode() !== 'edit') window.RV.setMode('edit');

    // Integrate cleanly with Chat Connector host fullscreen display mode when available
    if (STUDIO.chat?.requestExpand) {
      if (expanded && STUDIO.chat.canExpand?.() && !STUDIO.chat.isFull?.()) {
        hostExpandedByLightbox = true;
        STUDIO.chat.requestExpand(true, true);
      } else if (!expanded && hostExpandedByLightbox) {
        hostExpandedByLightbox = false;
        STUDIO.chat.requestExpand(false, true);
      }
    }

    requestAnimationFrame(() => { window.dispatchEvent(new Event('resize')); applyZoom(); syncUI(); });
  }

  function setMode(mode) {
    const p = api();
    if (!p || !p.ready) return;
    if (mode === 'camera' && camId) {
      panTool = false;
      if (p.state().playing && !canMoveCameraWhilePlaying(readItem(camId))) p.pause();
      p.select(camId);
    }
    else if (mode === 'pan') { if (isCameraSelected()) p.select(null); panTool = true; }
    else { panTool = false; if (isCameraSelected()) p.select(null); }
    applyZoom();
    syncUI();
  }

  function resetCamera() {
    const p = api();
    if (!p || !p.ready || !camId || !camDefault) return;
    if (p.state().playing && !canMoveCameraWhilePlaying(readItem(camId))) p.pause();
    Object.keys(camDefault).forEach((k) => { p.setLayerValue(camId, k, camDefault[k]); });
    window.LabSide?.toast?.('Camera reset');
    syncUI();
  }

  expandBtn.addEventListener('click', (e) => { e.stopPropagation(); expandBtn.blur(); setExpanded(!expanded); });
  topbar.querySelector('[data-ev-close]').addEventListener('click', (e) => { e.stopPropagation(); setExpanded(false); });

  function handleClick(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    e.stopPropagation();
    if (btn.hasAttribute('data-ev-close')) setExpanded(false);
    else if (btn.dataset.evMode) setMode(btn.dataset.evMode);
    else if (btn.dataset.evCamTouch) { touchCamMode = btn.dataset.evCamTouch; syncUI(); }
    else if (btn.hasAttribute('data-ev-capture')) {
      const realCap = $('[data-cam-action="capture"]');
      if (realCap) { realCap.click(); setTimeout(() => { if (gesturesDisabled()) resetZoom(); syncUI(); }, 40); }
    } else if (btn.hasAttribute('data-ev-reset-cam')) resetCamera();
    else if (btn.dataset.evZoomPreset) {
      const pv = Number(btn.dataset.evZoomPreset);
      closeZoomMenu();
      if (Math.abs(pv - 1) < 0.001) { resetZoom(); syncUI(); } else setZoom(pv);
    } else if (btn.dataset.evZoom === 'menu') { zoomMenuOpen = !zoomMenuOpen; renderZoomMenu(); }
    else if (btn.dataset.evZoom === 'in') { zoomAbout(1.25, 0, 0); applyZoom(); syncUI(); }
    else if (btn.dataset.evZoom === 'out') { zoomAbout(1 / 1.25, 0, 0); applyZoom(); syncUI(); }
    else if (btn.dataset.evZoom === 'fit') { resetZoom(); syncUI(); }
  }
  tools.addEventListener('click', handleClick);
  zoomGrp.addEventListener('click', handleClick);
  mobZoomReset.addEventListener('click', (e) => { e.stopPropagation(); resetZoom(); syncUI(); });
  document.addEventListener('mousedown', (e) => { if (zoomMenuOpen && !zoomGrp.contains(e.target)) closeZoomMenu(); });

  // Mobile touch camera Orbit/Pan + 2-finger pinch dolly on .mi-cam-surface
  const touchPointers = new Map();
  let camPinch = null;
  let mobilePan = null;
  function hookCameraTouch() {
    const surf = $('.mi-cam-surface');
    if (!surf || surf.dataset.evTouchHooked) return;
    surf.dataset.evTouchHooked = '1';
    surf.addEventListener('pointerdown', (e) => {
      if (!surf.classList.contains('is-armed') || e.pointerType !== 'touch') return;
      touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointers.size === 2) {
        e.stopImmediatePropagation(); e.preventDefault();
        const pts = Array.from(touchPointers.values());
        const item = readItem(camId) || {};
        camPinch = {
          dist0: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          mid0: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          camDolly: Number(item.camDolly) || 0,
          camX: Number(item.camX) || 0,
          camY: Number(item.camY) || 0,
        };
        mobilePan = null;
      } else if (touchPointers.size === 1 && touchCamMode === 'pan') {
        e.stopImmediatePropagation(); e.preventDefault();
        const item1 = readItem(camId) || {};
        mobilePan = { id: e.pointerId, x0: e.clientX, y0: e.clientY, camX: Number(item1.camX) || 0, camY: Number(item1.camY) || 0 };
        surf.setPointerCapture?.(e.pointerId);
      }
    }, true);
    surf.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return;
      if (touchPointers.has(e.pointerId)) touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const rect = surf.getBoundingClientRect();
      const p = api();
      if (rect.width <= 0 || rect.height <= 0 || !p || !camId) return;
      if (camPinch && touchPointers.size >= 2) {
        e.stopImmediatePropagation(); e.preventDefault();
        const pts = Array.from(touchPointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        p.setLayerValue(camId, 'camDolly', Math.round((camPinch.camDolly + (dist - camPinch.dist0) * 2.2) * 10) / 10);
        p.setLayerValue(camId, 'camX', clamp(Math.round((camPinch.camX - ((mid.x - camPinch.mid0.x) / rect.width) * 100) * 100) / 100, -200, 200));
        p.setLayerValue(camId, 'camY', clamp(Math.round((camPinch.camY - ((mid.y - camPinch.mid0.y) / rect.height) * 100) * 100) / 100, -200, 200));
      } else if (mobilePan && mobilePan.id === e.pointerId) {
        e.stopImmediatePropagation(); e.preventDefault();
        p.setLayerValue(camId, 'camX', clamp(Math.round((mobilePan.camX - ((e.clientX - mobilePan.x0) / rect.width) * 100) * 100) / 100, -200, 200));
        p.setLayerValue(camId, 'camY', clamp(Math.round((mobilePan.camY - ((e.clientY - mobilePan.y0) / rect.height) * 100) * 100) / 100, -200, 200));
      }
    }, true);
    const endTouch = (e) => {
      if (e.pointerType !== 'touch') return;
      touchPointers.delete(e.pointerId);
      if (touchPointers.size < 2) camPinch = null;
      if (mobilePan && mobilePan.id === e.pointerId) mobilePan = null;
    };
    surf.addEventListener('pointerup', endTouch, true);
    surf.addEventListener('pointercancel', endTouch, true);
  }

  // Exact usePreviewViewport pinch / wheel / trackpad-pan / drag-pan / dblclick-reset on .glm-main
  let vpPending = null;
  let vpRaf = 0;
  let vpPan = null;
  const vpTouchPts = new Map();
  let vpPinch = null;
  let lastGestureScale = 1;

  const inChrome = (t) => !!(t && t.closest && t.closest('.ev-topbar, .glm-transport, .ev-zmenu'));
  function viewAnchor(ev) {
    const view = $('.glm-view');
    const r = view ? view.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    return {
      ax: ev.clientX - (r.left + r.width / 2 - zoom.x),
      ay: ev.clientY - (r.top + r.height / 2 - zoom.y),
    };
  }
  function flushVpWheel() {
    vpRaf = 0;
    const pending = vpPending;
    if (!pending) return;
    vpPending = null;
    if (pending.zoomFactor !== 1) zoomAbout(clampZoomFactor(pending.zoomFactor), pending.anchorX, pending.anchorY);
    if (pending.panDx !== 0 || pending.panDy !== 0) { zoom.x += pending.panDx; zoom.y += pending.panDy; }
    applyZoom();
  }
  function hookViewportGestures(main) {
    if (!main || main.dataset.evVpHooked) return;
    main.dataset.evVpHooked = '1';
    main.addEventListener('wheel', (e) => {
      if (!expanded || gesturesDisabled() || inChrome(e.target)) return;
      e.preventDefault();
      const a = viewAnchor(e);
      if (!vpPending) vpPending = { panDx: 0, panDy: 0, zoomFactor: 1, anchorX: a.ax, anchorY: a.ay };
      if (e.ctrlKey || e.metaKey) {
        vpPending.zoomFactor *= pinchFactor(e.deltaY);
        vpPending.anchorX = a.ax; vpPending.anchorY = a.ay;
      } else if (classifyWheel(e) === 'zoom') {
        vpPending.zoomFactor *= wheelNotchFactor(e.deltaY);
        vpPending.anchorX = a.ax; vpPending.anchorY = a.ay;
      } else {
        vpPending.panDx -= e.deltaX;
        vpPending.panDy -= e.deltaY;
      }
      if (!vpRaf) vpRaf = requestAnimationFrame(flushVpWheel);
    }, { passive: false });
    main.addEventListener('gesturestart', (e) => { if (expanded && !inChrome(e.target)) { e.preventDefault(); lastGestureScale = 1; } });
    main.addEventListener('gesturechange', (e) => {
      if (!expanded || gesturesDisabled() || inChrome(e.target)) return;
      e.preventDefault();
      const factor = e.scale / lastGestureScale;
      lastGestureScale = e.scale;
      const a = viewAnchor(e);
      zoomAbout(factor, a.ax, a.ay);
      applyZoom();
    });
    main.addEventListener('gestureend', (e) => { if (expanded) e.preventDefault(); });
    main.addEventListener('pointerdown', (e) => {
      if (!expanded || gesturesDisabled() || inChrome(e.target)) return;
      if (e.target?.closest?.('.mi-cam-surface.is-armed')) return;
      if (e.pointerType === 'touch') {
        vpTouchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (vpTouchPts.size === 2) {
          e.preventDefault();
          const arr = Array.from(vpTouchPts.values());
          const mx = (arr[0].x + arr[1].x) / 2;
          const my = (arr[0].y + arr[1].y) / 2;
          const a = viewAnchor({ clientX: mx, clientY: my });
          vpPinch = {
            dist0: Math.max(10, Math.hypot(arr[1].x - arr[0].x, arr[1].y - arr[0].y)),
            mid0: { x: mx, y: my, ax: a.ax, ay: a.ay },
            base: { ...zoom },
          };
          vpPan = null;
          return;
        }
      }
      const onFrame = !!e.target?.closest?.('.glm-frame, .glm-sel');
      const panOk = e.button === 1 || (e.button === 0 && (e.altKey || !onFrame));
      if (!panOk) return;
      e.preventDefault();
      vpPan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      main.setPointerCapture?.(e.pointerId);
      main.classList.add('panning');
    });
    main.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && vpTouchPts.has(e.pointerId)) vpTouchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (vpPinch && vpTouchPts.size >= 2) {
        e.preventDefault();
        const pts = Array.from(vpTouchPts.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mx = (pts[0].x + pts[1].x) / 2;
        const my = (pts[0].y + pts[1].y) / 2;
        const nextScale = clampScale(vpPinch.base.scale * (dist / vpPinch.dist0));
        const ratio = nextScale / vpPinch.base.scale;
        zoom.scale = nextScale;
        zoom.x = vpPinch.mid0.ax - (vpPinch.mid0.ax - vpPinch.base.x) * ratio + (mx - vpPinch.mid0.x);
        zoom.y = vpPinch.mid0.ay - (vpPinch.mid0.ay - vpPinch.base.y) * ratio + (my - vpPinch.mid0.y);
        applyZoom();
        return;
      }
      if (!vpPan || vpPan.id !== e.pointerId) return;
      const dx = e.clientX - vpPan.x;
      const dy = e.clientY - vpPan.y;
      if (dx === 0 && dy === 0) return;
      vpPan.x = e.clientX; vpPan.y = e.clientY;
      zoom.x += dx; zoom.y += dy;
      applyZoom();
    });
    const stopVpPan = (e) => {
      if (e?.pointerType === 'touch') { vpTouchPts.delete(e.pointerId); if (vpTouchPts.size < 2) vpPinch = null; }
      if (!vpPan || (e && vpPan.id !== e.pointerId)) return;
      try { main.releasePointerCapture?.(vpPan.id); } catch { /* ignore */ }
      vpPan = null;
      main.classList.remove('panning');
    };
    main.addEventListener('pointerup', stopVpPan);
    main.addEventListener('pointercancel', stopVpPan);
    main.addEventListener('dblclick', (e) => {
      if (!expanded || gesturesDisabled() || inChrome(e.target)) return;
      if (e.target?.closest?.('.glm-frame, .glm-sel, .mi-cam-surface.is-armed')) return;
      resetZoom();
      syncUI();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (e.key === 'Escape' && zoomMenuOpen) { e.preventDefault(); e.stopPropagation(); closeZoomMenu(); return; }
    if (e.key === 'Escape' && expanded) { e.preventDefault(); e.stopPropagation(); setExpanded(false); return; }
    if (expanded && (e.ctrlKey || e.metaKey)) {
      if (e.key === '=' || e.key === '+') { e.preventDefault(); zoomAbout(1.25, 0, 0); applyZoom(); syncUI(); return; }
      if (e.key === '-') { e.preventDefault(); zoomAbout(1 / 1.25, 0, 0); applyZoom(); syncUI(); return; }
      if (e.key === '0') { e.preventDefault(); resetZoom(); syncUI(); return; }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.code === 'KeyF') { e.preventDefault(); setExpanded(!expanded); }
    else if (expanded && e.code === 'KeyV') { e.preventDefault(); setMode('select'); }
    else if (expanded && e.code === 'KeyO' && camId) { e.preventDefault(); setMode('camera'); }
  }, true);

  function place() {
    const main = $('.glm-main');
    const bar = $('.glm-transport');
    if (main) {
      if (topbar.parentNode !== main) main.prepend(topbar);
      hookViewportGestures(main);
    }
    if (bar) {
      if (tools.parentNode !== bar) bar.appendChild(tools);
      if (mobZoomReset.parentNode !== bar) bar.appendChild(mobZoomReset);
      if (zoomGrp.parentNode !== bar) bar.appendChild(zoomGrp);
      if (expandBtn.parentNode !== bar) bar.appendChild(expandBtn);
    }
    hookCameraTouch();
  }

  function syncUI() {
    const p = api();
    if (!p || !p.ready) return;
    if (!camId) snapshotCameraDefault();

    const selId = p.selected?.() || null;
    const layers = p.layers?.() || [];
    const selLayer = layers.find((l) => l.id === selId) || null;
    const hasCam = !!camId;
    const camOn = isCameraSelected();
    const capturing = isCapturing();
    const narrow = window.innerWidth <= 680;

    const camBtn = tools.querySelector('[data-ev-mode="camera"]');
    const selBtn = tools.querySelector('[data-ev-mode="select"]');
    const panBtn = tools.querySelector('[data-ev-mode="pan"]');
    const capBtn = tools.querySelector('[data-ev-capture]');
    const rstBtn = tools.querySelector('[data-ev-reset-cam]');
    if (camBtn) { camBtn.hidden = !hasCam; camBtn.setAttribute('aria-pressed', String(camOn)); }
    if (selBtn) selBtn.setAttribute('aria-pressed', String(!camOn && !panTool));
    if (panBtn) { panBtn.hidden = !(expanded && !isIdentityView() && !gesturesDisabled() && !camOn); panBtn.setAttribute('aria-pressed', String(!camOn && panTool)); }
    if (capBtn) { capBtn.hidden = !(hasCam && camOn && !!$('[data-cam-action="capture"]')); capBtn.setAttribute('aria-pressed', String(capturing)); }
    if (rstBtn) rstBtn.hidden = !(hasCam && camOn);

    const touchSeg = tools.querySelector('[data-ev-touch-seg]');
    if (touchSeg) {
      touchSeg.hidden = !(hasCam && camOn && narrow);
      $$('[data-ev-cam-touch]', touchSeg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.evCamTouch === touchCamMode)));
    }

    const titleEl = topbar.querySelector('[data-ev-title]');
    const proj = window.GL_LAB_PROJECT;
    if (titleEl) titleEl.textContent = (window.RV_CONFIG?.title || proj?.name || proj?.template?.title || 'Preview');

    let statusText = '';
    if (camOn) {
      const ci = readItem(camId) || {};
      statusText = `${capturing ? 'Capturing' : '3D Camera'} · Orbit ${Math.round(Number(ci.camTiltY) || 0)}° / ${Math.round(Number(ci.camTiltX) || 0)}° · Dolly ${Math.round(Number(ci.camDolly) || 0)}`;
    } else if (selLayer) {
      const si = readItem(selLayer.id) || {};
      statusText = `${selLayer.name} · ${(Math.round((Number(si.panX) || 0) * 10) / 10)}%, ${(Math.round((Number(si.panY) || 0) * 10) / 10)}%`;
    } else {
      statusText = hasCam ? '3D Scene' : '2D Scene';
    }
    const stEl = topbar.querySelector('[data-ev-status]');
    if (stEl) stEl.textContent = statusText;

    const hintEl = topbar.querySelector('[data-ev-hint]');
    if (hintEl) {
      hintEl.textContent = camOn
        ? 'Drag orbit · Shift+drag pan · Scroll dolly · V Select · Esc Exit'
        : `Click & drag layers · Pinch zoom${hasCam ? ' · O Camera' : ''} · Esc Exit`;
    }

    applyZoom();
  }

  function loop() {
    syncRaf = requestAnimationFrame(loop);
    place();
  }

  (function boot() {
    const p = api();
    if (!p || !p.ready || !$('.glm-view') || !$('.glm-transport')) { setTimeout(boot, 100); return; }
    snapshotCameraDefault();
    place();
    syncUI();
    cancelAnimationFrame(syncRaf);
    loop();
    setInterval(syncUI, 220);
    window.addEventListener('rv:remount', () => setTimeout(() => { camId = null; snapshotCameraDefault(); place(); syncUI(); }, 60));
    window.addEventListener('resize', syncUI);
  })();

  return {
    isExpanded: () => expanded,
    expand: () => setExpanded(true),
    collapse: () => setExpanded(false),
    toggle: () => setExpanded(!expanded),
    resetZoom: () => { resetZoom(); syncUI(); },
    view: () => ({ ...zoom }),
  };
}
