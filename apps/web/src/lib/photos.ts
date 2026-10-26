/** Must match MIN_IMAGE_SIDE in the API (apps/api/src/lib/images.ts). */
export const MIN_PHOTO_SIDE = 480;
/** Below this size photos are accepted but flagged as low resolution. */
export const GOOD_PHOTO_SIDE = 1000;
const MAX_SIDE = 2048;

export type PhotoCheck = { width: number; height: number; lowResolution: boolean };

/** Opens a photo (respecting camera orientation) and checks its size. Throws a friendly error if unusable. */
export async function checkPhoto(file: File): Promise<PhotoCheck> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`“${file.name}” could not be opened. Choose a JPEG, PNG or WebP photo.`);
  }
  const { width, height } = bitmap;
  bitmap.close();
  if (Math.max(width, height) < MIN_PHOTO_SIDE) {
    throw new Error(`“${file.name}” is only ${width}×${height} pixels, so it would look blurry. Use the original photo from your phone camera, not a screenshot or WhatsApp thumbnail.`);
  }
  return { width, height, lowResolution: Math.max(width, height) < GOOD_PHOTO_SIDE };
}

let webpSupported: Promise<boolean> | null = null;
function supportsWebp() {
  webpSupported ??= new Promise((resolve) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
    canvas.toBlob((blob) => resolve(blob?.type === 'image/webp'), 'image/webp', 0.8);
  });
  return webpSupported;
}

/** Draws with repeated halving, which keeps large phone photos sharp when scaled down. */
function drawScaled(bitmap: ImageBitmap, width: number, height: number) {
  let source: CanvasImageSource = bitmap;
  let sourceWidth = bitmap.width;
  let sourceHeight = bitmap.height;
  while (sourceWidth / 2 >= width) {
    const half = Object.assign(document.createElement('canvas'), { width: Math.round(sourceWidth / 2), height: Math.round(sourceHeight / 2) });
    const context = half.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, half.width, half.height);
    source = half;
    sourceWidth = half.width;
    sourceHeight = half.height;
  }
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

/**
 * Prepares a photo for upload: keeps up to 2048px on the longest side and re-encodes at high quality
 * (WebP where the browser supports it, otherwise JPEG). Re-encoding also removes EXIF/GPS metadata.
 */
export async function preparePhoto(file: File, maxBytes: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const type = (await supportsWebp()) ? 'image/webp' : 'image/jpeg';
    for (const maxSide of [MAX_SIDE, 1600]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = drawScaled(bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
      for (const quality of [0.9, 0.85, 0.8, 0.72]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
        if (blob && blob.size <= maxBytes) return blob;
      }
    }
    throw new Error(`“${file.name}” is too large to upload. Please choose a different photo.`);
  } finally {
    bitmap.close();
  }
}
