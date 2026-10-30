import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {stripImageMetadata,privateImageResponse,InvalidImageContainer} from '../src/lib/imageMetadata';
import {imageSize} from '../src/lib/images';
const photo=(file:string)=>new Uint8Array(readFileSync(new URL('./fixtures/'+file,import.meta.url)));
describe('server-side image privacy',()=>{
 it.each([['photo-800x600.jpg','image/jpeg'],['photo-640x480.png','image/png'],['photo-1000x750-lossy.webp','image/webp'],['photo-900x500-alpha.webp','image/webp'],['photo-700x300-lossless.webp','image/webp']])('preserves dimensions for %s and is idempotent', (name,type)=>{
  const original=photo(name!),clean=stripImageMetadata(original,type!);expect(imageSize(clean,type!)).toEqual(imageSize(original,type!));expect(stripImageMetadata(clean,type!)).toEqual(clean);
 });
 it('drops synthetic JPEG EXIF/XMP/comments and trailing bytes while preserving minimal orientation',async()=>{
  const original=photo('photo-800x600.jpg'),payload=Buffer.from('Exif\0\0SYNTHETIC_GPS_MARKER'),len=Buffer.alloc(2);len.writeUInt16BE(payload.length+2);
  const dirty=Buffer.concat([original.subarray(0,2),Buffer.from([255,225]),len,payload,original.subarray(2),Buffer.from('TRAILING_PRIVATE_MARKER')]);
  const clean=stripImageMetadata(dirty,'image/jpeg');expect(Buffer.from(clean).includes(payload)).toBe(false);expect(Buffer.from(clean).includes(Buffer.from('TRAILING_PRIVATE_MARKER'))).toBe(false);
  // Minimal orientation-only EXIF must survive without copying any GPS/private bytes.
  const oriented=Buffer.from([255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0]);
  const rotated=stripImageMetadata(Buffer.concat([original.subarray(0,2),oriented,original.subarray(2)]),'image/jpeg');expect(Buffer.from(rotated).includes(oriented)).toBe(true);
  const response=privateImageResponse(dirty,'image/jpeg');expect(response.status).toBe(200);expect(Buffer.from(await response.arrayBuffer()).includes(payload)).toBe(false);expect(response.headers.get('cache-control')).toBe('private, no-store');
 });
 it('drops PNG text/EXIF and WebP XMP chunks without preserving an appended private payload',()=>{
  const png=photo('photo-640x480.png'),text=Buffer.from('SYNTHETIC_PRIVATE_LOCATION');const chunk=Buffer.alloc(text.length+12);chunk.writeUInt32BE(text.length);chunk.write('tEXt',4);text.copy(chunk,8);
  const dirty=Buffer.concat([png.subarray(0,33),chunk,png.subarray(33)]);expect(Buffer.from(stripImageMetadata(dirty,'image/png')).includes(text)).toBe(false);
  const webp=photo('photo-900x500-alpha.webp'),xmp=Buffer.alloc(8+text.length+(text.length%2));xmp.write('XMP ');xmp.writeUInt32LE(text.length,4);text.copy(xmp,8);const wp=Buffer.concat([webp,xmp]);wp.writeUInt32LE(wp.length-8,4);
  expect(Buffer.from(stripImageMetadata(wp,'image/webp')).includes(text)).toBe(false);
 });
 it('rejects malformed/truncated containers safely without returning original private bytes',()=>{
  for(const [file,type] of [['photo-800x600.jpg','image/jpeg'],['photo-640x480.png','image/png'],['photo-900x500-alpha.webp','image/webp']]){const b=photo(file!);expect(()=>stripImageMetadata(b.subarray(0,20),type!)).toThrow(InvalidImageContainer);expect(privateImageResponse(b.subarray(0,20),type!).status).toBe(415);}
 });
});
