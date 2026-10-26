import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';import {join,resolve,dirname,relative} from 'node:path';import {tmpdir} from 'node:os';import {spawnSync} from 'node:child_process';
import {decrypt,digest} from './backup-lib.mjs';
const args=process.argv.slice(2),value=n=>{const i=args.indexOf(n);return i<0?null:args[i+1]};
const manifest=JSON.parse(readFileSync(value('--manifest'),'utf8')),encrypted=readFileSync(value('--backup'));
if(manifest.kind!=='git-bundle'||digest(encrypted)!==manifest.encryptedSha256)throw new Error('Git backup manifest/checksum mismatch');
const key=Buffer.from(process.env.VILHA_BACKUP_KEY||readFileSync(value('--key-file'),'utf8').trim(),'base64');
const work=mkdtempSync(join(tmpdir(),'vilha-git-restore-'));
try{
 const bundle=decrypt(encrypted,key);if(digest(bundle)!==manifest.sha256)throw new Error('Decrypted Git checksum mismatch');
 const file=join(work,'source.bundle'),target=join(work,'restored');writeFileSync(file,bundle,{mode:0o600});
 const clone=spawnSync('git',['clone','--quiet',file,target],{encoding:'utf8',windowsHide:true});if(clone.status!==0)throw new Error('Offline Git restore failed');
 const head=spawnSync('git',['-C',target,'rev-parse','HEAD'],{encoding:'utf8',windowsHide:true});if(head.status!==0||head.stdout.trim()!==manifest.head)throw new Error('Restored Git revision mismatch');
 const forbidden=spawnSync('git',['-C',target,'ls-files','-z'],{encoding:'utf8',windowsHide:true}).stdout.split('\0').filter(name=>/(^|\/)\.env(?:\..*)?$|(^|\/)\.dev\.vars(?:\..*)?$|\.(?:backup-key|pem|sqlite|sqlite3|db)$/.test(name)&&!name.endsWith('.env.example'));
 if(forbidden.length)throw new Error('Private files found in source backup');
 console.log(JSON.stringify({verified:true,offlineClone:true,head:manifest.head,privateFilesAbsent:true}));
}finally{key.fill(0);if(dirname(resolve(work))!==resolve(tmpdir())||!relative(resolve(tmpdir()),work).startsWith('vilha-git-restore-'))throw new Error('Unsafe Git drill cleanup path');rmSync(work,{recursive:true,force:true});}
