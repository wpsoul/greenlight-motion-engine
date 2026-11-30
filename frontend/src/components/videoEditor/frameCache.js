// A url-keyed decode cache whose cap never evicts what the frame being drawn still needs.
//
// vectorMedia.js (SVG pictures), imagePlate.js (raster plate sizes) and videoPlate.js (video plate sizes) each keep
// a small cache of what they decoded. They used to evict the OLDEST INSERTED entry past their cap, and a hit did not
// refresh an entry, so a frame that drew more distinct pictures than the cap evicted, on every draw, a picture the
// same frame needed next: nothing ever settled (49 distinct SVG pictures in one frame never finished a still), and a
// picture caught reloading drew on the frame-sized fallback plate.
//
// Now an entry is touched on every use (least recently used goes first), and an entry used during this engine frame
// or the one before it is never evicted: the cache holds max(cap, what the last two frames used). `beginMediaFrame()`
// is called once per rendered frame (engine/frameRender.js); two generations, so two engines drawing on one page
// never evict each other's pictures. It also trims every cache, so pictures no recent frame drew (a warm-up's, a
// scene the playhead left) go down to the cap within two frames. Under the cap nothing is evicted at all, as before.

let mediaFrame = 0;
const caches = new Set();

/** Once at the top of every rendered frame (preview, still and export alike). */
export function beginMediaFrame() {
  mediaFrame += 1;
  for (const trim of caches) trim();
}

export function createFrameCache(cap) {
  // key -> { value, frame }, in least-recently-used-first order (Map keeps insertion order; a use re-inserts).
  const map = new Map();
  const touch = (key, rec) => {
    if (rec.frame !== mediaFrame) rec.frame = mediaFrame;
    map.delete(key);
    map.set(key, rec);
  };
  const evict = () => {
    while (map.size > cap) {
      const [key, rec] = map.entries().next().value;
      // Oldest first: once the oldest was used this frame or the last, so was everything after it.
      if (rec.frame >= mediaFrame - 1) break;
      map.delete(key);
    }
  };
  caches.add(evict);
  return {
    /** The value for `key` (touched: in use this frame), or undefined. */
    get(key) {
      const rec = map.get(key);
      if (!rec) return undefined;
      touch(key, rec);
      return rec.value;
    },
    /** Insert (in use this frame), then trim what no recent frame used past the cap. */
    set(key, value) {
      map.delete(key);
      map.set(key, { value, frame: mediaFrame });
      evict();
      return value;
    },
    get size() {
      return map.size;
    },
    /** How many entries the current or the previous frame used. */
    inUse() {
      let n = 0;
      for (const rec of map.values()) if (rec.frame >= mediaFrame - 1) n += 1;
      return n;
    },
    values() {
      return [...map.values()].map((rec) => rec.value);
    },
  };
}
