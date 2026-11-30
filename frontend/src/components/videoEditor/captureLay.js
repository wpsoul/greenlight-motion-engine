/*
 * item.captureLay: how a layer was laid into a GreenLight Capture take (captureEditor.js relay, the VFX tab). Its own file so the
 * project sanitizer (editorState.js) keeps it without loading the take maths.
 */
export const LAY_KINDS = ['surface', 'point'];

export const FOLLOW_OFF_CM = 300;
const CENTRE_PX = 100000;

/**
 * { take, at: 'surface' | 'point', surface (scene id) | absent, from (the take frame it was laid from), turn (degrees on its
 * surface), level (a model or a preset: never turned to the camera), follow ('person': at a point, keyed to the person's
 * track), off ([x, y, z] cm from the person: x right as seen from frame `from`, y up, z towards that camera), centre ([x, y, z]
 * px: an Unbound sequence's nested content's middle in its own space, the point laid on the spot instead of its origin), bounds
 * ([x0, y0, z0, x1, y1, z1] px in that space: the box round what it draws, so that laid on a surface it rests against it) }.
 * Unknown fields dropped; null when it is not one.
 */
export function sanitizeCaptureLay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const take = typeof raw.take === 'string' ? raw.take.trim().slice(0, 40) : '';
  if (!take || !LAY_KINDS.includes(raw.at)) return null;
  const out = { take, at: raw.at };
  if (typeof raw.surface === 'string' && /^s[0-9]{1,3}$/.test(raw.surface)) out.surface = raw.surface;
  if (Number.isFinite(raw.from) && raw.from >= 0) out.from = Math.round(raw.from);
  if (Number.isFinite(raw.turn)) out.turn = Math.round(Math.max(-360, Math.min(360, raw.turn)) * 1e4) / 1e4;
  if (raw.level === true) out.level = true;
  if (Array.isArray(raw.centre) && raw.centre.length === 3 && raw.centre.every(Number.isFinite) && raw.centre.some((v) => Math.abs(v) >= 0.05)) {
    out.centre = raw.centre.map((v) => Math.round(Math.max(-CENTRE_PX, Math.min(CENTRE_PX, v)) * 10) / 10);
  }
  if (Array.isArray(raw.bounds) && raw.bounds.length === 6 && raw.bounds.every(Number.isFinite) && [0, 1, 2].every((a) => raw.bounds[a] <= raw.bounds[a + 3])) {
    out.bounds = raw.bounds.map((v) => Math.round(Math.max(-CENTRE_PX, Math.min(CENTRE_PX, v)) * 10) / 10);
  }
  if (['person', 'head', 'leftWrist', 'rightWrist'].includes(raw.follow) && raw.at === 'point') {
    out.follow = raw.follow;
    if (raw.follow !== 'person') out.subject = Number.isSafeInteger(raw.subject) && raw.subject > 0 ? raw.subject : 1;
    const off = Array.isArray(raw.off) && raw.off.length === 3 && raw.off.every(Number.isFinite) ? raw.off : [0, 0, 0];
    out.off = off.map((v) => Math.round(Math.max(-FOLLOW_OFF_CM, Math.min(FOLLOW_OFF_CM, v)) * 10) / 10);
  }
  return out;
}
