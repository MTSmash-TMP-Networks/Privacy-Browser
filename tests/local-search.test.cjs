'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const http=require('node:http');
const {openIndex,tokens,publishURL}=require('../engines/chromium/integrations/tmp-scraper/local-index.cjs');
const {LocalSearch}=require('../engines/chromium/integrations/tmp-scraper/local-search.cjs');
function sample(url='https://public.example.org/article',body='Netzwerk Router Architektur'){
  return {url,text_content:body,html_content:'<html><head><title>Router</title></head><body>Offline</body></html>',image_urls:['https://public.example.org/picture.png','https://public.example.org/picture.png','https://public.example.org/signed.png?token=secret'],video_urls:['https://public.example.org/video.mp4'],image_labels:[{url:'https://public.example.org/picture.png',text:'Blaues Rechenzentrum'}],page_links:[{url:'https://public.example.org/guide',text:'Dokumentation'}]};
}
function temp(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-search-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('local index persists, deduplicates archives and references, and refreshes FTS atomically',t=>{
  const dir=temp(t);let db=openIndex(dir);
  try{
    const p=sample(),a=db.ingest(p,'Netzwerk Router'),b=db.ingest(sample('https://public.example.org/second'),'Zweiter Titel');
    assert.equal(db.stats().pages,2);assert.equal(db.stats().images,2);assert.equal(db.stats().videos,2);
    assert.ok(db.stats().archiveBytes>0&&db.stats().archiveBytes<Buffer.byteLength(p.html_content)*2);
    assert.equal(db.search({query:'Netzwerk Architektur'}).rows.length,2);
    assert.equal(db.search({query:'Rechenzentrum',kind:'image'}).rows.length,2);
    assert.equal(db.search({query:'Dokumentation',kind:'link'}).rows.length,2);
    assert.equal(db.search({query:'secret',kind:'image'}).rows.length,0);
    assert.equal(db.archive(a.id),p.html_content);
    assert.equal(db.ingest({...p,text_content:'Glasfaser',image_urls:[],page_links:[],video_urls:[]},'Glasfaser').id,a.id);
    assert.equal(db.search({query:'Router Architektur'}).rows.length,1);
    assert.equal(db.search({query:'Glasfaser'}).rows[0].id,a.id);
    assert.equal(db.stats().images,1);
    assert.equal(db.search({query:'"'}).rows.length,0);
    db.remove(b.id);assert.equal(db.search({query:'Router'}).rows.length,0);
    db.close();db=openIndex(dir);assert.equal(db.search({query:'Glasfaser'}).rows[0].id,a.id);
    db.remove(a.id);assert.equal(db.stats().archiveBytes,0);
  }finally{db.close();}
});
test('published index only sees explicitly reviewed snippets; recapture revokes publication',t=>{
  const db=openIndex(temp(t));try{
    const a=db.ingest(sample(),'Allowed title'),b=db.ingest(sample('http://192.168.1.1/private','PRIVATE_ONLY'),'Private');
    assert.equal(db.search({},true).rows.length,0);
    assert.throws(()=>db.publish(b.id,db.detail(b.id).updated),/publication/);
    const old=db.detail(a.id).updated;assert.equal(db.publish(a.id,old),true);
    assert.equal(db.search({query:'PRIVATE_ONLY'},true).rows.length,0);
    assert.equal(db.search({query:'Allowed'},true).rows.length,1);
    db.ingest(sample(undefined,'Changed private text'),'Changed');
    assert.equal(db.search({},true).rows.length,0);
    assert.throws(()=>db.publish(a.id,old),/publication/);
    assert.ok(!publishURL('https://127.0.0.1/'));assert.ok(!publishURL('https://foo.local/'));assert.ok(!publishURL('https://example.org/a?x=1'));
    assert.equal(tokens('https://abc.de/foo-bar'),'"https"* AND "abc"* AND "de" AND "foo"* AND "bar"*');
  }finally{db.close();}
});
function get(raw,options={}){
  return new Promise((resolve,reject)=>{const req=http.request(raw,{method:options.method||'GET',headers:options.headers||{},agent:false},res=>{const parts=[];res.on('data',x=>parts.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts).toString()}));});req.setTimeout(4000,()=>req.destroy(Error('timeout')));req.on('error',reject);req.end();});
}
test('real worker and HTTP service only expose curated results, require the link, and stop on request',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pb-search-worker-')),local=new LocalSearch(dir);
  try{
    const a=await local.request('ingest',{payload:sample('https://public.example.org/article','PUBLIC_SNIPPET'),title:'<script>unsafe</script>'});
    await local.request('ingest',{payload:sample('https://public.example.org/private','PRIVATE_ONLY'),title:'Private'});
    const row=await local.request('detail',a.id);
    await local.request('publish',{id:a.id,updated:row.updated});
    const address=await local.request('start',{host:'127.0.0.1',port:0});
    assert.ok(address.startsWith('http://127.0.0.1:'));
    const res=await get(address);assert.equal(res.status,200);assert.ok(res.body.includes('PUBLIC_SNIPPET'));assert.ok(!res.body.includes('PRIVATE_ONLY'));assert.ok(!res.body.includes('<script>unsafe</script>'));assert.equal(res.headers['referrer-policy'],'no-referrer');
    const api=await get(address+'api/search?q=PRIVATE_ONLY');assert.equal(JSON.parse(api.body).rows.length,0);
    assert.equal((await get(new URL('/',address))).status,404);
    assert.equal((await get(address,{method:'POST'})).status,403);
    assert.equal((await get(address,{headers:{Host:'untrusted.example'}})).status,403);
    const file=path.join(dir,'archive.html');await local.request('archive',{id:a.id,file});
    assert.ok(fs.readFileSync(file,'utf8').includes('Content-Security-Policy'));
    await local.request('unpublish',a.id);assert.ok(!(await get(address)).body.includes('PUBLIC_SNIPPET'));
    await local.request('stop');assert.equal((await local.request('stats')).share,'');
    await assert.rejects(get(address));
  }finally{await local.close();fs.rmSync(dir,{recursive:true,force:true});}
});
