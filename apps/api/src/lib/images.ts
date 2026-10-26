/** Smallest accepted longest side, in pixels. Smaller photos look blurry on property cards and galleries. */
export const MIN_IMAGE_SIDE = 480;

/**
 * Reads pixel dimensions from the file header without decoding the image.
 * Supports baseline/progressive JPEG, PNG and WebP (lossy, lossless and extended). Returns null if unreadable.
 */
export function imageSize(bytes: Uint8Array, type: string): { width: number; height: number } | null {
  const b = bytes;
  const u16be = (i: number) => (b[i]! << 8) | b[i + 1]!;
  if (type === 'image/png') {
    if (b.length < 24) return null;
    const u32 = (i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
    return valid(u32(16), u32(20));
  }
  if (type === 'image/webp') {
    if (b.length < 30) return null;
    const chunk = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
    if (chunk === 'VP8X') return valid(1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)));
    if (chunk === 'VP8 ') return valid((b[26]! | (b[27]! << 8)) & 0x3fff, (b[28]! | (b[29]! << 8)) & 0x3fff);
    if (chunk === 'VP8L') return valid(1 + (((b[22]! & 0x3f) << 8) | b[21]!), 1 + (((b[24]! & 0x0f) << 10) | (b[23]! << 2) | ((b[22]! & 0xc0) >> 6)));
    return null;
  }
  if (type === 'image/jpeg') {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1]!;
      if (marker === 0xff) { i++; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      // Start-of-frame markers carry the dimensions (excluding DHT, JPG and DAC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return valid(u16be(i + 7), u16be(i + 5));
      i += 2 + u16be(i + 2);
    }
    return null;
  }
  return null;
}

function valid(width: number, height: number) {
  return width > 0 && height > 0 && width <= 20000 && height <= 20000 ? { width, height } : null;
}
