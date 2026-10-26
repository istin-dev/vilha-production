import {createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function encrypt(bytes,key){
 if(key.length!==32)throw new Error('A 32-byte backup key is required');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),body=Buffer.concat([cipher.update(bytes),cipher.final()]);
 return Buffer.concat([Buffer.from('VILHA01'),iv,cipher.getAuthTag(),body]);
}
export function decrypt(bytes,key){
 if(key.length!==32||bytes.subarray(0,7).toString()!=='VILHA01')throw new Error('Invalid backup or key');
 const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(7,19));decipher.setAuthTag(bytes.subarray(19,35));
 return Buffer.concat([decipher.update(bytes.subarray(35)),decipher.final()]);
}
export const identifier=name=>'"'+name.replaceAll('"','""')+'"';
export function tables(db){return db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all().map(r=>r.name);}
function encoded(value){return value instanceof Uint8Array?{blobSha256:digest(value),bytes:value.length}:typeof value==='bigint'?{integer:value.toString()}:value;}
export function fingerprints(db){
 const result={};
 for(const name of tables(db)){
  const columns=db.prepare(`PRAGMA table_info(${identifier(name)})`).all(),pk=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>identifier(c.name));
  const statement=db.prepare(`SELECT * FROM ${identifier(name)} ORDER BY ${pk.length?pk.join(','):columns.map(c=>identifier(c.name)).join(',')}`);statement.setReadBigInts(true);
  const hash=createHash('sha256');let rows=0,blobBytes=0;
  for(const row of statement.iterate()){
   const values=columns.map(c=>row[c.name]);for(const value of values)if(value instanceof Uint8Array)blobBytes+=value.length;
   hash.update(JSON.stringify(values.map(encoded))+'\n');rows++;
  }
  result[name]={rows,blobBytes,sha256:hash.digest('hex')};
 }
 return result;
}
export function fingerprintRemoteRows(columns,rows){
 const hash=createHash('sha256');let blobBytes=0;
 for(const row of rows){const values=columns.map(c=>{
  const value=row[c.name];if(value===null)return null;
  if(c.type.toUpperCase()==='BLOB'){if(!Array.isArray(value))throw new Error('Unexpected D1 BLOB encoding');const bytes=new Uint8Array(value);blobBytes+=bytes.length;return bytes;}
  return c.type.toUpperCase()==='INTEGER'&&typeof value==='number'?BigInt(value):value;
 });hash.update(JSON.stringify(values.map(encoded))+'\n');}
 return {rows:rows.length,blobBytes,sha256:hash.digest('hex')};
}
export function restore(sql){
 const db=new DatabaseSync(':memory:');
 try{db.exec('PRAGMA foreign_keys=OFF;');db.exec(sql);db.exec('PRAGMA foreign_keys=ON;');
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').all().length)throw new Error('Restored database integrity check failed');
  return db;
 }catch(error){db.close();throw error;}
}
function literal(v){
 if(v===null)return 'NULL';if(v instanceof Uint8Array)return "X'"+Buffer.from(v).toString('hex')+"'";
 if(typeof v==='bigint'||typeof v==='number')return String(v);return "'"+String(v).replaceAll("'","''")+"'";
}
/** Trigger-safe import; split large BLOBs to remain below D1's SQL text limit. */
export function recoverySql(db){
 const names=tables(db),pending=new Set(names),order=[];
 while(pending.size){let changed=false;for(const name of pending){const deps=db.prepare(`PRAGMA foreign_key_list(${identifier(name)})`).all().map(f=>f.table).filter(t=>t!==name);if(deps.every(t=>!pending.has(t))){order.push(name);pending.delete(name);changed=true;}}if(!changed)throw new Error('Cyclic schema requires a reviewed recovery plan');}
 const sql=['PRAGMA defer_foreign_keys=ON;'];
 for(const name of names)sql.push(db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name=?").get(name).sql+';');
 for(const name of order){
  const cols=db.prepare(`PRAGMA table_info(${identifier(name)})`).all(),pk=cols.filter(c=>c.pk),statement=db.prepare(`SELECT * FROM ${identifier(name)}`);statement.setReadBigInts(true);
  for(const row of statement.iterate()){
   const large=cols.filter(c=>row[c.name] instanceof Uint8Array&&row[c.name].length>16000);
   if(large.length&&!pk.length)throw new Error('Large BLOB table requires a primary key');
   sql.push(`INSERT INTO ${identifier(name)} (${cols.map(c=>identifier(c.name)).join(',')}) VALUES (${cols.map(c=>large.includes(c)?"X''":literal(row[c.name])).join(',')});`);
   for(const col of large){const bytes=row[col.name],where=pk.map(c=>identifier(c.name)+'='+literal(row[c.name])).join(' AND ');
    for(let i=0;i<bytes.length;i+=16000)sql.push(`UPDATE ${identifier(name)} SET ${identifier(col.name)}=CAST(${identifier(col.name)}||${literal(bytes.subarray(i,i+16000))} AS BLOB) WHERE ${where};`);
   }
  }
 }
 for(const obj of db.prepare("SELECT sql FROM sqlite_schema WHERE type IN ('index','trigger','view') AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY CASE type WHEN 'index' THEN 0 WHEN 'view' THEN 1 ELSE 2 END,name").all())sql.push(obj.sql+';');
 sql.push('PRAGMA defer_foreign_keys=OFF;');
 if(sql.some(s=>Buffer.byteLength(s)>90000))throw new Error('A recovery statement exceeds the reviewed D1 limit');
 return sql.join('\n');
}
