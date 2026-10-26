import {test} from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {encrypt,decrypt,restore,fingerprints,recoverySql} from './backup-lib.mjs';
test('encrypted backups authenticate contents and reject tampering/wrong keys',()=>{
 const key=randomBytes(32),plain=Buffer.from('Private backup bytes'),encrypted=encrypt(plain,key);assert.deepEqual(decrypt(encrypted,key),plain);assert(!encrypted.includes(plain));
 const corrupted=Buffer.from(encrypted);corrupted[40]^=1;assert.throws(()=>decrypt(corrupted,key));assert.throws(()=>decrypt(encrypted,randomBytes(32)));
});
test('recovery keeps large BLOBs, all rows and triggers without replaying data mutations',()=>{
 const db=restore("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE photos(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),data BLOB NOT NULL); CREATE TABLE events(id INTEGER); INSERT INTO users VALUES('owner'); INSERT INTO photos VALUES('photo','owner',zeroblob(300000)); CREATE TRIGGER photo_event AFTER INSERT ON photos BEGIN INSERT INTO events VALUES(1); END;");
 const sql=recoverySql(db);assert(Math.max(...sql.split('\n').map(s=>s.length))<90000);
 const restored=restore(sql);assert.deepEqual(fingerprints(restored),fingerprints(db));assert.equal(restored.prepare('SELECT COUNT(*) n FROM events').get().n,0);assert.equal(restored.prepare('SELECT length(data) n FROM photos').get().n,300000);
 restored.exec("INSERT INTO photos VALUES('new','owner',X'01')");assert.equal(restored.prepare('SELECT COUNT(*) n FROM events').get().n,1);restored.close();db.close();
});
test('invalid relational backups fail recovery validation',()=>{assert.throws(()=>restore("CREATE TABLE users(id INTEGER PRIMARY KEY); CREATE TABLE children(id INTEGER REFERENCES users(id)); INSERT INTO children VALUES(123);"));});
