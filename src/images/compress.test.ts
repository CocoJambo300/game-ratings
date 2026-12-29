import { describe, expect, it } from 'vitest';
import { encodeSmallest } from './compress';

describe('encodeSmallest', () => {
  it('uses WebP where the browser can write it', async () => {
    const blob = await encodeSmallest(async (type) => new Blob(['x'], { type }), 0.75);
    expect(blob?.type).toBe('image/webp');
  });

  it('falls back to JPEG when the browser returns PNG instead (iPhone)', async () => {
    const safari = async (type: string) => new Blob(['x'], { type: type === 'image/webp' ? 'image/png' : type });
    expect((await encodeSmallest(safari, 0.75))?.type).toBe('image/jpeg');
  });
});
