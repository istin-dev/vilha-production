// Read-only production tail. Persist only sanitized reconciliation counters.
import {spawn} from 'node:child_process';import {writeFileSync} from 'node:fs';import {resolve} from 'node:path';
const report=process.argv[2]||'docs/reliability-20261026/payment-live.json';
const child=spawn(process.execPath,[resolve('node_modules/wrangler/bin/wrangler.js'),'tail','--config','apps/api/wrangler.toml','--env','production','--format','json','--search','cashfree_reconciliation'],{stdio:['ignore','pipe','pipe'],windowsHide:true});
let buffer='',finished=false;
const timer=setTimeout(()=>finish({observed:false,reason:'No scheduled reconciliation event received within seven minutes'}),420000);
function finish(data){if(finished)return;finished=true;clearTimeout(timer);writeFileSync(report,JSON.stringify({date:new Date().toISOString(),...data},null,2));console.log(JSON.stringify(data));child.kill('SIGTERM');}
function event(value){
 for(const log of value.logs||[])for(const message of log.message||[]){let data;try{data=typeof message==='string'?JSON.parse(message):message;}catch{continue;}
  if(data?.event==='cashfree_reconciliation'){finish({observed:true,outcome:value.outcome,configured:data.configured,selected:data.selected,checked:data.checked,failed:data.failed,errors:data.errors||{}});return;}
 }
}
child.stdout.on('data',chunk=>{
 buffer+=chunk.toString();
 while(buffer.includes('{')){const start=buffer.indexOf('{');let depth=0,string=false,escape=false,end=-1;
  for(let i=start;i<buffer.length;i++){const c=buffer[i];if(escape){escape=false;continue;}if(string&&c==='\\'){escape=true;continue;}if(c==='"'){string=!string;continue;}if(!string){if(c==='{')depth++;if(c==='}'&&--depth===0){end=i+1;break;}}}
  if(end<0){buffer=buffer.slice(start);break;}const raw=buffer.slice(start,end);buffer=buffer.slice(end);try{event(JSON.parse(raw));}catch{}
 }
 if(buffer.length>2_000_000)buffer='';
});
child.on('error',()=>finish({observed:false,reason:'Could not start production tail'}));
child.on('exit',()=>{if(!finished)finish({observed:false,reason:'Production tail ended before a scheduled event'});});
