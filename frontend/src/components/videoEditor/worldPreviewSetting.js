/*
 * The project's 3D preview choice (`data.worldPreview`): the Draft 3D type the player bar is set to (Standard, Flat or Clay) and the
 * quality its Final 3D traces with on pause, kept in the project itself, so the project opens the same way the next time and for
 * everyone who opens it (owner, 2026-11-27). The preview's only: a render and a still read the Scene's own `rig.render`, never this.
 *
 *   { draft?: 'flat' | 'clay', final?: { spp, bounces, transparentBounces, glossy, clamp, denoise, ... } }
 *
 * A part at its default is left out (Draft: Standard, or what this device starts in; Final: the player bar's starting quality), and
 * the whole field is left out of a project that set neither, so a project that never touched the two saves as it did before.
 * Whether the bar stands on Draft or on Final is not kept: a project opens in Draft.
 * Pure data: Node runs it in the unit tests.
 */
import { normalizeRigRender } from './rig3d.js';
import { DENOISE_LOOK_DEFAULT } from '../../world3d/render/denoiseLook.js';

// 'standard' is the default and is never stored
export const WORLD_PREVIEW_DRAFTS = Object.freeze(['flat', 'clay']);

// What the preview's Final takes of a Scene's render settings, cleaned as those are (the player bar's "Preview as the render" and the
// engine page's worldTraceOptions leave out the same five: the frame's and the render's own, not the tracer's).
function traceOf(raw) {
  const { mode: _m, exposure: _e, draftShadows: _d, radianceCache: _r, softReuse: _s, ...trace } = normalizeRigRender(raw || {});
  return trace;
}

/** The quality the player bar's Final 3D starts with (32 samples, 8 bounces, denoised). */
export const worldFinalDefaults = () => traceOf(null);

const DEFAULT_FINAL = JSON.stringify(traceOf(null));
function isDefaultFinal(trace) {
  const { denoiseLook, ...rest } = trace;
  return (denoiseLook == null || denoiseLook === DENOISE_LOOK_DEFAULT) && JSON.stringify(rest) === DEFAULT_FINAL;
}

/** The stored choice, cleaned: unknown keys dropped, numbers in range, defaults left out. Null when nothing is set. */
export function sanitizeWorldPreview(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  if (WORLD_PREVIEW_DRAFTS.includes(raw.draft)) out.draft = raw.draft;
  if (raw.final && typeof raw.final === 'object' && !Array.isArray(raw.final)) {
    const trace = traceOf(raw.final);
    if (!isDefaultFinal(trace)) out.final = trace;
  }
  return Object.keys(out).length ? out : null;
}

/** The Draft 3D type a project asks for ('flat' | 'clay'), or null for the default. */
export const worldPreviewDraft = (setting) => sanitizeWorldPreview(setting)?.draft || null;

/** The options the player bar's Final 3D traces with in a project: its stored quality over the starting one. */
export const worldPreviewFinal = (setting) => ({ ...worldFinalDefaults(), ...(sanitizeWorldPreview(setting)?.final || null) });

/** SETTING with PATCH laid over it ({ draft } and/or { final }), cleaned. */
export const withWorldPreview = (setting, patch) => sanitizeWorldPreview({ ...(sanitizeWorldPreview(setting) || null), ...(patch || null) });

export const sameWorldPreview = (a, b) => JSON.stringify(sanitizeWorldPreview(a)) === JSON.stringify(sanitizeWorldPreview(b));
