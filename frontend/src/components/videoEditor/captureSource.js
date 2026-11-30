// An AR recording's footage on a board: AR_<id>.mp4 at its top level (or wherever the media library moved it), or as imported
// before 16.7.83, GLCapture/<id>.mp4. Its data is always in the board's GLCapture/.takes/<id>.
// This file is what the editor loads before a project has an AR video: these checks only. The rest of the capture code (the VFX
// and Relight tabs, the drop layer, the take maths, the engine's relight) loads when a project has one (captureLazy.js).
export const TAKE_URL = /\/(GLCapture\/|AR_)([0-9]{8}-[0-9]{6})\.mp4(?:[?#].*)?$/i;
export const isArFootage = (url) => TAKE_URL.test(String(url || ''));
const BOARD_URL = /^(.*?\/media\/admin\/[^/?#]+)\//;

/** A board clip that is a take's footage: { id, dataUrl (the take's folder: take.json, scene.json, import.json) } or null. */
export function takeOfClip(clip) {
  if (!clip || clip.mediaType !== 'video') return null;
  const url = String(clip.url || '');
  const m = TAKE_URL.exec(url);
  if (!m) return null;
  const folder = m[1].length > 3 ? url.slice(0, m.index + '/GLCapture'.length)
    : `${(BOARD_URL.exec(url)?.[1] ?? url.slice(0, m.index))}/GLCapture`;
  return { id: m[2], dataUrl: `${folder}/.takes/${m[2]}` };
}

/** Whether a project's clips hold an AR video (the capture code is loaded only then). */
export const hasArFootage = (clips) => (clips || []).some((c) => c?.mediaType === 'video' && isArFootage(c.url));
// The footage's path in its board's folder (what /api/media/video-derivatives is given), or null.
export function arFootageFile(url) {
  const clean = String(url || '').split(/[?#]/)[0];
  if (!TAKE_URL.test(clean)) return null;
  const m = /\/media\/admin\/[^/]+\/(.+)$/.exec(clean);
  return m ? decodeURIComponent(m[1]) : null;
}

// Board uploads replace punctuation in the original filename with underscores.
export const isCaptureRecording = (name) => /(?:\.glcap(?:\.zip)?|_glcap(?:[-_]\d+)?\.zip)$/i.test(String(name || ''));

export async function captureFileSource(files, upload) {
  const first = files[0];
  const relative = first?.webkitRelativePath || '';
  const folder = relative.split('/')[0];
  const path = window.electronAPI?.terminal?.getFilePath?.(first);
  if (relative) {
    if (!/\.glcap$/i.test(folder)) throw new Error('Choose the .glcap folder that contains the recording.');
    if (path) return { path: path.slice(0, -(relative.length - folder.length)) };
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const file of files) zip.file(file.webkitRelativePath, file);
    const blob = await zip.generateAsync({ type: 'blob' });
    const uploaded = await upload(new File([blob], folder + '.zip', { type: 'application/zip' }));
    return { url: uploaded.url };
  }
  if (!isCaptureRecording(first?.name)) throw new Error('Choose a GreenLight Capture .glcap.zip archive.');
  if (path) return { path };
  if (/\.glcap$/i.test(first.name) && !first.size) {
    throw new Error('Use Add Layer → AR recording → Choose folder to import this .glcap folder.');
  }
  const uploaded = await upload(first);
  return { url: uploaded.url };
}
