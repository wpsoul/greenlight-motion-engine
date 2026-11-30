// The screen artwork's canvas: the surface a device screen is drawn on and the drawing of a picture or a video frame into it (fit,
// padding, corner radius, scroll, wrap). Plain canvas and three's core, no React and no react-three-fiber: the video editor's model
// and live layers draw screens with these, and importing them from screenTexture.js (the Mockup Generator's hooks) loaded
// react-three-fiber and three's WebGL build with every editor project.
import { CanvasTexture, ClampToEdgeWrapping, SRGBColorSpace } from 'three';

export function createCanvasSurface(screenAspect, resolutionScale = 1) {
  const canvas = document.createElement('canvas');
  const baseHeight = Math.min(4096, Math.max(1024, Math.round(2048 * resolutionScale)));
  const baseWidth = Math.max(1, Math.round(baseHeight * screenAspect));
  canvas.width = baseWidth;
  canvas.height = baseHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return { canvas, ctx, texture };
}

function roundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/* Animated scroll: Offset X/Y are the resting position, the scroll adds speed × time
   (fraction of the screen per second). + X moves the artwork LEFT (scrolling right),
   + Y moves it UP (scrolling down a page). `wrap` tiles the artwork so the scroll
   never runs off into a blank screen. */
export function isScreenScrolling(screenOptions) {
  return Boolean(screenOptions && (screenOptions.scrollX || screenOptions.scrollY));
}

export function scrolledScreenOffset(screenOptions = {}, time = 0) {
  const { offsetX = 0, offsetY = 0, scrollX = false, scrollY = false, scrollXSpeed = 0, scrollYSpeed = 0 } = screenOptions;
  const t = Number.isFinite(time) ? time : 0;
  return {
    offsetX: offsetX - (scrollX ? scrollXSpeed * t : 0),
    offsetY: offsetY - (scrollY ? scrollYSpeed * t : 0),
  };
}

export function drawMediaToCanvas(ctx, canvas, media, screenOptions = {}, time = 0) {
  const { scale = 1, rotation = 0, padding = 0, fitMode = 'cover', borderRadius = 0, wrap = false } = screenOptions;
  const { offsetX, offsetY } = scrolledScreenOffset(screenOptions, time);
  const mediaWidth = media?.videoWidth || media?.naturalWidth || media?.width || 0;
  const mediaHeight = media?.videoHeight || media?.naturalHeight || media?.height || 0;

  if (!mediaWidth || !mediaHeight) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  const padX = padding * canvas.width;
  const padY = padding * canvas.height;
  const areaW = canvas.width - padX * 2;
  const areaH = canvas.height - padY * 2;

  const coverScale = fitMode === 'contain'
    ? Math.min(areaW / mediaWidth, areaH / mediaHeight)
    : Math.max(areaW / mediaWidth, areaH / mediaHeight);
  const drawScale = coverScale * scale;
  const drawWidth = mediaWidth * drawScale;
  const drawHeight = mediaHeight * drawScale;
  const offsetPxX = offsetX * canvas.width;
  const offsetPxY = offsetY * canvas.height;
  const rotationRad = rotation * (Math.PI / 180);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();

  // Apply clipping for padding and/or border radius
  if (padding > 0 || borderRadius > 0) {
    const clipR = borderRadius * Math.min(areaW, areaH) / 2;
    roundedRectPath(ctx, padX, padY, areaW, areaH, clipR);
    ctx.clip();
  }

  ctx.translate(canvas.width / 2 + offsetPxX, canvas.height / 2 + offsetPxY);
  ctx.rotate(rotationRad);
  if (wrap && drawWidth > 0 && drawHeight > 0) {
    // Tile around the copy that holds the canvas centre. The centre sits at
    // (-offset) in canvas space; rotate it into media space to pick the index
    // range, and cover a full diagonal either way so rotation never shows a gap.
    const cos = Math.cos(rotationRad);
    const sin = Math.sin(rotationRad);
    const cxM = (-offsetPxX) * cos + (-offsetPxY) * sin;
    const cyM = -(-offsetPxX) * sin + (-offsetPxY) * cos;
    const half = Math.hypot(canvas.width, canvas.height) / 2;
    const i0 = Math.floor((cxM - half) / drawWidth - 0.5);
    const i1 = Math.ceil((cxM + half) / drawWidth + 0.5);
    const j0 = Math.floor((cyM - half) / drawHeight - 0.5);
    const j1 = Math.ceil((cyM + half) / drawHeight + 0.5);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        ctx.drawImage(media, i * drawWidth - drawWidth / 2, j * drawHeight - drawHeight / 2, drawWidth, drawHeight);
      }
    }
  } else {
    ctx.drawImage(media, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  }
  ctx.restore();
}
