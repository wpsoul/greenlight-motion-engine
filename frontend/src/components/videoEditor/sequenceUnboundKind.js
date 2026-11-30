// Which sequence items are unbound (sequenceUnbound.js's header says what that is): the pure checks, with no import, so code that
// only asks the question (captureEditor.js, and with it the Node import script capture/recorded.mjs) does not bring in three.
// sequenceUnbound.js re-exports them.

// projectCamera.js CAMERA_CHANNEL_KIND (that module does not load under node's resolver).
const CAMERA_CHANNEL_KIND = 'camera';

// The container kinds that play a nested timeline as authored. A grid lays its members out and is real 3D already.
const UNBOUND_MEDIA_TYPES = new Set(['sequence', 'take']);

/** Does the nested timeline carry a camera of its own (a clip on its camera channel)? */
export function sequenceHasOwnCamera(sequence) {
  const channels = sequence?.channels;
  if (!Array.isArray(channels)) return false;
  for (const ch of channels) {
    if (ch?.kind === CAMERA_CHANNEL_KIND && ch.visible !== false && ch.items?.length) return true;
  }
  return false;
}

/** The item asks for it and its clip can take it (see sequenceUnbound.js's header). Read by every path that poses or films the plate. */
export function isUnboundSequence(clip, item) {
  return item?.unbound === true
    && !!clip?.sequence
    && UNBOUND_MEDIA_TYPES.has(clip.mediaType)
    && (item.parentCamera === true || !sequenceHasOwnCamera(clip.sequence));
}

/** The item films a sequence that has a camera of its own with the parent's camera instead (Parent camera, see the header). */
export function usesParentCamera(clip, item) {
  return item?.parentCamera === true && isUnboundSequence(clip, item) && sequenceHasOwnCamera(clip.sequence);
}
