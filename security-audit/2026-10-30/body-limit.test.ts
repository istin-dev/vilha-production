import {it,expect} from 'vitest';
import {cashfreeWebhook} from '../../apps/api/src/lib/cashfree';
it('NEW-BODY-01 FINDING unsigned webhook buffers a full 1 MiB stream before rejecting invalid headers',async()=>{
 let consumed=0;
 const body=new ReadableStream<Uint8Array>({pull(controller){if(consumed===1048576){controller.close();return;}const chunk=new Uint8Array(4096).fill(120);consumed+=chunk.length;controller.enqueue(chunk);}});
 const req=new Request('https://audit.local/v1/payments/cashfree/webhook',{method:'POST',body,duplex:'half'} as RequestInit);
 const c:any={env:{ENVIRONMENT:'test',CASHFREE_MODE:'sandbox',CASHFREE_APP_ID:'synthetic-app',CASHFREE_SECRET_KEY:'synthetic-secret'},req:{text:()=>req.text(),header:(name:string)=>req.headers.get(name)},json:(data:unknown,status:number)=>Response.json(data,{status})};
 const response=await cashfreeWebhook(c);expect(response.status).toBe(400);expect(consumed).toBe(1048576);
 console.log('EVIDENCE unsignedWebhookBytesReadBeforeRejection='+consumed);
});
