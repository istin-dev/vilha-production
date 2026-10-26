// Print filenames only; never print matched credential values.
import {spawnSync} from 'node:child_process';import {readFileSync,statSync} from 'node:fs';
const result=spawnSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8',windowsHide:true});if(result.status!==0)throw new Error('Cannot inspect Git files');
const files=[...new Set(result.stdout.split('\0').filter(Boolean))],hits=[];
const patterns=[/cfsk_[A-Za-z0-9_]{20,}/,/\b(?:ghp_|gho_|github_pat_)[A-Za-z0-9_]{25,}/,/-----BEGIN (?:RSA )?PRIVATE KEY-----\s+[A-Za-z0-9+/=]{40,}/];
for(const file of files){
 if(/(^|\/)(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?)$/.test(file)&&!file.endsWith('.env.example')){hits.push(file+' [private environment file]');continue;}
 if(/\.(?:backup-key|pem|key|sqlite|sqlite3|db)$/.test(file)){hits.push(file+' [private artifact]');continue;}
 if(!statSync(file).isFile()||statSync(file).size>10*1024*1024)continue;
 const bytes=readFileSync(file);if(bytes.subarray(0,1000).includes(0))continue;
 const text=bytes.toString('utf8');if(patterns.some(pattern=>pattern.test(text)))hits.push(file+' [credential pattern]');
}
console.log(JSON.stringify({files:files.length,credentialFindings:hits}));if(hits.length)process.exitCode=1;
