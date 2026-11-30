/*
 * Built-in scripts (PLANS/ESSENTIAL_TEMPLATES.md §14): the MotionFast templates remade as scripts on sequences (§13)
 * that ship with the app — every template of the Presets tab but the three registered kinds (registry.js). Each one is registered as an Essential kind (kind =
 * its MotionFast template id; builtin/kind.js), so it has the Essential panel, the stale rule, hand edits, photo
 * slots, "LAYERS", "Convert to layers" and the agent stub. Every built-in script is FREE (owner, 2026-11-23), whatever
 * its MotionFast original costs.
 *
 * This file is the eager part: the ids, names and categories (what the gallery's LAYERS button, the PRO gates and the
 * capabilities list need without running anything). A script's own module loads on first use (dynamic import, one
 * chunk each): when it is inserted, converted, opened in a project, rebuilt or listed for agents.
 *
 * A module (`./<motion-template-id>.js`) is `export default { id, name, category, v?, fields, build, fromMotionParams? }`
 * in the §13 script format, and imports nothing: the same text runs as a `kind: "script"` source behind the wall, so
 * it is a true example of what an agent can write.
 *
 * Pure, explicit .js imports: the editor, the render page, the PRO gates and node tests load it.
 */

export const BUILTIN_SCRIPTS = Object.freeze([
  Object.freeze({ id: 'orbit', name: 'Carousel', category: 'Carousels' }),
  Object.freeze({ id: 'image-trail', name: 'Image Trail', category: 'Carousels' }),
  Object.freeze({ id: 'tumble', name: 'Tumble', category: 'Carousels' }),
  Object.freeze({ id: 'toss', name: 'Toss', category: 'Carousels' }),
  Object.freeze({ id: 'grid-3d-reveal', name: '3D Grid', category: 'Carousels' }),
  Object.freeze({ id: 'media-orbit-burst', name: 'Media Orbit', category: 'Carousels' }),
  Object.freeze({ id: 'card-fan-cycle', name: 'Card Fan', category: 'Carousels' }),
  Object.freeze({ id: 'card-stack-drop', name: 'Stacking Cards', category: 'Carousels' }),
  Object.freeze({ id: 'card-stack-unstack', name: 'Unstacking Cards', category: 'Carousels' }),
  Object.freeze({ id: 'scatter-cards-flow', name: 'Scatter Cards', category: 'Carousels' }),
  Object.freeze({ id: 'tiled-gallery', name: 'Tiled Gallery', category: 'Carousels' }),
  Object.freeze({ id: 'card-corridor', name: 'Card Corridor', category: 'Carousels' }),
  Object.freeze({ id: 'glow-edge-pill', name: 'Glow Edge Pill', category: 'UI Animation' }),
  Object.freeze({ id: 'sliced-rolling-text', name: 'Sliced Rolling Text', category: '3D Text' }),
  Object.freeze({ id: 'split-clones', name: 'Split Clones', category: 'Typography' }),
  Object.freeze({ id: 'cascading-ticker', name: 'Cascading Ticker', category: 'Typography' }),
  Object.freeze({ id: 'kinetic-perspective-type', name: 'Kinetic Perspective Type', category: 'Typography' }),
  Object.freeze({ id: 'comment-card', name: 'Comment Card', category: 'UI Animation' }),
  Object.freeze({ id: 'bubble-thread', name: 'Bubble Thread', category: 'Messaging' }),
  Object.freeze({ id: 'notice-stack', name: 'Notice Stack', category: 'Notifications' }),
  Object.freeze({ id: 'social-post', name: 'Social Post', category: 'UI Animation' }),
  Object.freeze({ id: 'release-notes-card', name: 'Release Notes Card', category: 'UI Animation' }),
  Object.freeze({ id: 'connected-steps', name: 'Connected Steps', category: 'UI Animation' }),
  Object.freeze({ id: 'tag-wall', name: 'Tag Wall', category: 'Carousels' }),
  Object.freeze({ id: 'dynamic-list', name: 'Dynamic List', category: 'UI Animation' }),
  Object.freeze({ id: 'code-window', name: 'Code Window', category: 'UI Animation' }),
  Object.freeze({ id: 'comment-thread-camera', name: 'Comment Thread Camera', category: 'UI Animation' }),
  Object.freeze({ id: 'ai-chat', name: 'AI Chat', category: 'UI Animation' }),
  Object.freeze({ id: 'dive', name: 'Dive', category: 'Carousels' }),
  Object.freeze({ id: 'media-tunnel', name: 'Media Tunnel', category: 'Carousels' }),
  Object.freeze({ id: 'spawn-zoom-cards', name: 'Spawn Zoom Cards', category: 'Carousels' }),
  Object.freeze({ id: 'curved-wall', name: 'Curved Wall', category: 'Carousels' }),
  // the former ready presets (owner 2026-11-25: "yes, add panel"): their fields are their words
  Object.freeze({ id: 'typewriter-text-frame', name: 'Typewriter Text Frame', category: 'Typography' }),
  Object.freeze({ id: 'text-cursor-select', name: 'Text Cursor Select', category: 'Typography' }),
  Object.freeze({ id: 'word-reveal-title', name: 'Word Reveal Title', category: 'Titles' }),
  Object.freeze({ id: 'title-push-3d', name: 'Title Push — 3D Pop', category: 'Typography' }),
  Object.freeze({ id: 'scatter-marquee', name: 'Scattered Marquee', category: 'Typography' }),
  Object.freeze({ id: 'wave-marquee', name: 'Wave Marquee', category: 'Typography' }),
  Object.freeze({ id: 'gradient-sweep-text', name: 'Gradient Sweep Text', category: 'Typography' }),
  Object.freeze({ id: 'rotating-words-wheel', name: 'Rotating Words Wheel', category: 'Typography' }),
  Object.freeze({ id: 'list-rotator', name: '3D List Rotator', category: 'Typography' }),
  Object.freeze({ id: 'stacked-list', name: 'Stacked List Builder', category: 'Typography' }),
  Object.freeze({ id: 'advanced-typewriter', name: 'Advanced Typewriter', category: 'Typography' }),
  Object.freeze({ id: 'kinetic-typography', name: 'Kinetic Typography', category: 'Typography' }),
  Object.freeze({ id: 'counter', name: 'Number Counter', category: 'Numbers' }),
  Object.freeze({ id: 'ask-anything-prompt', name: 'Ask Anything Prompt', category: 'UI Animation' }),
  Object.freeze({ id: 'prompt-card-click', name: 'Prompt Card Click', category: 'UI Animation' }),
]);

// motion template id → its module (each one a separate chunk)
const LOADERS = {
  orbit: () => import('./orbit.js'),
  'image-trail': () => import('./image-trail.js'),
  tumble: () => import('./tumble.js'),
  toss: () => import('./toss.js'),
  'grid-3d-reveal': () => import('./grid-3d-reveal.js'),
  'media-orbit-burst': () => import('./media-orbit-burst.js'),
  'card-fan-cycle': () => import('./card-fan-cycle.js'),
  'card-stack-drop': () => import('./card-stack-drop.js'),
  'card-stack-unstack': () => import('./card-stack-unstack.js'),
  'scatter-cards-flow': () => import('./scatter-cards-flow.js'),
  'tiled-gallery': () => import('./tiled-gallery.js'),
  'card-corridor': () => import('./card-corridor.js'),
  'glow-edge-pill': () => import('./glow-edge-pill.js'),
  'sliced-rolling-text': () => import('./sliced-rolling-text.js'),
  'split-clones': () => import('./split-clones.js'),
  'cascading-ticker': () => import('./cascading-ticker.js'),
  'kinetic-perspective-type': () => import('./kinetic-perspective-type.js'),
  'comment-card': () => import('./comment-card.js'),
  'bubble-thread': () => import('./bubble-thread.js'),
  'notice-stack': () => import('./notice-stack.js'),
  'social-post': () => import('./social-post.js'),
  'release-notes-card': () => import('./release-notes-card.js'),
  'connected-steps': () => import('./connected-steps.js'),
  'tag-wall': () => import('./tag-wall.js'),
  'dynamic-list': () => import('./dynamic-list.js'),
  'code-window': () => import('./code-window.js'),
  'comment-thread-camera': () => import('./comment-thread-camera.js'),
  'ai-chat': () => import('./ai-chat.js'),
  dive: () => import('./dive.js'),
  'media-tunnel': () => import('./media-tunnel.js'),
  'spawn-zoom-cards': () => import('./spawn-zoom-cards.js'),
  'curved-wall': () => import('./curved-wall.js'),
  'typewriter-text-frame': () => import('./typewriter-text-frame.js'),
  'text-cursor-select': () => import('./text-cursor-select.js'),
  'word-reveal-title': () => import('./word-reveal-title.js'),
  'title-push-3d': () => import('./title-push-3d.js'),
  'scatter-marquee': () => import('./scatter-marquee.js'),
  'wave-marquee': () => import('./wave-marquee.js'),
  'gradient-sweep-text': () => import('./gradient-sweep-text.js'),
  'rotating-words-wheel': () => import('./rotating-words-wheel.js'),
  'list-rotator': () => import('./list-rotator.js'),
  'stacked-list': () => import('./stacked-list.js'),
  'advanced-typewriter': () => import('./advanced-typewriter.js'),
  'kinetic-typography': () => import('./kinetic-typography.js'),
  counter: () => import('./counter.js'),
  'ask-anything-prompt': () => import('./ask-anything-prompt.js'),
  'prompt-card-click': () => import('./prompt-card-click.js'),
};

const BY_ID = new Map(BUILTIN_SCRIPTS.map((e) => [e.id, e]));

export const builtinScriptIds = () => BUILTIN_SCRIPTS.map((e) => e.id);
export const isBuiltinScriptId = (id) => typeof id === 'string' && BY_ID.has(id);
export const builtinScriptEntry = (id) => (isBuiltinScriptId(id) ? BY_ID.get(id) : null);

/** The script module's default export, loaded on first use. */
export async function loadBuiltinScriptModule(id) {
  if (!isBuiltinScriptId(id) || typeof LOADERS[id] !== 'function') throw new Error(`No built-in script "${id}".`);
  const mod = await LOADERS[id]();
  return mod.default || mod;
}
