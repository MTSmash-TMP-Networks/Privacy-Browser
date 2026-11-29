'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {independentNavigation,startIndependentPopup,cancelIndependentPopup}=require('../engines/chromium/popup-navigation.cjs');
const url='https://docs.example/verify?signature=a%2Fb%253D';
const referrer={url:'https://linux.example/edition?id=326#fragment',policy:'strict-origin-when-cross-origin'};
test('native link destination and referrer policy survive the missing-guest branch',()=>{
  assert.deepEqual(independentNavigation({url,referrer,postBody:null}),{url,options:{httpReferrer:{url:'https://linux.example/edition?id=326',policy:referrer.policy}}});
  assert.deepEqual(independentNavigation({url,referrer:{...referrer,policy:'no-referrer'}}),{url,options:{}});
  assert.deepEqual(independentNavigation({url,referrer:{url:'',policy:'default'}}),{url,options:{}});
  assert.deepEqual(independentNavigation({url,referrer:{url:'https://user:secret@example.org',policy:'default'}}),{url,options:{}});
  assert.equal(independentNavigation({url:'about:blank'}),null);
  for(const x of ['file:///tmp/x','javascript:alert(1)','privacy-ui://shell/index.html','https://a:b@docs.example/'])assert.throws(()=>independentNavigation({url:x}),/invalid-popup-url/);
  assert.throws(()=>independentNavigation({url,postBody:{data:[]}}),/popup-post/);
});
function fixture(){
  let release,alive=true,dead=false,notice=0;
  const calls=[],tab={pending:url,ready:new Promise(r=>release=r),contents:{
    isDestroyed:()=>dead,loadURL:async(...args)=>{calls.push(args);}
  }};
  const host={live:()=>alive,notify:()=>notice++};
  return {tab,host,calls,release,close:()=>dead=true,retire:()=>alive=false,notices:()=>notice};
}
test('fresh popup waits for full initialization and loads exactly once',async()=>{
  const f=fixture(),task=startIndependentPopup(f.tab,{url,referrer},f.host);
  await Promise.resolve();assert.equal(f.calls.length,0);
  f.release();assert.equal(await task,true);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],url);assert.equal(f.tab.independentPopup,null);
});
test('closed, rotated or manually superseded tab cannot start a delayed request',async()=>{
  for(const end of [f=>f.close(),f=>f.retire(),f=>cancelIndependentPopup(f.tab)]){
    const f=fixture(),task=startIndependentPopup(f.tab,{url},f.host);
    end(f);f.release();assert.equal(await task,false);assert.equal(f.calls.length,0);
  }
});
test('absent guest POST fails closed without transmitting or reconstructing body',async()=>{
  const f=fixture(),task=startIndependentPopup(f.tab,{url,postBody:{data:[{type:'rawData',bytes:Buffer.from('fixture=one')}]}},f.host);
  f.release();assert.equal(await task,false);assert.equal(f.calls.length,0);
  assert.deepEqual(f.tab.downloadIssue,{reason:'popup-post'});assert.equal(f.notices(),1);
});
