'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {Profile,saveLogin}=require('../engines/chromium/profile.cjs');
const {parse}=require('../engines/chromium/media-worker.cjs');
test('encrypted profile handles overlapping processes, lock, wrong passphrase and altered ciphertext',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-vault-'));
  const a=new Profile(dir),b=new Profile(dir),phrase='A unique local QA passphrase';
  t.after(()=>{a.lock();b.lock();fs.rmSync(dir,{recursive:true,force:true});});
  assert.equal(a.exists(),false);await assert.rejects(a.access('short',true));
  await a.access(phrase,true);await b.access(phrase,false);
  a.change(d=>saveLogin(d,'https://example.test','test-person','unit-only-secret'));
  b.change(d=>{d.saveHistory=true;});
  assert.equal(a.read().saveHistory,true);assert.equal(b.read().logins[0].password,'unit-only-secret');
  assert.ok(!fs.readFileSync(a.file).includes(Buffer.from('unit-only-secret')));
  a.lock();b.lock();await assert.rejects(a.access('incorrect-password',false));assert.equal(a.unlocked,false);
  const db=new DatabaseSync(a.file),row=db.prepare('SELECT data FROM profile').get();row.data[15]^=1;
  db.prepare('UPDATE profile SET data=?').run(row.data);db.close();
  await assert.rejects(a.access(phrase,false));
});
test('media manifests accept relative video ranges, reject non-web schemes and rights-managed tracks',()=>{
  const base='https://site.test/path/movie.m3u8';
  const input='#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n#EXT-X-BYTERANGE:8@4\nclip.ts\n#EXT-X-ENDLIST\n';
  const entry=parse(input,base,'hls').tracks[0].segments[0];
  assert.deepEqual(entry.range,{offset:4,length:8});assert.equal(entry.url,'https://site.test/path/clip.ts');
  assert.throws(()=>parse(input.replace('clip.ts','file:///etc/hosts'),base,'hls'));
  assert.throws(()=>parse('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="a"\n',base,'hls'),/protected/);
  assert.throws(()=>parse('<MPD><ContentProtection/></MPD>',base,'dash'),/protected/);
  assert.throws(()=>parse('<!DOCTYPE doc><MPD/>',base,'dash'),/format/);
});

test('homepage settings are backward compatible, encrypted and validated',async t=>{
  const {normalizeHome,readHome}=require('../engines/chromium/homepage.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-home-')),p=new Profile(dir);
  t.after(()=>{p.lock();fs.rmSync(dir,{recursive:true,force:true});});
  const phrase='Local fixture home phrase';
  await p.access(phrase,true);assert.deepEqual(readHome(p.read()),{url:'',auto:false});
  const home=normalizeHome({url:'https://private-fixture.example/start',auto:true});
  p.change(d=>{d.homepage=home;});p.lock();
  assert.ok(!fs.readFileSync(p.file).includes(Buffer.from('private-fixture.example')));
  assert.throws(()=>p.read(),/locked/);await p.access(phrase,false);assert.deepEqual(readHome(p.read()),home);
  for(const url of ['javascript:alert(1)','file:///etc/passwd','https://user:secret@example.test/','privacy-ui://shell/index.html','https://example.test/ bad'])assert.throws(()=>normalizeHome({url,auto:true}),/invalid/);
  assert.deepEqual(normalizeHome({url:'',auto:true}),{url:'',auto:false});
  assert.deepEqual(readHome({homepage:{url:'file:///tmp/a',auto:true}}),{url:'',auto:false});
  assert.throws(()=>normalizeHome({url:'https://example.test/',auto:'yes'}),/invalid/);
});
