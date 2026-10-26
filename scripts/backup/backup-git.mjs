import {spawnSync} from 'node:child_process';import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,dirname,join,relative,isAbsolute} from 'node:path';import {fileURLToPath} from 'node:url';import {encrypt,digest} from './backup-lib.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),args=process.argv.slice(2),value=n=>{const i=args.indexOf(n);return i<0?null:args[i+1]};
if(!value('--output'))throw new Error('Supply a private --output directory outside the source repository');
const output=resolve(value('--output')),rel=relative(root,output);if(!rel.startsWith('..')&&!isAbsolute(rel))throw new Error('Git backups must stay outside the source repository');
function git(args){const r=spawnSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true});if(r.status!==0)throw new Error('Git backup validation failed: '+args.slice(0,2).join(' '));return r.stdout.trim();}
const head=git(['rev-parse','HEAD']);if(git(['status','--porcelain']))throw new Error('Commit the reviewed source before creating a complete Git backup');
mkdirSync(output,{recursive:true,mode:0o700});const work=mkdtempSync(join(output,'.source-')),file=join(work,'source.bundle');
const key=Buffer.from(process.env.VILHA_BACKUP_KEY||readFileSync(value('--key-file'),'utf8').trim(),'base64');
try{
 // Include reviewed branch/tag history, never unrelated tool checkpoint trees.
 git(['bundle','create',file,'HEAD','--branches','--tags']);git(['bundle','verify',file]);const bytes=readFileSync(file),encrypted=encrypt(bytes,key),base='vilha-source-'+new Date().toISOString().replaceAll(':','-');
 const path=join(output,base+'.backup.enc');writeFileSync(path,encrypted,{mode:0o600});writeFileSync(join(output,base+'.manifest.json'),JSON.stringify({version:1,kind:'git-bundle',head,createdAt:new Date().toISOString(),sha256:digest(bytes),encryptedSha256:digest(encrypted),bundleVerified:true},null,2),{mode:0o600});
 console.log(JSON.stringify({backup:path,head,bundleVerified:true}));
}finally{if(dirname(resolve(work))!==output||!relative(output,work).startsWith('.source-'))throw new Error('Unsafe backup cleanup path');rmSync(work,{recursive:true,force:true});key.fill(0);}
