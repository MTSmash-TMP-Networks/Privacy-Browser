'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {parsePasswords,applyPasswords,importPasswords}=require('../engines/chromium/password-import.cjs');
const {Profile}=require('../engines/chromium/profile.cjs');

test('Firefox CSV handles UTF-8 BOM, CRLF, escaped quotes, multiline and optional metadata',()=>{
  const text='\ufeff"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\r\n'+
    '"https://Example.test/login"," Alice ","p,""ä""\r\nline","","https://example.test","unused","1","2","3"\r\n';
  const p=parsePasswords(text);
  assert.deepEqual(p,{rows:1,invalid:0,entries:[{origin:'https://example.test',username:' Alice ',password:'p,"ä"\r\nline'}]});
});
test('Chrome CSV supports optional note/name, arbitrary column order and empty username',()=>{
  const p=parsePasswords('name,url,username,password,note\nSite,https://example.test:8443/path,,=literal,"note, ignored"\n');
  assert.deepEqual(p.entries,[{origin:'https://example.test:8443',username:'',password:'=literal'}]);
  assert.deepEqual(parsePasswords('password,username,url\np,u,https://example.test\n').entries,[{origin:'https://example.test',username:'u',password:'p'}]);
});
test('invalid rows are counted, but invalid CSV grammar or ambiguous headers abort',()=>{
  const p=parsePasswords('url,username,password\nhttp://example.test,u,p\nandroid://example,u,p\nhttps://u:p@example.test,u,p\nhttps://good.test,u,\nhttps://good.test,u,p,extra\nhttps://ok.test,u,p\n');
  assert.equal(p.invalid,5);assert.equal(p.entries.length,1);
  for(const raw of ['url,username\nhttps://a.test,u','url,username,password,password\n','url,username,password\n"https://a.test,u,p','url,username,password\n"https://a.test"x,u,p','url,username,password\nhttps://a.test,u,pa"ss'])assert.throws(()=>parsePasswords(raw),{message:'csvFormat'});
});
test('duplicate and conflicting passwords do not overwrite existing credentials; origin is exact',()=>{
  const data={logins:[{id:'original',origin:'https://example.test',username:'u',password:'original'}]};
  const p=parsePasswords('url,username,password\nhttps://example.test/path,u,original\nhttps://example.test/other,u,different\nhttps://sub.example.test,u,new\nhttps://sub.example.test,u,new\nhttps://sub.example.test,u,conflict\nhttps://example.test,v,second\n');
  assert.deepEqual(applyPasswords(data,p),{imported:2,duplicates:2,conflicts:2,invalid:0,capacity:0});
  assert.equal(data.logins.find(x=>x.id==='original').password,'original');
  assert.equal(data.logins.length,3);
  assert.equal(applyPasswords(data,p).imported,0);
});
test('capacity is explicit and existing credentials remain untouched',()=>{
  const data={logins:Array.from({length:1500},(_,i)=>({origin:'https://a.test',username:String(i),password:'p'}))};
  assert.deepEqual(applyPasswords(data,parsePasswords('url,username,password\nhttps://a.test,1,p\nhttps://b.test,u,new\n')),{imported:0,duplicates:1,conflicts:0,invalid:0,capacity:1});
});
test('local file selection and confirmation import into encrypted storage only; no secrets in UI result',async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'pb-csv-'));
  const profile=new Profile(path.join(tmp,'vault'));
  const file=path.join(tmp,'export.csv'),secret='synthetic-csv-only-secret';
  await fs.writeFile(file,'url,username,password\nhttps://example.test,u,'+secret+'\n');
  const dialog={showOpenDialog:async()=>({canceled:false,filePaths:[file]}),showMessageBox:async(_w,options)=>{
    assert.ok(!JSON.stringify(options).includes(secret));return {response:0};
  }};
  try{
    await assert.rejects(importPasswords(profile,dialog,null),{message:'locked'});
    await profile.access('local test phrase only',true);
    assert.deepEqual(await importPasswords(profile,dialog,null),{canceled:true});
    assert.equal(profile.read().logins.length,0);
    dialog.showMessageBox=async()=>({response:1});
    const result=await importPasswords(profile,dialog,null);
    assert.equal(result.imported,1);assert.ok(!JSON.stringify(result).includes(secret));
    assert.equal(profile.read().logins[0].password,secret);
    profile.lock();
    assert.ok(!(await fs.readFile(profile.file)).includes(Buffer.from(secret)));
    await profile.access('local test phrase only',false);
    assert.equal(profile.read().logins[0].password,secret);
    assert.equal((await importPasswords(profile,dialog,null)).duplicates,1);
    assert.ok((await fs.readFile(file,'utf8')).includes(secret),'Original export is not altered');
    await fs.writeFile(file,'url,username,password\nhttps://new.test,u,p\n');
    dialog.showMessageBox=async()=>{profile.lock();return {response:1};};
    await assert.rejects(importPasswords(profile,dialog,null),{message:'locked'});
  }finally{profile.lock();await fs.rm(tmp,{recursive:true,force:true});}
});

test('Firefox HTTP authentication realms are not imported as form credentials',()=>{
  const p=parsePasswords('url,username,password,httpRealm\nhttps://a.test,u,p,Restricted\nhttps://b.test,u,p,\n');
  assert.equal(p.invalid,1);assert.equal(p.entries[0].origin,'https://b.test');
});
