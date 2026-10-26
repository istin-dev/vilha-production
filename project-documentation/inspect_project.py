"""Read-only source/schema inventory. Writes documentation evidence only."""
from pathlib import Path
import hashlib,json,os,re,sqlite3,subprocess

ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'project-documentation'
SKIP={'node_modules','.git','.wrangler','dist','.vite','project-documentation','__pycache__'}
def secret_file(p):
    n=p.name.lower()
    return (n.startswith('.env') and n!='.env.example') or n.startswith('.dev.vars') or n.endswith(('.pem','.key','.p12')) or 'service-account' in n or 'credentials' in n
def files():
    for base,dirs,names in os.walk(ROOT):
        dirs[:]=sorted(d for d in dirs if d not in SKIP)
        for n in sorted(names):yield Path(base)/n
def text(p):return p.read_text(encoding='utf-8-sig',errors='replace')
def sanitize(s):
    s=re.sub(r'cfsk_[A-Za-z0-9_]+','[REDACTED_CASHFREE_SECRET]',s)
    s=re.sub(r'-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----','[REDACTED_PRIVATE_KEY]',s)
    return s
allfiles=list(files())
hashes={str(p.relative_to(ROOT)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest() for p in allfiles if not secret_file(p)}
(OUT/'SOURCE_HASHES.json').write_text(json.dumps(hashes,indent=2),encoding='utf-8')
tree=['# Source and evidence file inventory','', 'Dependency folders, .git internals, .wrangler state, dist builds and this output folder are excluded. Environment/credential file contents are never read; their names are shown only.','']
for p in allfiles:
    rel=p.relative_to(ROOT);tree.append(str(rel).replace('\\','/')+(' [contents excluded]' if secret_file(p) else ''))
(OUT/'FOLDER_STRUCTURE.txt').write_text('\n'.join(tree),encoding='utf-8')
db=sqlite3.connect(':memory:');migrations=[]
for p in sorted((ROOT/'migrations').glob('*.sql')):
    sql=text(p);db.executescript(sql)
    migrations.append({'file':str(p.relative_to(ROOT)).replace('\\','/'),'lines':len(sql.splitlines()),'sha256':hashes[str(p.relative_to(ROOT)).replace('\\','/')], 'summary':re.sub(r'\s+',' ',sql[:200])})
schema=[];tables=[]
for typ in ['table','index','trigger','view']:
    for name,sql in db.execute('SELECT name,sql FROM sqlite_master WHERE type=? AND sql IS NOT NULL AND name NOT LIKE \'sqlite_%\' ORDER BY name',(typ,)):
        schema.append({'type':typ,'name':name,'sql':sql})
        if typ=='table':
            tables.append({'name':name,'columns':[{'name':r[1],'type':r[2],'notnull':bool(r[3]),'default':r[4],'pk_position':r[5]} for r in db.execute(f'PRAGMA table_info("{name}")')], 'foreign_keys':[{'table':r[2],'from':r[3],'to':r[4],'update':r[5],'delete':r[6],'group':r[0]} for r in db.execute(f'PRAGMA foreign_key_list("{name}")')],'sql':sql})
(OUT/'DERIVED_SCHEMA.sql').write_text('-- Derived locally by applying migrations 0001-0021 to in-memory SQLite; not a production export.\n\n'+'\n\n'.join(x['sql']+';' for x in schema),encoding='utf-8')
routes=[];functions=[];queries=[];tests=[];envkeys=[];imports=[]
for p in allfiles:
    rel=str(p.relative_to(ROOT)).replace('\\','/')
    if secret_file(p):
        envkeys.append({'file':rel,'contents':'not inspected'});continue
    if p.suffix not in {'.ts','.tsx','.mjs','.sql','.md','.toml','.json','.yml','.txt'}:continue
    if p.stat().st_size>2_000_000:continue
    s=text(p)
    if rel.startswith('apps/') and p.suffix in {'.ts','.tsx'}:
        for m in re.finditer(r'\b(app|management)\.(get|post|put|patch|delete|use)\(\s*[\'\"]([^\'\"]+)',s):
            routes.append({'file':rel,'line':s.count('\n',0,m.start())+1,'method':m[2].upper(),'path':m[3]})
        for m in re.finditer(r'(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(|(?:export\s+)?class\s+(\w+)|export\s+const\s+(\w+)\s*=',s):
            functions.append({'file':rel,'line':s.count('\n',0,m.start())+1,'name':next(g for g in m.groups() if g)})
        for m in re.finditer(r'\.prepare\(\s*([\'\"`])([\s\S]*?)\1\s*\)',s):
            queries.append({'file':rel,'line':s.count('\n',0,m.start())+1,'sql':m[2]})
        for m in re.finditer(r'import[\s\S]*?from\s*[\'\"]([^\'\"]+)[\'\"]',s):
            if m[1].startswith('.'):imports.append({'file':rel,'imports':m[1]})
    if rel.startswith('apps/api/test/') and p.suffix=='.ts':
        for m in re.finditer(r'\b(?:it|test)(?:\.skipIf\([^\n]*?\))?\(\s*([\'\"])(.*?)\1',s):tests.append({'file':rel,'line':s.count('\n',0,m.start())+1,'name':m[2]})
reports=[]
for p in allfiles:
    rel=str(p.relative_to(ROOT)).replace('\\','/')
    if not rel.startswith(('docs/','security-audit/')) or p.suffix not in {'.md','.json','.txt'}:continue
    if 'cashfree-reference/' in rel:continue
    s=sanitize(text(p));lines=s.splitlines()
    matches=[(i+1,l[:500]) for i,l in enumerate(lines) if re.search(r'\b(pass(?:ed)?|fail(?:ed)?|skip(?:ped)?|untested|not tested|not verified|unverified|WARN|NOT IMPLEMENTED)\b',l,re.I)]
    reports.append({'file':rel,'lines':len(lines),'evidence_lines':matches})
data={'date':'2026-10-26','scope':'local source audit; no production queries or deployments','files':list(hashes),'tables':tables,'schema_objects':schema,'migrations':migrations,'routes':routes,'functions':functions,'queries':queries,'tests':tests,'reports':reports,'imports':imports,'environment_files':envkeys,'integrity':db.execute('PRAGMA integrity_check').fetchone()[0],'foreign_key_violations':list(db.execute('PRAGMA foreign_key_check')),'fresh_settings':list(db.execute('SELECT key,value_json FROM settings ORDER BY key')),'fresh_plans':list(db.execute('SELECT id,name,price_minor,duration_days,access_mode,credit_limit,active,archived_at FROM plans ORDER BY price_minor'))}
(OUT/'AUDIT_INVENTORY.json').write_text(sanitize(json.dumps(data,ensure_ascii=False,indent=2)),encoding='utf-8')
print(json.dumps({'files':len(hashes),'tables':len(tables),'schema_objects':len(schema),'routes_including_middleware':len(routes),'functions':len(functions),'queries':len(queries),'test_cases_detected':len(tests),'report_files':len(reports),'schema_integrity':data['integrity'],'fk_violations':len(data['foreign_key_violations'])}))
