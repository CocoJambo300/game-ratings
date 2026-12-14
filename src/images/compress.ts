export interface CompressOptions {
  /** Longest side of the result, px. */
  maxSide?: number;
  /** JPEG quality 0..1. */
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

/**
 * Downscales an image so its longest side is at most `maxSide` and re-encodes
 * it as JPEG. JPEG (not WebP) because Telegram's sendPhoto handles it natively.
 */
export async function compressImage(file: Blob, options: CompressOptions = {}): Promise<Blob> {
  const { maxSide = 600, quality = 0.82 } = options;
  const source = await decode(file);
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas недоступен');
  // JPEG has no transparency: paint PNG backgrounds white instead of black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source && typeof source.close === 'function') source.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );
  if (!blob) throw new Error('Не удалось сжать картинку');
  return blob;
}
