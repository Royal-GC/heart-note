import { DataTexture } from 'three';

// The native model bridge is installed before any iPhone scene scripts run.
// Also cover the same WebKit canvas path when opening the site in iOS Safari.
export const copyTexturePixels = typeof window.heartHomeModelAsset === 'function' ||
  !!window.CSS?.supports?.('-webkit-touch-callout', 'none');

// WebKit can sample an uninitialised canvas as solid black (or transparent
// for face decals). Finish each one-time draw before closing the source
// bitmap. Keep the pixels for WebGL context restoration, not a GPU canvas.
export function uploadedTexture(canvas, original) {
  if (!copyTexturePixels) {
    original.image = canvas;
    original.needsUpdate = true;
    return original;
  }
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  const texture = new DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), width, height);
  // Texture.copy also copies the image source. Only keep its sampler, UV
  // transform, colour space and mipmap settings on our new pixel buffer.
  const pixels = texture.source;
  texture.copy(original);
  texture.source = pixels;
  texture.needsUpdate = true;
  canvas.width = canvas.height = 1;
  return texture;
}
