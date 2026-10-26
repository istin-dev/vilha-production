// Read-only production export; all restore/mutation tests use in-memory databases.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';
import {encrypt,restore,fingerprints,recoverySql,digest} from './backup-lib.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2);
const value=name=>{const i=args.indexOf(name);return i<0?null:args[i+1]};
const out=value('--output');if(!out)throw new Error('Supply --output with a private directory outside the repository');
const destination=resolve(out),rel=relative(root,destination);if(!rel.startsWith('..')&&!isAbsolute(rel))throw new Error('Production backups must stay outside the source repository');
mkdirSync(destination,{recursive:true,mode:0o700});
let key;
if(process.env.VILHA_BACKUP_KEY)key=Buffer.from(process.env.VILHA_BACKUP_KEY,'base64');
else{
 if(!value('--key-file'))throw new Error('Supply a separate --key-file outside the backup directory, or VILHA_BACKUP_KEY');
 const keyPath=resolve(value('--key-file'));
 const keyRel=relative(destination,keyPath);if(!keyRel.startsWith('..')&&!isAbsolute(keyRel))throw new Error('Store the recovery key separately from backup artifacts');
 mkdirSync(dirname(keyPath),{recursive:true,mode:0o700});
 if(!existsSync(keyPath))writeFileSync(keyPath,randomBytes(32).toString('base64'),{mode:0o600,flag:'wx'});
 key=Buffer.from(readFileSync(keyPath,'utf8').trim(),'base64');
}
if(key.length!==32)throw new Error('Backup key must decode to exactly 32 bytes');
function wrangler(args){
 const result=spawnSync(process.execPath,[join(root,'node_modules/wrangler/bin/wrangler.js'),...args],{cwd:root,encoding:'utf8',timeout:300000,maxBuffer:200*1024*1024,windowsHide:true});
 if(result.status!==0){const detail=(result.stderr+result.stdout).replace(/\b[A-Za-z0-9_-]{40,}\b/g,'[redacted]').slice(0,2400);throw new Error(`Cloudflare ${args.slice(0,2).join(' ')} failed: ${detail}`);}
 return result.stdout;
}
const config=['--config','apps/api/wrangler.toml','--env','production'];
const work=mkdtempSync(join(destination,'.export-'));
try{
 const bookmark=JSON.parse(wrangler(['d1','time-travel','info','vilha-production',...config,'--json']));
 const names=JSON.parse(wrangler(['d1','execute','vilha-production','--remote',...config,'--json','--command',"SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name;"]))[0].results.map(r=>r.name);
 if(names.some(n=>!/^\w+$/.test(n)))throw new Error('Unexpected table name');
 const query='SELECT '+names.map(name=>`(SELECT COUNT(*) FROM "${name}") AS "${name}"`).join(',');
 const counts=()=>{const row=JSON.parse(wrangler(['d1','execute','vilha-production','--remote',...config,'--json','--command',query]))[0].results[0];return names.map(name=>({table_name:name,row_count:row[name]}));};
 const before=counts(),file=join(work,'production.sql');wrangler(['d1','export','vilha-production','--remote',...config,'--output',file]);
 const after=counts();if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Production changed during export; repeat for a consistent verification');
 const raw=readFileSync(file),db=restore(raw.toString('utf8')),baseline=fingerprints(db);
 for(const item of after)if(baseline[item.table_name]?.rows!==item.row_count)throw new Error('Export counts differ from source; backup not accepted');
 const portable=recoverySql(db),check=restore(portable);if(JSON.stringify(fingerprints(check))!==JSON.stringify(baseline))throw new Error('Portable recovery differs from the source snapshot');check.close();
 // Simulate loss only in the disposable in-memory restore, never in Cloudflare.
 if(baseline.property_image_data?.rows)db.exec('DELETE FROM property_image_data');
 const recovered=restore(portable);if(JSON.stringify(fingerprints(recovered))!==JSON.stringify(baseline))throw new Error('Recovery rehearsal failed');recovered.close();db.close();
 const stamp=new Date().toISOString().replaceAll(':','-'),base=`vilha-${stamp}`;
 const encrypted=encrypt(Buffer.from(portable),key);writeFileSync(join(destination,base+'.backup.enc'),encrypted,{mode:0o600});
 const manifest={version:1,createdAt:new Date().toISOString(),source:'vilha-production',sourceMutated:false,bookmark:bookmark.bookmark,sha256:digest(Buffer.from(portable)),encryptedSha256:digest(encrypted),tables:baseline,checks:{sourceCountsMatched:true,integrity:true,foreignKeys:true,portableBlobRestore:true,simulatedLossRecovery:true},note:'Secret recovery key must be kept separately from encrypted artifacts'};
 writeFileSync(join(destination,base+'.manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});
 console.log(JSON.stringify({backup:join(destination,base+'.backup.enc'),manifest:join(destination,base+'.manifest.json'),tables:Object.keys(baseline).length,verification:manifest.checks}));
}finally{if(dirname(resolve(work))!==destination||!relative(destination,work).startsWith('.export-'))throw new Error('Refusing unsafe temporary-directory cleanup');rmSync(work,{recursive:true,force:true});key.fill(0);}
