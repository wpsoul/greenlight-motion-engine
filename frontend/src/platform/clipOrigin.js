// Only an editor on this machine can address its loopback clip listener.
export function htmlClipOrigin() {
  if (typeof window === 'undefined' || !['localhost', '127.0.0.1'].includes(window.location.hostname)) return null;
  const value = document.querySelector('meta[name="gl-clip-origin"]')?.content;
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') return null;
    // A distinct port isolates the app. Matching its loopback hostname also keeps bitmap transfers same-site.
    url.hostname = window.location.hostname;
    return url.origin !== window.location.origin ? url.origin : null;
  } catch { return null; }
}
