/** Bounded container filtering, not pixel decoding. Unknown/private metadata is discarded. */
export class InvalidImageContainer extends Error {}
const invalid=():never=>{throw new InvalidImageContainer('Invalid photo container');};
function join(parts:Uint8Array[]){const output=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){output.set(p,offset);offset+=p.length;}return output;}
const ascii=(b:Uint8Array)=>String.fromCharCode(...b);
function orientation(segment:Uint8Array):number|null{
 if(ascii(segment.subarray(0,6))!=='Exif\0\0'||segment.length<14)return null;
 const t=segment.subarray(6),view=new DataView(t.buffer,t.byteOffset,t.byteLength),little=ascii(t.subarray(0,2))==='II';
 if(!little&&ascii(t.subarray(0,2))!=='MM')return null;
 try{if(view.getUint16(2,little)!==42)return null;const start=view.getUint32(4,little);if(start+2>t.length)return null;const count=Math.min(view.getUint16(start,little),256);
  for(let i=0;i<count;i++){const at=start+2+i*12;if(at+12>t.length)return null;if(view.getUint16(at,little)===0x112&&view.getUint16(at+2,little)===3&&view.getUint32(at+4,little)===1){const v=view.getUint16(at+8,little);return v>=1&&v<=8?v:null;}}
 }catch{return null;}return null;
}
function orientationOnly(value:number){return new Uint8Array([255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,value,0,0,0,0,0,0,0]);}
function jpeg(b:Uint8Array){
 if(b[0]!==255||b[1]!==216)invalid();const parts=[b.subarray(0,2)];let at=2,orientationAdded=false;
 while(at<b.length){
  if(b[at]!==255)invalid();const start=at;while(b[at]===255)at++;const marker=b[at++]??invalid();
  if(marker===217){parts.push(new Uint8Array([255,217]));return join(parts);}
  if(marker===216||marker===0)invalid();
  if(marker===1||marker>=208&&marker<=215){parts.push(b.subarray(start,at));continue;}
  if(at+2>b.length)invalid();const size=(b[at]!<<8)|b[at+1]!;if(size<2||at+size>b.length)invalid();const end=at+size;
  // Keep Adobe rendering flags, but discard comments, EXIF/XMP, ICC and other APP metadata.
  if(marker>=224&&marker<=239||marker===254){
   if(marker===225&&!orientationAdded){const v=orientation(b.subarray(at+2,end));if(v&&v!==1){parts.push(orientationOnly(v));orientationAdded=true;}}
   if(marker===238&&size===14&&ascii(b.subarray(at+2,at+7))==='Adobe')parts.push(b.subarray(start,end));
  }else parts.push(b.subarray(start,end));
  at=end;
  if(marker===218){
   // Scan entropy until an unescaped non-restart marker; support progressive multiple scans.
   const scanStart=at;while(at<b.length){if(b[at]!==255){at++;continue;}let next=at+1;while(b[next]===255)next++;const m=b[next];if(m===0||m!==undefined&&m>=208&&m<=215){at=next+1;continue;}break;}
   parts.push(b.subarray(scanStart,at));
  }
 }
 return invalid();
}
function png(b:Uint8Array){
 const signature=[137,80,78,71,13,10,26,10];if(signature.some((x,i)=>b[i]!==x))invalid();
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength),parts=[b.subarray(0,8)];let at=8,first=true;
 const safe=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','gAMA','cHRM','sRGB','acTL','fcTL','fdAT']);
 while(at+12<=b.length){const size=view.getUint32(at),end=at+size+12;if(end>b.length)invalid();const kind=ascii(b.subarray(at+4,at+8));if(first&&kind!=='IHDR')invalid();first=false;
  if(!safe.has(kind)&&kind[0]===kind[0]?.toUpperCase())invalid();
  if(safe.has(kind))parts.push(b.subarray(at,end));at=end;if(kind==='IEND'){if(size!==0)invalid();return join(parts);}
 }return invalid();
}
function webp(b:Uint8Array){
 if(b.length<12||ascii(b.subarray(0,4))!=='RIFF'||ascii(b.subarray(8,12))!=='WEBP')invalid();
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),end=v.getUint32(4,true)+8;if(end>b.length)invalid();
 const parts=[b.slice(0,12)],safe=new Set(['VP8X','VP8 ','VP8L','ALPH','ANIM','ANMF']);let at=12,hasPixels=false;
 while(at+8<=end){const size=v.getUint32(at+4,true),next=at+8+size+(size%2);if(next>end)invalid();const kind=ascii(b.subarray(at,at+4));
  if(safe.has(kind)){const chunk=b.slice(at,next);if(kind==='VP8X'){if(size!==10)invalid();chunk[8]=chunk[8]!&~(0x20|0x08|0x04);}parts.push(chunk);if(['VP8 ','VP8L','ANMF'].includes(kind))hasPixels=true;}
  at=next;
 }if(at!==end||!hasPixels)invalid();const result=join(parts);new DataView(result.buffer).setUint32(4,result.length-8,true);return result;
}
export function stripImageMetadata(bytes:Uint8Array,type:string){
 if(bytes.length>1400000)invalid();
 if(type==='image/jpeg')return jpeg(bytes);if(type==='image/png')return png(bytes);if(type==='image/webp')return webp(bytes);return invalid();
}
/** Protect legacy D1 images on read too; no production rewrite/backfill is required. */
export function privateImageResponse(bytes:Uint8Array,type:string){
 try{const clean=stripImageMetadata(bytes,type);return new Response(clean.buffer.slice(clean.byteOffset,clean.byteOffset+clean.byteLength) as ArrayBuffer,{headers:{'content-type':type,'cache-control':'private, no-store','x-content-type-options':'nosniff'}});}
 catch(error){if(!(error instanceof InvalidImageContainer))throw error;return Response.json({error:{code:'UNREADABLE_IMAGE',message:'This photo is unreadable.'}},{status:415,headers:{'cache-control':'private, no-store'}});}
}
