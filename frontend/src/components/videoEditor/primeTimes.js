// (warmfix) Where a render's warm-up primes the 3D layers (renderWarmup.waitForMediaReady), as its own module so the node tests run it
// (warmupBuilds.test.mjs): renderWarmup.js re-exports it.
import { getTimelineLayout } from './speedUtils.js';
import { RIG_MEDIA_TYPE } from './rig3d.js';

// Where to prime the 3D layers: the render's first frame, and the first frame of
// each model / rig layer that is on screen inside the render. A prime only loads
// what that frame DRAWS, so priming at 0 alone left a set starting later (a rig at
// 0.5 s, or a range render opening inside one) to load during the encode — its
// opening frames came out as the bare background. Nested sequences fall back to
// the first frame.
export function model3dPrimeTimes(channels, clips, from = 0, to = Infinity) {
  const ids = new Set((clips || [])
    .filter((c) => c?.mediaType === "model3d" || c?.mediaType === RIG_MEDIA_TYPE)
    .map((c) => c.id));
  const times = new Set([from]);
  for (const ch of channels || []) {
    if (!ch?.items?.length || ch.visible === false) continue;
    const layout = getTimelineLayout(ch.items, { unsnapped: ch.unsnapped });
    ch.items.forEach((item, i) => {
      const at = layout[i];
      // 3D Text layers draw through the same lazily loaded pass (and its HDR).
      const text3d = item?.text3d?.enabled === true && (clips || []).some((c) => c?.id === item.clipId && c.mediaType === "text");
      if (!at || (!ids.has(item.clipId) && !text3d) || at.endTime <= from || at.startTime >= to) return;
      times.add(Math.max(from, at.startTime));
    });
  }
  return [...times].sort((a, b) => a - b).slice(0, 6);
}
