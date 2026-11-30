// HTML clips on a second origin (tests/glea-full/security/CLIP-ORIGIN.md). An html clip's page no longer runs at the
// editor's origin: the server serves it, and a small HOST page, from a second origin (another port of 127.0.0.1). The host
// frames the page (same origin as the host), steps its clock, draws it with drawElementImage — Chrome draws nothing of a
// frame of another origin, so the editor cannot draw it itself — and posts each frame to the editor as an ImageBitmap.
// The editor drives the host by postMessage; the page can reach nothing of the editor's origin (its API, its storage).
//
// This file is dependency-free and holds both sides:
//   createClipClient(post)        the editor's side: call(op, args) → a promise of the host's answer (htmlLive.js)
//   createClipHost(post, adapter) the host's side: runs each op on an adapter, one at a time, in order
//   outsideClock(doc)             the clock of a page that runs no scripts, set from outside (both sides use it)
//   startClipHost({ appOrigin })  the host page's own start-up: the browser adapter (the servers inline this file into the
//                                 host page they serve at /__clip/host)
// The two pure sides run on any `post(message, transfer)` + `receive(message)` pair: the Node test drives them over a
// MessageChannel (tests/glea-full/security/clip-protocol.mjs).

export const CLIP_PROTOCOL = 'gl-clip/1';
export const CLIP_OPS = Object.freeze(['load', 'seek', 'stepTo', 'jump', 'paint', 'dispose']);
// How long the editor waits for an answer: a page that never loads or never steps fails, and the clip plays its bake.
export const CLIP_TIMEOUTS = Object.freeze({ load: 25000, seek: 30000, stepTo: 60000, jump: 30000, paint: 10000, dispose: 2000 });
const STEP_SLICE_MS = 12;        // the host's stepping yields to its own page at least this often (htmlLive.js STEP_SLICE_MS)
const PROGRESS_EVERY_MS = 250;   // stepTo reports progress this often (the editor's export watchdog and phase text)

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

// ── the editor's side ──
// `post(message, transfer)` sends to the host; feed every message from the host to `receive`. `onEvent({ ev, ... })`
// hears what the host says unasked: 'ready' (the host page started), 'progress' ({ stepped } during a stepTo).
export function createClipClient(post, { timeouts = CLIP_TIMEOUTS, onEvent = null } = {}) {
  let nextId = 1;
  let closed = null;
  const pending = new Map();
  function call(op, args = {}) {
    if (closed) return Promise.reject(new Error(closed));
    if (!CLIP_OPS.includes(op)) return Promise.reject(new Error(`unknown clip op ${op}`));
    const id = nextId++;
    const ms = timeouts[op] ?? 30000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`the clip page did not answer "${op}" within ${Math.round(ms / 1000)} s`));
      }, ms);
      pending.set(id, { resolve, reject, timer, op });
      try { post({ p: CLIP_PROTOCOL, id, op, args }); } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  }
  // true when the message was the protocol's (answered, or an event)
  function receive(msg) {
    if (!msg || typeof msg !== 'object' || msg.p !== CLIP_PROTOCOL) return false;
    if (typeof msg.ev === 'string') { try { onEvent?.(msg); } catch { /* the listener's own */ } return true; }
    const wait = pending.get(msg.id);
    if (!wait) return true;   // late (timed out) or not ours
    pending.delete(msg.id);
    clearTimeout(wait.timer);
    if (msg.ok) wait.resolve(msg.value ?? null);
    else wait.reject(new Error(String(msg.error || `${wait.op} failed`)));
    return true;
  }
  function close(reason = 'disposed') {
    if (closed) return;
    closed = reason;
    for (const wait of pending.values()) { clearTimeout(wait.timer); wait.reject(new Error(reason)); }
    pending.clear();
  }
  return {
    call, receive, close,
    get pending() { return pending.size; },
    load: (args) => call('load', args),
    seek: (ms, opts) => call('seek', { ms: Number(ms) || 0, media: !(opts && opts.media === false) }),
    stepTo: (from, to, fps) => call('stepTo', { from, to, fps }),
    jump: (seconds) => call('jump', { seconds: Number(seconds) || 0 }),
    paint: () => call('paint'),
    dispose: () => call('dispose').catch(() => null),
  };
}

// ── the host's side ──
// `adapter`: { load({ url, width, height, fps, free }) → { direct }, seek(ms, { media }), jump(seconds), paint() → an
// ImageBitmap (or null: nothing painted yet), dispose() }. Ops run one after another in arrival order.
export function createClipHost(post, adapter) {
  let chain = Promise.resolve();
  const answer = (id, ok, value, transfer) => {
    try { post(ok ? { p: CLIP_PROTOCOL, id, ok: true, value } : { p: CLIP_PROTOCOL, id, ok: false, error: value }, transfer || []); } catch { /* the editor is gone */ }
  };
  async function stepTo({ from, to, fps }) {
    const f = Number(fps) || 30;
    let frame = Math.max(0, Math.trunc(Number(from) || 0));
    const last = Math.trunc(Number(to) || 0);
    let slice = now();
    let told = now();
    for (; frame <= last; frame += 1) {
      // media elements are seeked on the frame that is drawn only (htmlClipClock's opts.media)
      await adapter.seek((frame * 1000) / f, { media: frame >= last });
      if (now() - slice > STEP_SLICE_MS) { await nextTask(); slice = now(); }
      if (now() - told > PROGRESS_EVERY_MS) { told = now(); post({ p: CLIP_PROTOCOL, ev: 'progress', stepped: frame, target: last }); }
    }
    return { stepped: last };
  }
  async function run(op, a) {
    switch (op) {
      case 'load': return [await adapter.load(a)];
      case 'seek': await adapter.seek(Number(a.ms) || 0, { media: a.media !== false }); return [null];
      case 'stepTo': return [await stepTo(a)];
      case 'jump': await adapter.jump(Number(a.seconds) || 0); return [null];
      case 'paint': {
        const bitmap = await adapter.paint();
        return [bitmap || null, bitmap && typeof bitmap === 'object' ? [bitmap] : []];
      }
      case 'dispose': await adapter.dispose?.(); return [null];
      default: throw new Error(`unknown clip op ${op}`);
    }
  }
  function receive(msg) {
    if (!msg || typeof msg !== 'object' || msg.p !== CLIP_PROTOCOL || typeof msg.id !== 'number' || !CLIP_OPS.includes(msg.op)) return false;
    chain = chain.then(async () => {
      try {
        const [value, transfer] = await run(msg.op, msg.args && typeof msg.args === 'object' ? msg.args : {});
        answer(msg.id, true, value, transfer);
      } catch (err) {
        answer(msg.id, false, err?.message || String(err));
      }
    });
    return true;
  }
  return { receive, ready: () => post({ p: CLIP_PROTOCOL, ev: 'ready' }) };
}

// The page clock of a frame that runs no scripts, driven from outside: the document's CSS / Web Animations, the outermost
// <svg> timelines and the media elements are set to `timeMs`, as the bake's clock sets them inside a page (backend
// html_clips.py CLOCK_SCRIPT). Everything in such a page exists from its load, so every timeline starts at 0.
export function outsideClock(doc) {
  const seekMedia = (el, ms) => {
    try { if (!el.paused) el.pause(); } catch { /* not playing */ }
    try { el.muted = true; } catch { /* no sound track */ }
    let t = Math.max(0, ms / 1000);
    const d = el.duration;
    if (Number.isFinite(d) && d > 0) t = el.loop ? (t % d) : Math.min(t, Math.max(0, d - 0.001));
    if (Math.abs((el.currentTime || 0) - t) < 0.0005) return null;
    if (el.error || (el.readyState === 0 && el.networkState !== 2)) { try { el.currentTime = t; } catch { /* nothing loaded */ } return null; }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      el.addEventListener('seeked', finish, { once: true });
      setTimeout(finish, 1500);
      try { el.currentTime = t; } catch { finish(); }
    });
  };
  return async (timeMs, opts) => {
    const t = Math.max(0, Number(timeMs) || 0);
    if (typeof doc.getAnimations === 'function') {
      for (const anim of doc.getAnimations()) {
        try { anim.pause(); } catch { /* finished */ }
        try { anim.currentTime = t; } catch { /* no timeline */ }
      }
    }
    for (const svg of doc.querySelectorAll('svg')) {
      if (svg.ownerSVGElement) continue;   // SMIL time lives on the outermost <svg>
      try { svg.pauseAnimations(); svg.setCurrentTime(t / 1000); } catch { /* no animation */ }
    }
    const pendingSeeks = [];
    if (!(opts && opts.media === false)) {
      for (const el of doc.querySelectorAll('video, audio')) { const p = seekMedia(el, t); if (p) pendingSeeks.push(p); }
    }
    if (pendingSeeks.length) await Promise.all(pendingSeeks);
    doc.body?.getBoundingClientRect();
  };
}

// ── the host page (browser only) ──
// Served by GLEA (server.mjs) and Dash (main.py) at <clip origin>/__clip/host with this file inlined and APP_ORIGIN the
// editor's origin; CSP frame-ancestors lets only the editor frame it. It listens to the editor alone (its window and its
// origin) and answers it alone. What it does to the page is what htmlLive.js's LivePage did in the editor's own document.
const LOAD_TIMEOUT_MS = 20000;
const FONTS_WAIT_MS = 5000;
export function startClipHost({ appOrigin }) {
  if (typeof window === 'undefined' || window.parent === window) return null;
  const parentWin = window.parent;
  const post = (msg, transfer) => parentWin.postMessage(msg, appOrigin, transfer || []);
  let canvas = null;
  let ctx = null;
  let iframe = null;
  let win = null;
  let seekPage = null;
  const ensure = (width, height, free) => {
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.setAttribute('layoutsubtree', '');
      canvas.setAttribute('content', 'drawable');
      document.body.appendChild(canvas);
      ctx = canvas.getContext('2d');
    }
    canvas.width = width;
    canvas.height = height;
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;`;
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.setAttribute('drawable', '');
      iframe.setAttribute('sandbox', free ? 'allow-same-origin' : 'allow-same-origin allow-scripts');
      canvas.appendChild(iframe);
    }
    iframe.style.cssText = `border:0;width:${width}px;height:${height}px;background:transparent;`;
    return iframe;
  };
  const adapter = {
    async load({ url, width, height, free }) {
      const target = new URL(String(url), window.location.href);
      if (target.origin !== window.location.origin) throw new Error('a clip page loads from the clip origin only');
      const existed = !!iframe;
      const frame = ensure(Math.round(width) || 1920, Math.round(height) || 1080, Boolean(free));
      await nextTask();
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { frame.removeEventListener('load', onLoad); reject(new Error('the page did not finish loading')); }, LOAD_TIMEOUT_MS);
        const onLoad = () => { clearTimeout(timer); resolve(); };
        frame.addEventListener('load', onLoad, { once: true });
        try {
          if (existed && frame.contentWindow?.location?.href === target.href) frame.contentWindow.location.reload();
          else if (existed) frame.contentWindow.location.replace(target.href);
          else frame.src = target.href;
        } catch { frame.src = target.href; }
      });
      win = frame.contentWindow;
      if (free) {
        if (!win?.document) throw new Error('the page cannot be reached');
        seekPage = outsideClock(win.document);
      } else {
        if (typeof win?.__glHtmlClipSeek !== 'function') throw new Error('the page clock did not install');
        seekPage = (ms, opts) => win.__glHtmlClipSeek(ms, opts);
      }
      try { frame.style.colorScheme = win.getComputedStyle(win.document.documentElement).colorScheme || 'normal'; } catch { /* default */ }
      try { await Promise.race([win.document.fonts?.ready, new Promise((r) => setTimeout(r, FONTS_WAIT_MS))]); } catch { /* best effort */ }
      const direct = typeof win.__glSeek === 'function' && !!win.__glHfAdapter;
      if (direct && !(await win.__glHfAdapter.ready())) throw new Error('the HyperFrames runtime did not get ready');
      return { direct };
    },
    seek: (ms, opts) => seekPage(ms, opts),
    jump: (seconds) => win.__glSeek(seconds),
    // two animation frames and a task (htmlLive.js paint): the drawing is the page as last painted
    paint: () => new Promise((resolve, reject) => {
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(async () => {
        try {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawElementImage(iframe, 0, 0);
          resolve(await createImageBitmap(canvas));
        } catch (err) {
          if (err?.name === 'InvalidStateError' && /paint record/i.test(err.message || '')) resolve(null);   // not painted yet
          else reject(err);
        }
      }, 0)));
    }),
    dispose() {
      const c = canvas;
      canvas = null; iframe = null; win = null; seekPage = null;
      setTimeout(() => { try { c?.removeAttribute('layoutsubtree'); c?.removeAttribute('content'); c?.remove(); } catch { /* gone */ } }, 0);
    },
  };
  const host = createClipHost(post, adapter);
  window.addEventListener('message', (event) => {
    if (event.source !== parentWin || event.origin !== appOrigin) return;   // the editor only
    host.receive(event.data);
  });
  host.ready();
  return host;
}
