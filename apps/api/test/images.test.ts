import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { imageSize } from '../src/lib/images';

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

describe('image dimensions from file headers', () => {
  it('reads real JPEG, PNG and WebP files produced by a browser encoder', () => {
    expect(imageSize(fixture('photo-800x600.jpg'), 'image/jpeg')).toEqual({ width: 800, height: 600 });
    expect(imageSize(fixture('tiny-246x180.jpg'), 'image/jpeg')).toEqual({ width: 246, height: 180 });
    expect(imageSize(fixture('photo-640x480.png'), 'image/png')).toEqual({ width: 640, height: 480 });
    expect(imageSize(fixture('photo-1000x750-lossy.webp'), 'image/webp')).toEqual({ width: 1000, height: 750 });
    expect(imageSize(fixture('photo-900x500-alpha.webp'), 'image/webp')).toEqual({ width: 900, height: 500 });
    expect(imageSize(fixture('photo-700x300-lossless.webp'), 'image/webp')).toEqual({ width: 700, height: 300 });
  });

  it('reads simple lossy (VP8) and lossless (VP8L) WebP headers', () => {
    const riff = (chunk: string, payload: number[]) => new Uint8Array([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP'), ...Buffer.from(chunk), 0, 0, 0, 0, ...payload, ...new Array(16).fill(0)]);
    // VP8: 3-byte frame tag, start code 9d 01 2a, then 14-bit width and height (little endian).
    expect(imageSize(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 1200 & 0xff, 1200 >> 8, 800 & 0xff, 800 >> 8]), 'image/webp')).toEqual({ width: 1200, height: 800 });
    // VP8L: signature 0x2f, then (width-1) and (height-1) packed as 14-bit fields.
    const bits = 999 | (749 << 14);
    expect(imageSize(riff('VP8L', [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >>> 24) & 0xff]), 'image/webp')).toEqual({ width: 1000, height: 750 });
  });

  it('returns null for truncated or mismatched data', () => {
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 'image/jpeg')).toBeNull();
    expect(imageSize(fixture('photo-800x600.jpg').slice(0, 10), 'image/png')).toBeNull();
    expect(imageSize(fixture('photo-640x480.png'), 'image/gif')).toBeNull();
  });
});
