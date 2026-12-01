import { useEffect, useMemo, useRef } from 'react';
import { ZOOM_MAX, ZOOM_MIN } from './smartZoomCamera';
import { getItemKeyframeValues } from './gsapTransitions';
import { captureAdjustments, layerScreen } from './captureScreen';

/*
 * Zoom mode in the preview: with a zoom range picked on the camera layer, the preview is its framing surface.
 * Drag moves the zoomed view (the picture follows the pointer); scroll or pinch zooms, about the pointer.
 * Double-click gives the range back to the clicks (or, with no recording, centres it). Each gesture makes the range a
 * fixed point at its own zoom (smartZoomCamera.js: { mode: 'fixed', point, zoom }), so the view lands exactly there.
 *
 * Same surface rules as Capture Camera (CameraCaptureOverlay): native non-passive wheel, values re-derived from a
 * snapshot taken at gesture start, one undo entry per drag or wheel burst.
 */
const WHEEL_BURST_MS = 400;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fit = (c, z) => clamp(c, 0.5 / z, 1 - 0.5 / z); // a view that stays inside the frame
// A pointer (0–1 of the overlay) as the point of the picture the camera frames under it: back through an AR video's Camera Lock crop
// or Mirror over the picture (captureScreen.js; `m` { screen, W, H }, no map: as it is).
const pictureAt = (m, fx, fy) => {
  if (!m?.screen) return { x: fx, y: fy };
  const p = m.screen.inverse(fx * m.W, fy * m.H);
  return { x: p.x / m.W, y: p.y / m.H };
};

/** The strip above the preview (Capture Camera's), saying what the gestures do or why they wait. */
export function ZoomEditHint({ edit, inside, playing }) {
  return (
    <div className="ve-cam-capture-bar ve-zoom-edit-bar" role="status">
      <div className="ve-cam-capture-hint">
        {playing
          ? `Pause playback to frame zoom ${edit.n}`
          : !inside
            ? `Move the playhead into zoom ${edit.n} to frame it`
            : `Zoom ${edit.n} · Drag to move · Scroll or pinch to zoom · Double-click ${edit.canFollow ? 'to follow the clicks again' : 'to centre it'}`}
      </div>
    </div>
  );
}

export default function ZoomRangeOverlay({
  edit, // VideoEditor's zoomEdit: { itemId, rangeId, n, range, presetZoom, spans, canFollow }
  pose = null, // the evaluated camera at the playhead (camZoom / camX / camY)
  armed = false,
  onPatch,
  // the project's channels and the playhead, with the frame's size: an AR video's Camera Lock crop or Mirror (captureScreen.js) over
  // the picture moves, zooms, turns or flips what the camera frames, so the pointer is read back through it
  channels = null,
  currentTime = 0,
  videoWidth = 0,
  videoHeight = 0,
}) {
  const rootRef = useRef(null);
  const editRef = useRef(edit); editRef.current = edit;
  const poseRef = useRef(pose); poseRef.current = pose;
  const armedRef = useRef(armed); armedRef.current = armed;
  const patchRef = useRef(onPatch); patchRef.current = onPatch;
  const dragRef = useRef(null);
  const wheelRef = useRef(null);
  // the whole picture's capture map at the playhead (every crop / Mirror over the stack), or null; and the pointer (0–1 of the
  // overlay) as the point of the picture the camera frames under it
  const captureAdj = useMemo(() => captureAdjustments(channels), [channels]);
  const screen = useMemo(() => (videoWidth > 0 && videoHeight > 0
    ? layerScreen(captureAdj, { channelIndex: -1 }, currentTime, videoWidth, videoHeight, getItemKeyframeValues) : null),
  [captureAdj, currentTime, videoWidth, videoHeight]);
  const mapRef = useRef(null);
  useEffect(() => { mapRef.current = screen ? { screen, W: videoWidth, H: videoHeight } : null; }, [screen, videoWidth, videoHeight]);

  // Where the range frames now: its own point and zoom, or (still following the clicks) what the preview shows.
  const baseline = () => {
    const e = editRef.current;
    const r = e?.range;
    const zSet = Number(r?.zoom) > 0 ? Number(r.zoom) : e?.presetZoom || 1.45;
    if (r?.mode === 'fixed' && r.point) return { x: r.point.x, y: r.point.y, z: zSet };
    const p = poseRef.current;
    const z = Number(p?.camZoom) > 1.01 ? Number(p.camZoom) : zSet;
    const x = Number(p?.camZoom) > 1.01 ? 0.5 + Number(p.camX || 0) / (100 * z) : 0.5;
    const y = Number(p?.camZoom) > 1.01 ? 0.5 + Number(p.camY || 0) / (100 * z) : 0.5;
    return { x, y, z };
  };
  const write = (v, replace) => {
    const e = editRef.current;
    if (!e) return;
    const z = Math.round(clamp(v.z, ZOOM_MIN, ZOOM_MAX) * 1000) / 1000;
    patchRef.current?.(e.itemId, e.rangeId, {
      mode: 'fixed',
      zoom: z,
      point: { x: Math.round(fit(v.x, z) * 1e4) / 1e4, y: Math.round(fit(v.y, z) * 1e4) / 1e4 },
    }, replace);
  };

  const onPointerDown = (event) => {
    if (!armedRef.current || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = rootRef.current?.getBoundingClientRect();
    const at = rect && rect.width > 0 && rect.height > 0 ? pictureAt(mapRef.current, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height) : null;
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at, base: baseline(), dirty: false };
    rootRef.current?.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event) => {
    const d = dragRef.current;
    if (!d || d.id !== event.pointerId) return;
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    let dx = (event.clientX - d.x) / rect.width;
    let dy = (event.clientY - d.y) / rect.height;
    if (!dx && !dy) return;
    if (d.at && mapRef.current) {
      // the drag as the picture under the crop / Mirror moves (a flip turns it round, a crop's zoom shortens it)
      const now = pictureAt(mapRef.current, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
      dx = now.x - d.at.x; dy = now.y - d.at.y;
    }
    // The picture follows the pointer: the view centre moves the other way, by the drag over the zoom.
    write({ x: d.base.x - dx / d.base.z, y: d.base.y - dy / d.base.z, z: d.base.z }, d.dirty);
    d.dirty = true;
  };
  const endDrag = (event) => {
    const d = dragRef.current;
    if (!d || (event && d.id !== event.pointerId)) return;
    dragRef.current = null;
    try { rootRef.current?.releasePointerCapture?.(d.id); } catch { /* gone */ }
  };
  const onDoubleClick = (event) => {
    const e = editRef.current;
    if (!armedRef.current || !e) return;
    event.preventDefault();
    if (e.canFollow) patchRef.current?.(e.itemId, e.rangeId, { mode: 'follow', point: undefined });
    else write({ x: 0.5, y: 0.5, z: baseline().z }, false);
  };

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return undefined;
    const onWheel = (event) => {
      if (!armedRef.current || !editRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = node.getBoundingClientRect();
      let burst = wheelRef.current;
      if (!burst) {
        burst = { cur: baseline(), dirty: false, timer: 0 };
        wheelRef.current = burst;
      }
      clearTimeout(burst.timer);
      burst.timer = setTimeout(() => { wheelRef.current = null; }, WHEEL_BURST_MS);
      // Pinch arrives as ctrl+wheel with small deltas; a mouse wheel in notches of ~100.
      const k = event.ctrlKey || event.metaKey ? 0.012 : 0.0018;
      const z0 = burst.cur.z;
      const z1 = clamp(z0 * Math.exp(-event.deltaY * k), ZOOM_MIN, ZOOM_MAX);
      // Zoom about the pointer: the picture point under it stays under it.
      const under = rect.width > 0 && rect.height > 0 ? pictureAt(mapRef.current, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height) : { x: 0.5, y: 0.5 };
      const px = under.x - 0.5;
      const py = under.y - 0.5;
      const ux = burst.cur.x + px / z0;
      const uy = burst.cur.y + py / z0;
      burst.cur = { x: fit(ux - px / z1, z1), y: fit(uy - py / z1, z1), z: z1 };
      write(burst.cur, burst.dirty);
      burst.dirty = true;
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (wheelRef.current) clearTimeout(wheelRef.current.timer);
      wheelRef.current = null;
    };
    // Reads refs only, so the listener never re-attaches.
  }, []);

  return (
    <div
      ref={rootRef}
      className={`ve-cam-capture-overlay ve-zoom-edit-overlay${armed ? ' armed' : ''}`}
      data-zoom-edit={edit?.rangeId || ''}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onDoubleClick}
    />
  );
}
