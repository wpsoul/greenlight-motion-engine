/*
 * Video Loop — `item.videoLoop: true` on a VIDEO item (stored only when true; editorState.sanitizeTimelineItem).
 *
 * The item's source is its media repeated end to end. `trimStart` / `trimEnd` keep addressing that unrolled source, so
 * `trimEnd` may pass the media's end (the layer then outlives its video) and every trim, split and speed-map sum stays
 * what it was; the frame shown is that time modulo the media's length (`clip.duration`), 0 being the media's first
 * frame — MotionFast's `clockTime % duration`, and an animated image's `loop` (animatedImage.resolveAnimatedTime).
 * Without the field nothing here changes a number: an item (or an older app, whose sanitizer drops the field) plays its
 * video once and holds the last frame.
 *
 * wrapVideoSourceTime is THE wrap: calculateVideoTime (engine/layerHelpers.js) ends in it, and every place that turns
 * a video item's time into a source time hands it the item's clip (mediaClock.visitVideosAtTime for the export and the
 * still, channelRender for the preview, setupMesh's stabilization and cursor, the object tracks, live layers, Motion
 * Follow). The preview's <video> loops by itself (video.loop, channelRender) and its time is read back through
 * unwrapVideoSourceTime; the export's sound is laid lap by lap (videoLoopPieces). Pure: no imports.
 */

/** One lap in seconds: the clip's length when `item` loops and `clip` is a video of known length, else 0 (no wrap). */
export function videoLoopPeriod(item, clip) {
  // (a sequence's prerender plays as a video in the preview: it is a container, never looped)
  if (item?.videoLoop !== true || clip?.mediaType !== 'video' || clip.prerenderOf) return 0;
  const d = Number(clip.duration);
  return Number.isFinite(d) && d > 0 ? d : 0;
}

/** A source time `t` of the unrolled source → the media time it shows. `t` itself (the same number) without a loop. */
export function wrapVideoSourceTime(item, clip, t) {
  const d = videoLoopPeriod(item, clip);
  if (!(d > 0) || !(t >= d)) return t;
  return t % d;
}

/** The inverse for a playing element: its media time `mediaTime` (one lap) → the unrolled source time of the lap
 *  nearest `near` (the source time the clock asks for). `mediaTime` itself without a loop. */
export function unwrapVideoSourceTime(item, clip, mediaTime, near) {
  const d = videoLoopPeriod(item, clip);
  if (!(d > 0) || !Number.isFinite(near)) return mediaTime;
  return mediaTime + Math.round((near - mediaTime) / d) * d;
}

/**
 * A looping video's sound in an export: the unrolled source interval [from, to] (seconds, placed linearly from `at`)
 * cut at every lap → [{ at, trimStart, trimEnd }], each a piece of the file. One piece, unchanged, without a loop.
 */
export function videoLoopPieces(item, clip, at, from, to) {
  const d = videoLoopPeriod(item, clip);
  if (!(d > 0) || !(to > from)) return [{ at, trimStart: from, trimEnd: to }];
  const out = [];
  let a = from;
  for (let guard = 0; a < to - 1e-9 && guard < 100000; guard += 1) {
    const lap = Math.floor(a / d + 1e-9);
    const end = Math.min(to, (lap + 1) * d);
    const s = a - lap * d;
    if (end - a > 1e-6) out.push({ at: at + (a - from), trimStart: Math.max(0, s), trimEnd: Math.max(0, s) + (end - a) });
    a = end;
  }
  return out;
}

/** capabilities.json → layerFields.videoLoop (frontend/scripts/generate-video-editor-capabilities.mjs). */
export const VIDEO_LOOP_CAPABILITY = Object.freeze({
  field: 'videoLoop',
  type: 'boolean',
  default: false,
  appliesTo: 'items whose clip is a video (mediaType "video")',
  readMe: 'videoLoop: true makes a video layer loop: its source is the media repeated end to end, so the layer may be longer than its video — set trimEnd past the media\'s length (the layer runs (trimEnd - trimStart) / speed seconds) and the frame shown is the unrolled source time modulo the clip\'s `duration` (0 = the media\'s first frame; trimStart is where the first lap starts and may be any time >= 0). Keep the clip\'s `duration` the media\'s real length: it is the lap. '
    + 'The sound loops with the picture (preview and export); a muted layer stays silent. Speed curves, Posterize Time, cross transitions, sequences and templates all go through the same wrap. Absent or false: the video plays once and holds its last frame (an older app does that with the field too). '
    + 'Essential templates set it on their card videos (the video runs on the template\'s clock, as MotionFast\'s cards did: trimStart = the layer\'s start modulo the video\'s length); a script may write videoLoop: false on a video layer to play it once.',
});
