import {readFileSync,writeFileSync} from 'node:fs';import {resolve,dirname,relative,isAbsolute} from 'node:path';import {fileURLToPath} from 'node:url';
import {decrypt,digest,restore,fingerprints} from './backup-lib.mjs';
const args=process.argv.slice(2),value=name=>{const i=args.indexOf(name);return i<0?null:args[i+1]};
if(!value('--backup')||!value('--manifest'))throw new Error('Supply --backup and --manifest');
const encrypted=readFileSync(value('--backup')),manifest=JSON.parse(readFileSync(value('--manifest'),'utf8'));
const key=Buffer.from(process.env.VILHA_BACKUP_KEY||readFileSync(value('--key-file'),'utf8').trim(),'base64');
try{
 if(digest(encrypted)!==manifest.encryptedSha256)throw new Error('Encrypted backup checksum mismatch');
 const sql=decrypt(encrypted,key);if(digest(sql)!==manifest.sha256)throw new Error('Decrypted backup checksum mismatch');
 const db=restore(sql.toString('utf8'));if(JSON.stringify(fingerprints(db))!==JSON.stringify(manifest.tables))throw new Error('Recovery fingerprint mismatch');db.close();
 if(value('--sql-output')){const target=resolve(value('--sql-output')),root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),rel=relative(root,target);if(!rel.startsWith('..')&&!isAbsolute(rel))throw new Error('Decrypted recovery SQL must stay outside the source repository');writeFileSync(target,sql,{mode:0o600});}
 console.log(JSON.stringify({verified:true,tables:Object.keys(manifest.tables).length,source:manifest.source,sourceMutated:false}));
}finally{key.fill(0);}
