// Imports into and deletes ONLY a newly-created unbound recovery database.
import {spawnSync} from 'node:child_process';import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,dirname,join,relative} from 'node:path';import {fileURLToPath} from 'node:url';import {randomUUID} from 'node:crypto';import {tmpdir} from 'node:os';
import {decrypt,digest,restore,fingerprints,tables,identifier,fingerprintRemoteRows} from './backup-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2),value=n=>{const i=args.indexOf(n);return i<0?null:args[i+1]};
if(!value('--backup')||!value('--manifest')||!value('--report'))throw new Error('Supply --backup, --manifest, --key-file and --report');
const manifest=JSON.parse(readFileSync(value('--manifest'),'utf8')),encrypted=readFileSync(value('--backup'));
if(digest(encrypted)!==manifest.encryptedSha256)throw new Error('Encrypted backup checksum mismatch');
const key=Buffer.from(process.env.VILHA_BACKUP_KEY||readFileSync(value('--key-file'),'utf8').trim(),'base64');
const sql=decrypt(encrypted,key);key.fill(0);if(digest(sql)!==manifest.sha256)throw new Error('Backup checksum mismatch');
const source=restore(sql.toString('utf8')),expected=fingerprints(source),names=tables(source);
const target='vilha-recovery-drill-'+randomUUID().slice(0,8),work=mkdtempSync(join(tmpdir(),'vilha-recovery-'));
const config=join(work,'wrangler.toml'),file=join(work,'restore.sql');let created=false,configWritten=false,deleted=false;
const result={date:new Date().toISOString(),source:'vilha-production',sourceMutated:false,target,targetPubliclyBound:false,imported:false,tableChecksumsMatched:false,integrity:false,foreignKeys:false,timeTravel:false,deleted:false};
function cli(args){const r=spawnSync(process.execPath,[join(root,'node_modules/wrangler/bin/wrangler.js'),...args],{cwd:root,encoding:'utf8',timeout:300000,maxBuffer:256*1024*1024,windowsHide:true});if(r.status!==0)throw new Error('Cloudflare recovery '+args.slice(0,3).join(' ')+' failed (no source rows printed)');return r.stdout;}
function query(command){return JSON.parse(cli(['d1','execute',target,'--remote','--config',config,'--command',command,'--json']));}
function safeTarget(){if(!/^vilha-recovery-drill-[a-f0-9]{8}$/.test(target))throw new Error('Unsafe recovery target');}
try{
 safeTarget();const output=cli(['d1','create',target,'--config','apps/api/wrangler.toml','--update-config=false']);created=true;
 const id=output.match(/database_id\s*=\s*"([a-f0-9-]{36})"/)?.[1]||output.match(/database_id[^a-f0-9]+([a-f0-9-]{36})/i)?.[1];
 if(!id||['fed1ae19-b2b7-4742-ae23-1ba19ad3fd43','a7645718-6255-40c1-b259-62bb81a6f09f','75f41fb8-2585-4e40-90ca-9d70f5213dfd'].includes(id))throw new Error('Recovery database ID was not safely identified');
 result.targetId=id;writeFileSync(config,`name = "${target}"\ncompatibility_date = "2026-10-01"\n[[d1_databases]]\nbinding = "RECOVERY_ONLY"\ndatabase_name = "${target}"\ndatabase_id = "${id}"\n`);configWritten=true;
 writeFileSync(file,sql,{mode:0o600});cli(['d1','execute',target,'--remote','--config',config,'--file',file,'--yes']);result.imported=true;
 const selects=names.map(name=>{const columns=source.prepare(`PRAGMA table_info(${identifier(name)})`).all(),pk=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>identifier(c.name));return `SELECT * FROM ${identifier(name)} ORDER BY ${(pk.length?pk:columns.map(c=>identifier(c.name))).join(',')};`;}).join('\n');
 const restored=query(selects);if(restored.length!==names.length)throw new Error('Recovery result count differs');
 for(let i=0;i<names.length;i++){const name=names[i],columns=source.prepare(`PRAGMA table_info(${identifier(name)})`).all();if(JSON.stringify(fingerprintRemoteRows(columns,restored[i].results))!==JSON.stringify(expected[name]))throw new Error('Recovered table fingerprint mismatch: '+name);}
 result.tableChecksumsMatched=true;result.tables=names.length;result.photoBytes=expected.property_image_data?.blobBytes??0;
 const checks=query('PRAGMA quick_check; PRAGMA foreign_key_check;');result.integrity=String(checks[0].results[0].quick_check).toLowerCase()==='ok';result.foreignKeys=checks[1].results.length===0;if(!result.integrity||!result.foreignKeys)throw new Error('Cloud recovery integrity failed');
 // Time Travel rehearsed only on an artificial marker in this disposable DB.
 query("CREATE TABLE recovery_probe(id TEXT PRIMARY KEY,value TEXT); INSERT INTO recovery_probe VALUES('probe','before-loss');");
 const bookmark=JSON.parse(cli(['d1','time-travel','info',target,'--config',config,'--json'])).bookmark;
 query("DELETE FROM recovery_probe WHERE id='probe';");
 cli(['d1','time-travel','restore',target,'--config',config,'--bookmark',bookmark,'--json']);
 result.timeTravel=query("SELECT value FROM recovery_probe WHERE id='probe';")[0].results[0]?.value==='before-loss';if(!result.timeTravel)throw new Error('Disposable Time Travel check failed');
}catch(error){result.failure=String(error);process.exitCode=1;}
finally{
 if(created){try{safeTarget();cli(['d1','delete',target,'--skip-confirmation','--config',configWritten?config:'apps/api/wrangler.toml']);deleted=true;}catch{result.cleanupRequired=true;process.exitCode=1;}}
 result.deleted=deleted;source.close();
 if(dirname(resolve(work))!==resolve(tmpdir())||!relative(resolve(tmpdir()),work).startsWith('vilha-recovery-'))throw new Error('Unsafe recovery cleanup path');rmSync(work,{recursive:true,force:true});
 writeFileSync(resolve(value('--report')),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}
