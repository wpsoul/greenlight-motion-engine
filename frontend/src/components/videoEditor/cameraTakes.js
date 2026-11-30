// Multi-Camera ("Мультикамера") — Takes-style multiple independent cameras on the
// project's singleton Camera channel.
//
// Design:
//   - The active camera's clips live directly in `cameraChannel.items`, so Player,
//     WorldRenderer, CameraCaptureOverlay, CameraMoveMap, keyframes, rigs, paths,
//     Smart Zoom, and WebCodecs export read it unchanged.
//   - When a project has 2+ cameras, `cameraChannel` also carries:
//       activeCameraId: string
//       cameras: [{ id, name, items }]
//     Switching cameras syncs the live `cameraChannel.items` back into the outgoing
//     camera entry, then swaps `cameraChannel.items` to the target camera's items.
//   - Single-camera projects keep zero extra fields until the user creates a 2nd
//     camera (and collapse cleanly back when deleted down to 1).

const CAMERA_CHANNEL_KIND = 'camera';
const CAMERA_MEDIA_TYPE = 'camera';
const CAMERA_CLIP_DURATION_SECONDS = 5;
const CLIP_SOURCE_LOCAL = 'local';

const isCameraChannel = (channel) => !!channel && channel.kind === CAMERA_CHANNEL_KIND;
const findCameraChannel = (channels) => (channels || []).find(isCameraChannel) || null;

export const CAMERA_VARIANTS_MAX = 24;

function cloneJson(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function defaultId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `cam-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function slugifyCameraName(name) {
  return String(name || 'camera')
    .replace(/[^a-zA-Z0-9\u0400-\u04FF_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'camera';
}

function firstCameraName(channel, fallback = 'Cam 1') {
  const custom = typeof channel?.items?.[0]?.customName === 'string' ? channel.items[0].customName.trim() : '';
  if (custom) return custom;
  const chName = typeof channel?.name === 'string' ? channel.name.trim() : '';
  if (chName && chName.toLowerCase() !== 'camera') return chName;
  return fallback;
}

/**
 * Return the camera channel's normalized list of cameras with the active entry's
 * `items` synced to the live `channel.items`.
 */
export function listCameras(cameraChannel) {
  if (!cameraChannel || !isCameraChannel(cameraChannel)) return [];
  const liveItems = Array.isArray(cameraChannel.items) ? cameraChannel.items : [];
  const raw = Array.isArray(cameraChannel.cameras) ? cameraChannel.cameras.filter((c) => c && typeof c === 'object' && c.id) : [];
  if (raw.length === 0) {
    const id = typeof cameraChannel.activeCameraId === 'string' && cameraChannel.activeCameraId
      ? cameraChannel.activeCameraId
      : 'cam-1';
    return [{
      id,
      name: firstCameraName(cameraChannel, 'Cam 1'),
      items: liveItems,
    }];
  }
  const activeId = raw.some((c) => c.id === cameraChannel.activeCameraId)
    ? cameraChannel.activeCameraId
    : raw[0].id;
  return raw.map((c, idx) => ({
    id: String(c.id),
    name: (typeof c.name === 'string' && c.name.trim()) ? c.name.trim() : `Cam ${idx + 1}`,
    items: c.id === activeId ? liveItems : (Array.isArray(c.items) ? c.items : []),
  }));
}

export function activeCameraOf(cameraChannel) {
  const cameras = listCameras(cameraChannel);
  if (cameras.length === 0) return { camera: null, index: -1, cameras: [] };
  const rawActiveId = cameraChannel?.activeCameraId;
  const idx = cameras.findIndex((c) => c.id === rawActiveId);
  const index = idx >= 0 ? idx : 0;
  return { camera: cameras[index], index, cameras };
}

export function hasMultiCameras(channels) {
  const ch = findCameraChannel(channels);
  return listCameras(ch).length > 1;
}

/**
 * Sanitizer helper called from editorState.js `sanitizeChannel` on camera channels.
 * Preserves multi-camera entries across save/load/autosave/undo while keeping
 * single-camera channels untouched.
 */
export function sanitizeCameraVariants(channel, clipIds, sanitizeTimelineFn) {
  if (!channel || channel.kind !== CAMERA_CHANNEL_KIND) return {};
  const raw = Array.isArray(channel.cameras) ? channel.cameras : null;
  if (!raw || raw.length === 0) return {};
  const liveItems = sanitizeTimelineFn(Array.isArray(channel.items) ? channel.items : [], clipIds);
  const seen = new Set();
  const clean = [];
  for (let i = 0; i < raw.length && clean.length < CAMERA_VARIANTS_MAX; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const id = (typeof entry.id === 'string' && entry.id.trim()) ? entry.id.trim().slice(0, 80) : `cam-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = (typeof entry.name === 'string' && entry.name.trim()) ? entry.name.trim().slice(0, 80) : `Cam ${clean.length + 1}`;
    const isAct = id === channel.activeCameraId || (clean.length === 0 && !raw.some((c) => c?.id === channel.activeCameraId));
    const items = isAct
      ? liveItems
      : sanitizeTimelineFn(Array.isArray(entry.items) ? entry.items : [], clipIds);
    clean.push({ id, name, items });
  }
  if (clean.length <= 1) return {};
  const activeCameraId = clean.some((c) => c.id === channel.activeCameraId) ? channel.activeCameraId : clean[0].id;
  // Sync live items into the active entry so the persisted snapshot is always fresh.
  const synced = clean.map((c) => (c.id === activeCameraId ? { ...c, items: liveItems } : c));
  return { activeCameraId, cameras: synced };
}

/** Short mode/pose summary for the Camera header dropdown row. */
export function cameraVariantSummary(cam) {
  const item = cam?.items?.[0];
  if (!item) return 'Empty';
  const mode = item.cameraMoveMode || 'free';
  if (mode === 'rig') {
    const type = item.cameraRig?.type || 'orbit';
    return `Rig · ${type.charAt(0).toUpperCase()}${type.slice(1)}`;
  }
  if (mode === 'path') {
    const pts = Array.isArray(item.cameraPath?.points) ? item.cameraPath.points.length : 0;
    return pts > 0 ? `Path · ${pts} pts` : 'Path';
  }
  if (mode === 'smartZoom') {
    const n = Array.isArray(item.smartZoom?.ranges) ? item.smartZoom.ranges.length : 0;
    return n > 0 ? `Zoom · ${n}` : 'Zoom';
  }
  const yaw = Math.round(Number(item.camTiltY) || 0);
  const pitch = Math.round(Number(item.camTiltX) || 0);
  const dolly = Math.round(Number(item.camDolly) || 0);
  if (yaw || pitch) return `Free · ${yaw}°/${pitch}°`;
  if (dolly) return `Free · ${dolly}px`;
  const kfCount = Object.values(item.propertyKeyframes || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
  return kfCount > 0 ? `Free · ${kfCount} keys` : 'Free';
}

function nextCameraName(cameras) {
  const used = new Set(cameras.map((c) => c.name.toLowerCase()));
  for (let n = cameras.length + 1; n < cameras.length + 100; n += 1) {
    const candidate = `Cam ${n}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `Cam ${cameras.length + 1}`;
}

function cloneCameraItemsWithFreshClips(sourceItems, clipsById, newCamName, makeId) {
  const newClips = [];
  const newItems = (sourceItems || []).map((it, idx) => {
    const srcClip = clipsById.get(it.clipId);
    const clipId = makeId();
    const duration = Math.max(0.1, Number(srcClip?.duration) || (Number(it.trimEnd) - Number(it.trimStart)) || CAMERA_CLIP_DURATION_SECONDS);
    newClips.push({
      id: clipId,
      source: CLIP_SOURCE_LOCAL,
      mediaType: CAMERA_MEDIA_TYPE,
      url: '',
      proxyUrl: null,
      name: sourceItems.length > 1 ? `${newCamName} #${idx + 1}` : newCamName,
      duration,
    });
    const cloned = cloneJson(it);
    cloned.id = makeId();
    cloned.clipId = clipId;
    cloned.customName = sourceItems.length > 1 ? `${newCamName} #${idx + 1}` : newCamName;
    return cloned;
  });
  return { newClips, newItems };
}

/**
 * Create a new camera variant on the project's Camera channel (duplicate active/source
 * camera OR create a fresh neutral camera) and activate it.
 */
export function createCameraVariant(channels, clips, {
  duplicate = true,
  sourceCameraId = null,
  name = null,
  createId = defaultId,
  makeTimelineItem = null,
  defaultDuration = CAMERA_CLIP_DURATION_SECONDS,
} = {}) {
  const camCh = findCameraChannel(channels);
  if (!camCh) return null;
  const { camera: activeCam, cameras } = activeCameraOf(camCh);
  if (cameras.length >= CAMERA_VARIANTS_MAX) return null;

  const newName = (typeof name === 'string' && name.trim()) ? name.trim().slice(0, 80) : nextCameraName(cameras);
  const newId = createId();
  const clipsById = new Map((clips || []).map((c) => [c.id, c]));
  const sourceCam = (sourceCameraId && cameras.find((c) => c.id === sourceCameraId)) || activeCam || cameras[0];

  let newClips = [];
  let newItems = [];
  if (duplicate && sourceCam?.items?.length) {
    const cloned = cloneCameraItemsWithFreshClips(sourceCam.items, clipsById, newName, createId);
    newClips = cloned.newClips;
    newItems = cloned.newItems;
  } else {
    const refItem = sourceCam?.items?.[0] || null;
    const refClip = refItem ? clipsById.get(refItem.clipId) : null;
    const start = Math.max(0, Number(refItem?.freeStart) || 0);
    const dur = Math.max(
      0.5,
      refItem ? ((Number(refItem.trimEnd) || Number(refClip?.duration) || defaultDuration) - (Number(refItem.trimStart) || 0)) : defaultDuration,
    );
    const clipId = createId();
    newClips = [{
      id: clipId,
      source: CLIP_SOURCE_LOCAL,
      mediaType: CAMERA_MEDIA_TYPE,
      url: '',
      proxyUrl: null,
      name: newName,
      duration: dur,
    }];
    const baseItem = typeof makeTimelineItem === 'function'
      ? makeTimelineItem(clipId, dur)
      : { id: createId(), clipId, trimStart: 0, trimEnd: dur, freeStart: start, propertyKeyframes: {} };
    newItems = [{
      ...baseItem,
      freeStart: start,
      customName: newName,
      cameraMoveMode: 'free',
    }];
  }

  // Persist current live items into the outgoing active camera before swapping
  const updatedCameras = [
    ...cameras.map((c) => ({ ...c, items: cloneJson(c.items) })),
    { id: newId, name: newName, items: cloneJson(newItems) },
  ];

  const nextChannels = channels.map((ch) => (ch.id === camCh.id
    ? {
      ...ch,
      activeCameraId: newId,
      cameras: updatedCameras,
      items: newItems,
    }
    : ch));

  const nextClips = [...newClips, ...(clips || [])];
  return {
    channels: nextChannels,
    clips: nextClips,
    newCamera: { id: newId, name: newName, items: newItems },
    selectedItemId: newItems[0]?.id || null,
  };
}

/**
 * Switch the Camera channel to another camera variant non-destructively.
 */
export function switchCameraVariant(channels, targetCameraId) {
  const camCh = findCameraChannel(channels);
  if (!camCh) return null;
  const { camera: activeCam, cameras } = activeCameraOf(camCh);
  if (cameras.length <= 1) return null;
  const target = cameras.find((c) => c.id === targetCameraId);
  if (!target || target.id === activeCam?.id) return null;

  const synced = cameras.map((c) => ({ ...c, items: cloneJson(c.items) }));
  const nextItems = cloneJson(target.items);

  const nextChannels = channels.map((ch) => (ch.id === camCh.id
    ? {
      ...ch,
      activeCameraId: target.id,
      cameras: synced,
      items: nextItems,
    }
    : ch));

  return {
    channels: nextChannels,
    activeCamera: { ...target, items: nextItems },
    selectedItemId: nextItems[0]?.id || null,
  };
}

/**
 * Rename any camera variant (active or inactive).
 */
export function renameCameraVariant(channels, cameraId, nextName) {
  const trimmed = String(nextName || '').trim().slice(0, 80);
  if (!trimmed) return null;
  const camCh = findCameraChannel(channels);
  if (!camCh) return null;
  const { camera: activeCam, cameras } = activeCameraOf(camCh);
  const target = cameras.find((c) => c.id === cameraId);
  if (!target) return null;

  // Single-camera project: write customName onto the item directly (no multi-camera array needed)
  if (cameras.length <= 1) {
    const nextChannels = channels.map((ch) => (ch.id === camCh.id
      ? {
        ...ch,
        items: (ch.items || []).map((it, idx) => (idx === 0 ? { ...it, customName: trimmed } : it)),
      }
      : ch));
    return { channels: nextChannels };
  }

  const nextCameras = cameras.map((c) => {
    if (c.id !== cameraId) return { ...c, items: cloneJson(c.items) };
    const renamedItems = cloneJson(c.items).map((it, idx) => (idx === 0 ? { ...it, customName: trimmed } : it));
    return { ...c, name: trimmed, items: renamedItems };
  });
  const isAct = activeCam?.id === cameraId;
  const nextLiveItems = isAct
    ? (camCh.items || []).map((it, idx) => (idx === 0 ? { ...it, customName: trimmed } : it))
    : camCh.items;

  const nextChannels = channels.map((ch) => (ch.id === camCh.id
    ? { ...ch, cameras: nextCameras, activeCameraId: activeCam.id, items: nextLiveItems }
    : ch));
  return { channels: nextChannels };
}

/**
 * Delete a camera variant (requires >= 2 cameras; deleting the last remaining camera
 * clip is handled by deleting the timeline item). Collapses cleanly back to a plain
 * single-camera channel when 1 camera remains.
 */
export function deleteCameraVariant(channels, cameraId) {
  const camCh = findCameraChannel(channels);
  if (!camCh) return null;
  const { camera: activeCam, index: activeIdx, cameras } = activeCameraOf(camCh);
  if (cameras.length <= 1) return null;
  const removeIdx = cameras.findIndex((c) => c.id === cameraId);
  if (removeIdx < 0) return null;

  const remaining = cameras.filter((c) => c.id !== cameraId).map((c) => ({ ...c, items: cloneJson(c.items) }));
  const nextActive = activeCam.id === cameraId
    ? remaining[Math.min(activeIdx, remaining.length - 1)]
    : remaining.find((c) => c.id === activeCam.id) || remaining[0];
  const nextItems = cloneJson(nextActive.items);

  const nextChannels = channels.map((ch) => {
    if (ch.id !== camCh.id) return ch;
    const base = { ...ch, items: nextItems };
    if (remaining.length <= 1) {
      delete base.cameras;
      delete base.activeCameraId;
      if (base.items[0] && nextActive.name) {
        base.items = base.items.map((it, i) => (i === 0 ? { ...it, customName: nextActive.name } : it));
      }
      return base;
    }
    return { ...base, activeCameraId: nextActive.id, cameras: remaining };
  });

  return {
    channels: nextChannels,
    activeCamera: { ...nextActive, items: nextItems },
    selectedItemId: nextItems[0]?.id || null,
  };
}

/**
 * Build collision-free output filenames for a batch multi-camera render.
 */
export function buildCameraRenderSpecs(selectedCameras, baseFileName = 'render') {
  const prefix = String(baseFileName || 'render')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'render';
  const used = new Set();
  return (selectedCameras || []).map((cam, idx) => {
    const camSlug = slugifyCameraName(cam?.name || `Cam_${idx + 1}`);
    const base = selectedCameras.length === 1 ? prefix : `${prefix}__${camSlug}`;
    let fileName = base;
    let n = 2;
    while (used.has(fileName.toLowerCase())) {
      fileName = `${base}_${n}`;
      n += 1;
    }
    used.add(fileName.toLowerCase());
    return {
      cameraId: cam.id,
      cameraName: cam.name || `Cam ${idx + 1}`,
      fileName,
    };
  });
}
