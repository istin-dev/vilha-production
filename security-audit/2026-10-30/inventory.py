"""Read-only source/history inventory. Never prints credential matches."""
import subprocess,json,hashlib,re,zlib,sys
from pathlib import Path
out=Path(__file__).parent
def git(*args,input=None):
    repo=['--git-dir='+sys.argv[1]] if len(sys.argv)>1 and args[0] in ['rev-list','cat-file'] else []
    return subprocess.check_output(['git',*repo,'-c','core.packedGitWindowSize=1m',*args],input=input)
files=[x for x in git('ls-files','-z').decode('utf8').split('\0') if x]
objects=[x.partition(' ') for x in git('rev-list','--objects','--all').decode('utf8').splitlines()]
names={oid:name for oid,_,name in objects}
meta=git('cat-file','--batch-check',input=('\n'.join(names)+'\n').encode()).decode().splitlines()
blobs=[r.split()[0] for r in meta if len(r.split())==3 and r.split()[1]=='blob' and int(r.split()[2])<=10*1024*1024]
large=[r.split()[0] for r in meta if len(r.split())==3 and r.split()[1]=='blob' and int(r.split()[2])>10*1024*1024]
hits=[];binary=0;texts=0;byte_verified=0
packed_data=git('cat-file','--batch',input=('\n'.join(blobs)+'\n').encode()) if len(sys.argv)>1 else None
cursor=0
patterns=[re.compile(rb'cfsk_[A-Za-z0-9_]{20,}'),re.compile(rb'(?:ghp_|gho_|github_pat_)[A-Za-z0-9_]{25,}'),re.compile(rb'-----BEGIN (?:RSA )?PRIVATE KEY-----\s+[A-Za-z0-9+/=]{40,}')]
for oid in blobs:
    # OneDrive's loose-object mmap fails in this checkout. Ordinary reads succeed;
    # verify the complete Git object hash before examining its bytes.
    path=(Path(sys.argv[1]) if len(sys.argv)>1 else Path('.git'))/'objects'/oid[:2]/oid[2:]
    if packed_data is not None:
        end=packed_data.index(b'\n',cursor);length=int(packed_data[cursor:end].decode().split()[2]);raw=packed_data[end+1:end+length+1];cursor=end+length+2
        if hashlib.sha1(b'blob '+str(length).encode()+b'\0'+raw).hexdigest()!=oid:raise RuntimeError('Git object checksum mismatch')
        byte_verified+=1
    elif path.exists():
        obj=zlib.decompress(path.read_bytes())
        if hashlib.sha1(obj).hexdigest()!=oid:raise RuntimeError('Git object checksum mismatch: '+oid)
        byte_verified+=1;raw=obj.split(b'\0',1)[1]
    else:raw=git('cat-file','blob',oid)
    if b'\0' in raw[:1000]:binary+=1;continue
    texts+=1
    if any(p.search(raw) for p in patterns):hits.append({'path':names[oid],'blob':oid,'reason':'credential pattern; value redacted'})
report={'clientDate':'2026-10-30','head':git('rev-parse','HEAD').decode().strip(),'trackedFiles':len(files),'historySource':'private read-only GitHub clone' if len(sys.argv)>1 else 'local checkout','historyBlobsExamined':len(blobs),'historyTextBlobsScanned':texts,'binaryBlobsSkipped':binary,'blobsOver10MbSkipped':large,'historyCredentialPatternFindings':hits,'trackedPrivateArtifactNames':[f for f in files if re.search(r'(^|/)(\.env(?:\..*)?|\.dev\.vars(?:\..*)?)$|\.(pem|key|backup-key|db|sqlite3?)$',f) and not f.endswith('.env.example')],'securityRelevantSourceSha256':{f:hashlib.sha256(Path(f).read_bytes()).hexdigest() for f in files if f.startswith(('apps/api/src/','apps/api/test/','migrations/','.github/')) or f in ['apps/web/src/AuthContext.tsx','apps/web/public/_headers','package-lock.json']},'codeDiffSinceVerifiedCi':git('diff','--name-only','58a05c8','HEAD','--','apps/api','apps/web','migrations','package-lock.json','package.json').decode().splitlines(),'limitations':'Pattern-based scan, not exhaustive. Binary files skipped; public Firebase web config is not a server secret. Clone history excludes local Codex checkpoint tree refs (not release commits), whose local reads failed under OneDrive.'}
(out/'inventory.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps({k:v for k,v in report.items() if k!='securityRelevantSourceSha256'}))
