// Object Takes (PLANS/GREENLIGHT_3D_PLAN.md, "Тейки объектов"): named variants that override fields of timeline items — a 3D
// Scene object's model, which page a material's screen shows, a whole Scene object, a model layer's channel visibility. One
// Scene with small overrides per variant, never a copy of the Scene per variant. Houdini's Takes work this way; the
// editor's sequence Takes (takeUtils.js) swap whole sequences instead, and Cuts, render overrides and the batch matrix take
// both kinds.
//
// Project data (`data.objectTakes`):
//   [{ id, name, activeVariantId,
//      fields:   [{ id, item? | channel? | clip?, path, label? }], // item: a top-level timeline item id (none = the Rig item)
//      variants: [{ id, name, values: { [fieldId]: v } }] }] // v null = the field (or the array element) is not there
//
// The live items hold the ACTIVE variant: an edit of a field while a variant is active is that variant's. A switch first
// writes the live values into the outgoing variant (as cameraTakes.js syncs the live camera), then the new variant's values
// into the items. Variants stay complete: a new field takes its live value in every variant, a new variant copies the live
// values. A field belongs to one take only (no two fields overlap: neither path is the other's start), so the order of
// switches never matters.
//
// Paths are dotted. On an array a segment picks the element whose `id` is that segment (else a whole-number index); writing an
// element puts it in place (appended when missing, its `id` set to the segment) and null takes it out; null on an object's key
// removes the key. Mirrored by backend/object_takes.py — keep both in step.

const RIG_MEDIA_TYPE = 'rig';

export const OBJECT_TAKES_MAX = 24;
export const OBJECT_TAKE_VARIANTS_MAX = 24;
export const OBJECT_TAKE_FIELDS_MAX = 64;
const PATH_MAX = 300;
const NAME_MAX = 80;

function uid(prefix) {
  const raw = (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function')
    ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${raw}`;
}

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const cloneValue = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const sameValue = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const cleanName = (name, fallback) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, NAME_MAX) : fallback);

// ── Paths ──

export function splitPath(path) {
  if (typeof path !== 'string') return [];
  const segs = path.split('.').map((s) => s.trim());
  return segs.length && segs.every(Boolean) ? segs : [];
}

function indexIn(arr, seg) {
  const byId = arr.findIndex((el) => isPlainObject(el) && el.id != null && String(el.id) === seg);
  if (byId >= 0) return byId;
  if (/^\d+$/.test(seg)) {
    const n = Number(seg);
    if (n < arr.length) return n;
  }
  return -1;
}

/** The value at `segs` under `root`, or undefined when the path is not there. */
export function readPath(root, segs) {
  let node = root;
  for (const seg of segs) {
    if (Array.isArray(node)) {
      const i = indexIn(node, seg);
      if (i < 0) return undefined;
      node = node[i];
    } else if (isPlainObject(node)) {
      if (!Object.prototype.hasOwnProperty.call(node, seg)) return undefined;
      node = node[seg];
    } else return undefined;
  }
  return node;
}

/**
 * `root` with `value` written at `segs`, sharing every untouched branch (the editor's state is never mutated):
 * [nextRoot, ok]. ok is false when the path cannot be written (a missing array element on the way, or a plain value where
 * the path goes deeper); then nextRoot is `root`.
 */
export function writePath(root, segs, value) {
  if (!segs.length) return [root, false];
  const remove = value === null || value === undefined;
  const step = (node, i) => {
    const seg = segs[i];
    const last = i === segs.length - 1;
    if (Array.isArray(node)) {
      const at = indexIn(node, seg);
      if (last) {
        if (remove) return at < 0 ? node : node.filter((_, j) => j !== at);
        let v = cloneValue(value);
        if (isPlainObject(v) && !/^\d+$/.test(seg)) v = { ...v, id: seg };
        if (at < 0) return [...node, v];
        if (sameValue(node[at], v)) return node;
        const out = node.slice();
        out[at] = v;
        return out;
      }
      if (at < 0) return remove ? node : null;
      const child = step(node[at], i + 1);
      if (child === null) return null;
      if (child === node[at]) return node;
      const out = node.slice();
      out[at] = child;
      return out;
    }
    if (node !== undefined && !isPlainObject(node)) return null;
    const obj = node || {};
    const has = Object.prototype.hasOwnProperty.call(obj, seg);
    if (last) {
      if (remove) {
        if (!has) return node;
        const { [seg]: _gone, ...rest } = obj;
        return rest;
      }
      if (has && sameValue(obj[seg], value)) return node;
      return { ...obj, [seg]: cloneValue(value) };
    }
    if (!has && remove) return node;
    const child = step(has ? obj[seg] : undefined, i + 1);
    if (child === null) return null;
    if (has && child === obj[seg]) return node;
    return { ...obj, [seg]: child };
  };
  const next = step(root, 0);
  return next === null ? [root, false] : [next, true];
}

/** True when one path is the other's start (or both are the same): two such fields would fight over the same value. */
function pathsOverlap(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

// ── Targets ──

/** The project's Rig (3D Scene) item: what a field without `item` or `channel` points at. */
export function rigItemId(channels, clips) {
  const rigClipIds = new Set((clips || []).filter((c) => c?.mediaType === RIG_MEDIA_TYPE).map((c) => c.id));
  for (const ch of channels || []) {
    for (const it of ch?.items || []) if (it && rigClipIds.has(it.clipId)) return it.id;
  }
  return null;
}

// A field's target: a top-level item (`item`), a channel (`channel`) or a clip (`clip`: a model layer's own file is its clip's
// `url`). The live state every helper reads and writes is the pair { channels, clips }.
function targetOf(channels, field, clips = null) {
  if (!field) return null;
  if (field.clip) {
    const ki = (clips || []).findIndex((c) => c?.id === field.clip);
    return ki < 0 ? null : { ki };
  }
  if (field.channel) {
    const ci = (channels || []).findIndex((ch) => ch?.id === field.channel);
    return ci < 0 ? null : { ci, ii: -1 };
  }
  for (let ci = 0; ci < (channels || []).length; ci += 1) {
    const ii = (channels[ci]?.items || []).findIndex((it) => it?.id === field.item);
    if (ii >= 0) return { ci, ii };
  }
  return null;
}

export function fieldTargetExists(channels, field, clips = null) {
  return !!targetOf(channels, field, clips);
}

/** The live value of a field (undefined: its target or its path is not there). */
export function readField(channels, field, clips = null) {
  const t = targetOf(channels, field, clips);
  if (!t) return undefined;
  const host = t.ki != null ? clips[t.ki] : t.ii < 0 ? channels[t.ci] : channels[t.ci].items[t.ii];
  return readPath(host, splitPath(field.path));
}

/** The live pair with a field's value written into its item, channel or clip: [{ channels, clips }, ok]. */
function writeLive(live, field, value) {
  const t = targetOf(live.channels, field, live.clips);
  if (!t) return [live, false];
  if (t.ki != null) {
    const host = live.clips[t.ki];
    const [nextHost, ok] = writePath(host, splitPath(field.path), value);
    if (!ok || nextHost === host) return [live, ok];
    return [{ ...live, clips: live.clips.map((c, j) => (j === t.ki ? nextHost : c)) }, true];
  }
  const ch = live.channels[t.ci];
  const host = t.ii < 0 ? ch : ch.items[t.ii];
  const [nextHost, ok] = writePath(host, splitPath(field.path), value);
  if (!ok || nextHost === host) return [live, ok];
  const nextCh = t.ii < 0 ? nextHost : { ...ch, items: ch.items.map((it, j) => (j === t.ii ? nextHost : it)) };
  return [{ ...live, channels: live.channels.map((c, j) => (j === t.ci ? nextCh : c)) }, true];
}

/** `channels` with a field's value written into its item or channel: [nextChannels, ok] (a clip field needs writeLive). */
export function writeField(channels, field, value) {
  const [next, ok] = writeLive({ channels, clips: null }, field, value);
  return [next.channels, ok];
}

// ── Lookup ──

export function resolveObjectTake(objectTakes, ref) {
  const list = Array.isArray(objectTakes) ? objectTakes : [];
  if (ref == null || ref === '') return null;
  const s = String(ref).trim();
  return list.find((t) => t.id === s) || list.find((t) => t.name.trim().toLowerCase() === s.toLowerCase()) || null;
}

export function resolveObjectVariant(take, ref) {
  const vs = take?.variants || [];
  if (ref == null || ref === '') return null;
  if (Number.isInteger(ref)) return vs[ref] || null;
  const s = String(ref).trim();
  return vs.find((v) => v.id === s)
    || vs.find((v) => v.name.trim().toLowerCase() === s.toLowerCase())
    || (/^\d+$/.test(s) ? vs[Number(s)] || null : null);
}

export function activeObjectVariant(take) {
  const vs = take?.variants || [];
  return vs.find((v) => v.id === take.activeVariantId) || vs[0] || null;
}

function resolveField(take, ref) {
  if (ref == null || ref === '') return null;
  const s = String(ref).trim();
  const byId = take.fields.find((f) => f.id === s);
  if (byId) return byId;
  const byPath = take.fields.filter((f) => f.path === s);
  return byPath.length === 1 ? byPath[0] : null;
}

const targetKey = (f) => (f.clip ? `clip:${f.clip}` : f.channel ? `channel:${f.channel}` : `item:${f.item}`);

/**
 * The take whose field covers this item / channel / clip path (its own path, a part of it, or a whole it is part of), else
 * null.
 */
export function objectTakeOwning(objectTakes, { item = null, channel = null, clip = null, path }) {
  const segs = splitPath(path);
  const key = targetKey({ item, channel, clip });
  for (const take of objectTakes || []) {
    for (const f of take.fields) {
      if (targetKey(f) !== key) continue;
      if (pathsOverlap(splitPath(f.path), segs)) return { take, field: f };
    }
  }
  return null;
}

// ── Sanitize (load, autosave, agent writes) ──

export function sanitizeObjectTakes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const takeIds = new Set();
  for (const t of raw) {
    if (!isPlainObject(t) || out.length >= OBJECT_TAKES_MAX) continue;
    const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim().slice(0, 80) : uid('ot');
    if (takeIds.has(id)) continue;
    const fields = [];
    const fieldIds = new Set();
    for (const f of Array.isArray(t.fields) ? t.fields : []) {
      if (!isPlainObject(f) || fields.length >= OBJECT_TAKE_FIELDS_MAX) continue;
      const path = typeof f.path === 'string' ? f.path.trim().slice(0, PATH_MAX) : '';
      if (!splitPath(path).length) continue;
      const item = typeof f.item === 'string' && f.item ? f.item : null;
      const channel = typeof f.channel === 'string' && f.channel ? f.channel : null;
      const clip = typeof f.clip === 'string' && f.clip ? f.clip : null;
      if (!item && !channel && !clip) continue;
      const fid = typeof f.id === 'string' && f.id.trim() ? f.id.trim().slice(0, 80) : uid('f');
      if (fieldIds.has(fid)) continue;
      fieldIds.add(fid);
      const label = typeof f.label === 'string' && f.label.trim() ? f.label.trim().slice(0, NAME_MAX) : null;
      fields.push({ id: fid, ...(clip ? { clip } : channel ? { channel } : { item }), path, ...(label ? { label } : {}) });
    }
    const variants = [];
    const variantIds = new Set();
    for (const v of Array.isArray(t.variants) ? t.variants : []) {
      if (!isPlainObject(v) || variants.length >= OBJECT_TAKE_VARIANTS_MAX) continue;
      const vid = typeof v.id === 'string' && v.id.trim() ? v.id.trim().slice(0, 80) : uid('v');
      if (variantIds.has(vid)) continue;
      variantIds.add(vid);
      const values = {};
      if (isPlainObject(v.values)) for (const fid of fieldIds) if (Object.prototype.hasOwnProperty.call(v.values, fid)) values[fid] = v.values[fid] ?? null;
      variants.push({ id: vid, name: cleanName(v.name, `Variant ${variants.length + 1}`), values });
    }
    if (!variants.length) continue;
    takeIds.add(id);
    const activeVariantId = variants.some((v) => v.id === t.activeVariantId) ? t.activeVariantId : variants[0].id;
    out.push({ id, name: cleanName(t.name, `Take ${out.length + 1}`), activeVariantId, fields, variants });
  }
  return out;
}

// ── Capture and switch ──

/** The take with its active variant's values read from the live items (a field whose target is gone keeps what it had). */
export function captureObjectTake(take, channels, clips = null) {
  const act = activeObjectVariant(take);
  if (!act) return take;
  let values = act.values;
  for (const f of take.fields) {
    if (!fieldTargetExists(channels, f, clips)) continue;
    const live = readField(channels, f, clips);
    const v = live === undefined ? null : live;
    if (!Object.prototype.hasOwnProperty.call(values, f.id) || !sameValue(values[f.id], v)) {
      if (values === act.values) values = { ...values };
      values[f.id] = v;
    }
  }
  if (values === act.values) return take;
  return { ...take, variants: take.variants.map((v) => (v === act ? { ...v, values } : v)) };
}

/** Every take with its active variant read from the live items (what is saved: the stored data always tells the truth). */
export function syncActiveObjectVariants(objectTakes, channels, clips = null) {
  if (!Array.isArray(objectTakes) || !objectTakes.length) return objectTakes || [];
  let changed = false;
  const out = objectTakes.map((t) => {
    const next = captureObjectTake(t, channels, clips);
    if (next !== t) changed = true;
    return next;
  });
  return changed ? out : objectTakes;
}

function writeVariant(live, take, variant, only = null) {
  let next = live;
  const skipped = [];
  for (const f of take.fields) {
    if (only && !only.has(f.id)) continue;
    if (!Object.prototype.hasOwnProperty.call(variant.values, f.id)) continue;
    const [after, ok] = writeLive(next, f, variant.values[f.id]);
    if (!ok) skipped.push(f.id);
    next = after;
  }
  return { live: next, skipped };
}

function replaceTake(objectTakes, take) {
  return objectTakes.map((t) => (t.id === take.id ? take : t));
}

/**
 * Switch a take to one of its variants: the live values go into the outgoing variant, the new variant's values into the
 * items (and clips). Returns { channels, clips, objectTakes, take, variant, skipped } or { error }.
 */
export function switchObjectTake({ channels, clips = null, objectTakes, takeRef, variantRef }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  const variant = resolveObjectVariant(take0, variantRef);
  if (!variant) return { error: `Variant not found on '${take0.name}': ${variantRef}` };
  const take1 = captureObjectTake(take0, channels, clips);
  const target = take1.variants.find((v) => v.id === variant.id);
  const { live, skipped } = writeVariant({ channels, clips }, take1, target);
  const take = take1.activeVariantId === target.id ? take1 : { ...take1, activeVariantId: target.id };
  return { channels: live.channels, clips: live.clips, objectTakes: replaceTake(objectTakes, take), take, variant: target, skipped };
}

// ── Build and edit ──

const newFieldId = (spec) => (typeof spec.id === 'string' && spec.id ? spec.id : uid('f'));
const labelOf = (spec) => (typeof spec.label === 'string' && spec.label.trim() ? { label: spec.label.trim().slice(0, NAME_MAX) } : {});

function normalizeFieldSpec(spec, channels, clips) {
  if (!isPlainObject(spec)) return { error: 'A field is { item? | channel? | clip?, path }.' };
  const path = typeof spec.path === 'string' ? spec.path.trim() : '';
  if (!splitPath(path).length || path.length > PATH_MAX) return { error: `Bad field path: ${JSON.stringify(spec.path)}` };
  if (spec.clip) {
    const field = { id: newFieldId(spec), clip: String(spec.clip), path, ...labelOf(spec) };
    if (!fieldTargetExists(channels, field, clips)) return { error: `Clip not found: ${spec.clip}` };
    return { field };
  }
  if (spec.channel) {
    const field = { id: newFieldId(spec), channel: String(spec.channel), path, ...labelOf(spec) };
    if (!fieldTargetExists(channels, field, clips)) return { error: `Channel not found: ${spec.channel}` };
    return { field };
  }
  const item = spec.item ? String(spec.item) : rigItemId(channels, clips);
  if (!item) return { error: `No item for '${path}': name one with "item" (the project has no 3D Scene item).` };
  const field = { id: newFieldId(spec), item, path, ...labelOf(spec) };
  if (!fieldTargetExists(channels, field, clips)) return { error: `Timeline item not found: ${item}` };
  return { field };
}

function overlapError(objectTakes, field, skipTakeId = null, sameTakeFields = []) {
  const segs = splitPath(field.path);
  const key = targetKey(field);
  for (const f of sameTakeFields) {
    if (targetKey(f) === key && pathsOverlap(splitPath(f.path), segs)) return `'${field.path}' overlaps '${f.path}' in the same take.`;
  }
  for (const t of objectTakes || []) {
    if (t.id === skipTakeId) continue;
    for (const f of t.fields) {
      if (targetKey(f) === key && pathsOverlap(splitPath(f.path), segs)) return `'${field.path}' is already in take '${t.name}' ('${f.path}').`;
    }
  }
  return null;
}

/** Map a `set` ({ fieldId | path: value }) onto field ids; unknown keys → error. */
function valuesFromSet(take, set) {
  const values = {};
  for (const [k, v] of Object.entries(set || {})) {
    const f = resolveField(take, k);
    if (!f) return { error: `No field '${k}' in take '${take.name}' (use a field id, or a path only one field has).` };
    values[f.id] = v ?? null;
  }
  return { values };
}

const liveValue = (live, f) => { const v = readField(live.channels, f, live.clips); return v === undefined ? null : v; };

/**
 * A new take. `fields`: [{ item? | channel? | clip?, path, label? }] (optional: the paths of the variants' `set` on the Rig item
 * are added for you). `variants`: [{ name?, set?: { path | fieldId: value } }] (none: one variant with the live values). The
 * first variant (or `activeRef`) is written into the items. Returns { channels, clips, objectTakes, take } or { error }.
 */
export function createObjectTake({ channels, clips, objectTakes = [], name, fields = [], variants = [], activeRef = null }) {
  if ((objectTakes || []).length >= OBJECT_TAKES_MAX) return { error: `A project holds at most ${OBJECT_TAKES_MAX} object takes.` };
  const specs = [...(Array.isArray(fields) ? fields : [])];
  const known = new Set(specs.map((s) => (isPlainObject(s) ? s.path : null)));
  for (const v of Array.isArray(variants) ? variants : []) {
    for (const k of Object.keys(v?.set || {})) if (!known.has(k) && !specs.some((s) => s?.id === k)) { known.add(k); specs.push({ path: k }); }
  }
  if (!specs.length) return { error: 'An object take needs at least one field.' };
  if (specs.length > OBJECT_TAKE_FIELDS_MAX) return { error: `An object take holds at most ${OBJECT_TAKE_FIELDS_MAX} fields.` };
  const takeFields = [];
  for (const s of specs) {
    const r = normalizeFieldSpec(s, channels, clips);
    if (r.error) return r;
    const clash = overlapError(objectTakes, r.field, null, takeFields);
    if (clash) return { error: clash };
    takeFields.push(r.field);
  }
  const live0 = { channels, clips };
  const live = Object.fromEntries(takeFields.map((f) => [f.id, liveValue(live0, f)]));
  const shell = { id: uid('ot'), name: cleanName(name, `Take ${(objectTakes || []).length + 1}`), activeVariantId: null, fields: takeFields, variants: [] };
  const list = Array.isArray(variants) && variants.length ? variants : [{ name: 'Variant 1' }];
  if (list.length > OBJECT_TAKE_VARIANTS_MAX) return { error: `An object take holds at most ${OBJECT_TAKE_VARIANTS_MAX} variants.` };
  for (const v of list) {
    const r = valuesFromSet(shell, v?.set);
    if (r.error) return r;
    shell.variants.push({ id: uid('v'), name: uniqueObjectVariantName(shell, v?.name || `Variant ${shell.variants.length + 1}`), values: { ...cloneValue(live), ...r.values } });
  }
  const first = resolveObjectVariant(shell, activeRef ?? 0) || shell.variants[0];
  const take = { ...shell, activeVariantId: first.id };
  const { live: written, skipped } = writeVariant(live0, take, first);
  return { channels: written.channels, clips: written.clips, objectTakes: [...(objectTakes || []), take], take, skipped };
}

export function uniqueObjectVariantName(take, base) {
  const taken = new Set((take?.variants || []).map((v) => v.name.trim().toLowerCase()));
  const clean = cleanName(base, 'Variant');
  if (!taken.has(clean.toLowerCase())) return clean;
  const stem = clean.replace(/\s+v\d+$/i, '');
  let n = 2;
  while (taken.has(`${stem} v${n}`.toLowerCase())) n += 1;
  return `${stem} v${n}`;
}

/**
 * Add fields to a take (`field`: one spec, or `fields`: several, for a setting made of a few values such as a model layer's
 * model); every variant gets each one's live value (or `values`: { variantRef: value } for a single field).
 */
export function addObjectTakeField({ channels, clips = null, objectTakes, takeRef, field: spec = null, fields: specs = null, values = null }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  const list = specs || (spec ? [spec] : []);
  if (!list.length) return { error: 'No field given.' };
  if (take0.fields.length + list.length > OBJECT_TAKE_FIELDS_MAX) return { error: `An object take holds at most ${OBJECT_TAKE_FIELDS_MAX} fields.` };
  const added = [];
  for (const s of list) {
    const r = normalizeFieldSpec(s, channels, clips);
    if (r.error) return r;
    const clash = overlapError(objectTakes, r.field, take0.id, [...take0.fields, ...added]);
    if (clash) return { error: clash };
    added.push(r.field);
  }
  const given = {};
  if (list.length === 1) {
    for (const [ref, v] of Object.entries(values || {})) {
      const variant = resolveObjectVariant(take0, ref);
      if (!variant) return { error: `Variant not found on '${take0.name}': ${ref}` };
      given[variant.id] = v ?? null;
    }
  }
  const live0 = { channels, clips };
  const take1 = {
    ...take0,
    fields: [...take0.fields, ...added],
    variants: take0.variants.map((v) => {
      const extra = {};
      for (const f of added) extra[f.id] = list.length === 1 && Object.prototype.hasOwnProperty.call(given, v.id) ? given[v.id] : cloneValue(liveValue(live0, f));
      return { ...v, values: { ...v.values, ...extra } };
    }),
  };
  const act = activeObjectVariant(take1);
  const { live } = writeVariant(live0, take1, act, new Set(added.map((f) => f.id)));
  return { channels: live.channels, clips: live.clips, objectTakes: replaceTake(objectTakes, take1), take: take1, field: added[0], fields: added };
}

/** Take a field out of a take: the live value stays as it is (the active variant's). */
export function removeObjectTakeField({ objectTakes, takeRef, fieldRef }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  const f = resolveField(take0, fieldRef);
  if (!f) return { error: `No field '${fieldRef}' in take '${take0.name}'.` };
  const take = {
    ...take0,
    fields: take0.fields.filter((x) => x !== f),
    variants: take0.variants.map((v) => {
      const { [f.id]: _gone, ...rest } = v.values;
      return { ...v, values: rest };
    }),
  };
  return { objectTakes: replaceTake(objectTakes, take), take, field: f };
}

/**
 * A new variant: a copy of `fromRef` (default: the live values), with `set` on top. With `activate` (default true) the
 * items switch to it.
 */
export function addObjectTakeVariant({ channels, clips = null, objectTakes, takeRef, name, fromRef = null, set = null, activate = true }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  if (take0.variants.length >= OBJECT_TAKE_VARIANTS_MAX) return { error: `An object take holds at most ${OBJECT_TAKE_VARIANTS_MAX} variants.` };
  const take1 = captureObjectTake(take0, channels, clips);
  const from = fromRef != null ? resolveObjectVariant(take1, fromRef) : activeObjectVariant(take1);
  if (!from) return { error: `Variant not found on '${take1.name}': ${fromRef}` };
  const r = valuesFromSet(take1, set);
  if (r.error) return r;
  const variant = { id: uid('v'), name: uniqueObjectVariantName(take1, name || from.name), values: { ...cloneValue(from.values), ...r.values } };
  const take2 = { ...take1, variants: [...take1.variants, variant] };
  const list = replaceTake(objectTakes, take2);
  if (!activate) return { channels, clips, objectTakes: list, take: take2, variant };
  return switchObjectTake({ channels, clips, objectTakes: list, takeRef: take2.id, variantRef: variant.id });
}

/** Set values of one variant (`set`: { fieldId | path: value }); the active variant's go into the items at once. */
export function setObjectTakeValues({ channels, clips = null, objectTakes, takeRef, variantRef, set }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  const variant = resolveObjectVariant(take0, variantRef);
  if (!variant) return { error: `Variant not found on '${take0.name}': ${variantRef}` };
  const r = valuesFromSet(take0, set);
  if (r.error) return r;
  const take1 = { ...take0, variants: take0.variants.map((v) => (v.id === variant.id ? { ...v, values: { ...v.values, ...r.values } } : v)) };
  if (take1.activeVariantId !== variant.id) return { channels, clips, objectTakes: replaceTake(objectTakes, take1), take: take1 };
  const target = take1.variants.find((v) => v.id === variant.id);
  const { live, skipped } = writeVariant({ channels, clips }, take1, target, new Set(Object.keys(r.values)));
  return { channels: live.channels, clips: live.clips, objectTakes: replaceTake(objectTakes, take1), take: take1, skipped };
}

export function renameObjectTakeVariant({ objectTakes, takeRef, variantRef, name }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  const variant = resolveObjectVariant(take0, variantRef);
  if (!variant) return { error: `Variant not found on '${take0.name}': ${variantRef}` };
  const clean = cleanName(name, '');
  if (!clean) return { error: 'Variant name cannot be empty.' };
  const take = { ...take0, variants: take0.variants.map((v) => (v.id === variant.id ? { ...v, name: clean } : v)) };
  return { objectTakes: replaceTake(objectTakes, take), take };
}

export function renameObjectTake({ objectTakes, takeRef, name }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  const clean = cleanName(name, '');
  if (!clean) return { error: 'Take name cannot be empty.' };
  const take = { ...take0, name: clean };
  return { objectTakes: replaceTake(objectTakes, take), take };
}

/** Remove a variant (one must stay); removing the active one switches to the first that is left. */
export function removeObjectTakeVariant({ channels, clips = null, objectTakes, takeRef, variantRef }) {
  const take0 = resolveObjectTake(objectTakes, takeRef);
  if (!take0) return { error: `Take not found: ${takeRef}` };
  if (take0.variants.length <= 1) return { error: 'The last variant cannot be removed: delete the take instead.' };
  const variant = resolveObjectVariant(take0, variantRef);
  if (!variant) return { error: `Variant not found on '${take0.name}': ${variantRef}` };
  let live = { channels, clips };
  let take = take0;
  if (take0.activeVariantId === variant.id) {
    const keep = take0.variants.find((v) => v.id !== variant.id);
    live = writeVariant(live, take0, keep).live;
    take = { ...take0, activeVariantId: keep.id };
  }
  take = { ...take, variants: take.variants.filter((v) => v.id !== variant.id) };
  return { channels: live.channels, clips: live.clips, objectTakes: replaceTake(objectTakes, take), take, removed: variant };
}

/** Delete a take: the items keep the active variant's values. */
export function deleteObjectTake({ objectTakes, takeRef }) {
  const take = resolveObjectTake(objectTakes, takeRef);
  if (!take) return { error: `Take not found: ${takeRef}` };
  return { objectTakes: objectTakes.filter((t) => t.id !== take.id), take };
}

/** Cut entries for object takes that are still there ([takeId, variantId] pairs). */
export function liveObjectCutSelections(cut, objectTakes) {
  const byId = new Map((objectTakes || []).map((t) => [t.id, t]));
  return Object.entries(cut?.selections || {}).filter(([tid, vid]) => byId.get(tid)?.variants.some((v) => v.id === vid));
}

/** Switch every object take a Cut names (stale entries skipped). Returns { channels, clips, objectTakes, switchedCount }. */
export function applyObjectTakeCut({ channels, clips = null, objectTakes, cut }) {
  let ch = channels;
  let cl = clips;
  let list = objectTakes || [];
  let switchedCount = 0;
  for (const [tid, vid] of liveObjectCutSelections(cut, list)) {
    const take = list.find((t) => t.id === tid);
    if (take.activeVariantId === vid) continue;
    const sw = switchObjectTake({ channels: ch, clips: cl, objectTakes: list, takeRef: tid, variantRef: vid });
    if (sw.error) continue;
    ch = sw.channels;
    cl = sw.clips;
    list = sw.objectTakes;
    switchedCount += 1;
  }
  return { channels: ch, clips: cl, objectTakes: list, switchedCount };
}
