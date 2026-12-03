import * as THREE from 'three';

/**
 * Generates a soft radial glow texture for particle sprites.
 */
export function createGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );
  gradient.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  gradient.addColorStop(0.22, 'rgba(255, 245, 220, 0.88)');
  gradient.addColorStop(0.52, 'rgba(255, 215, 145, 0.28)');
  gradient.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Draws an image/ImageBitmap onto a 512x608 luxury Polaroid canvas texture.
 * Avoids slow CPU ctx.filter; exposure headroom is handled in GPU via material color.
 */
export function buildPolaroidCanvasTexture(image, caption, borderHex = '#d9b574') {
  const w = 512;
  const h = 608;
  const pad = 28;
  const bottomPad = 92;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Warm museum ivory Polaroid paper (kept below HDR bloom threshold)
  ctx.fillStyle = '#ddd6ca';
  ctx.fillRect(0, 0, w, h);

  // Subtle gold inner border
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Photo viewport
  const imgAreaW = w - pad * 2;
  const imgAreaH = h - pad - bottomPad;

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad, pad, imgAreaW, imgAreaH);
  ctx.clip();

  // Cover-fit crop so arbitrary aspect-ratio wedding photos fill cleanly
  const imgRatio = image.width / image.height;
  const boxRatio = imgAreaW / imgAreaH;
  let drawW = imgAreaW;
  let drawH = imgAreaH;
  let offsetX = pad;
  let offsetY = pad;

  if (imgRatio > boxRatio) {
    drawW = imgAreaH * imgRatio;
    offsetX = pad - (drawW - imgAreaW) / 2;
  } else {
    drawH = imgAreaW / imgRatio;
    offsetY = pad - (drawH - imgAreaH) / 2;
  }

  ctx.drawImage(image, offsetX, offsetY, drawW, drawH);
  ctx.restore();

  // Caption typography
  if (caption) {
    ctx.fillStyle = '#3a3126';
    ctx.font = 'italic 21px Georgia, "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption.slice(0, 28), w / 2, h - bottomPad / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads and downscales an image URL or File off the main render path using createImageBitmap
 * so giant 24MP-45MP wedding photos never stall the WebGL animation loop.
 */
export async function loadOptimizedImage(source) {
  let blob;
  if (source instanceof Blob) {
    blob = source;
  } else {
    const res = await fetch(source);
    blob = await res.blob();
  }

  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, {
        resizeWidth: 720,
        resizeQuality: 'medium',
      });
    } catch {
      return await createImageBitmap(blob);
    }
  }

  // Fallback for older environments
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
