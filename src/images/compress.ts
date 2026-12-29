export interface CompressOptions {
  /** Longest side of the result, px. */
  maxSide?: number;
  /** WebP / JPEG quality 0..1. */
  quality?: number;
}

async function decode(file: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if ('createImageBitmap' in window) {
    try {
      // Respects EXIF orientation of phone photos.
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // fall back to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error('Этот формат картинки не поддерживается, попробуйте скриншот или JPEG');
    }
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Encode = (type: string, quality: number) => Promise<Blob | null>;

/**
 * WebP is about half the size of JPEG, but Safari (iPhone) cannot write it:
 * there toBlob silently returns a large PNG, so check what we really got.
 */
export async function encodeSmallest(encode: Encode, quality: number): Promise<Blob | null> {
  const webp = await encode('image/webp', quality);
  return webp?.type === 'image/webp' ? webp : encode('image/jpeg', quality);
}

/**
 * Downscales an image so its longest side is at most `maxSide` and re-encodes
 * it as WebP, or JPEG where WebP is not available. Storage is the scarcest
 * resource of the free plan; the largest cover on screen is 180×240 CSS px.
 */
export async function compressImage(file: Blob, options: CompressOptions = {}): Promise<Blob> {
  const { maxSide = 480, quality = 0.75 } = options;
  const source = await decode(file);
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas недоступен');
  // Covers are opaque (JPEG has no transparency): paint PNG backgrounds white instead of black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source && typeof source.close === 'function') source.close();

  const blob = await encodeSmallest(
    (type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q)),
    quality,
  );
  if (!blob) throw new Error('Не удалось сжать картинку');
  return blob;
}
