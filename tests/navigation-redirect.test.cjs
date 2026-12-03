// SPDX-License-Identifier: MIT
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {navigationDetails,inPageDetails}=require('../engines/chromium/navigation-events.cjs');
const {requestOwners}=require('../engines/chromium/network.cjs');
test('native navigation metadata and legacy positional metadata',()=>{
  const url='https://example.test/next';
  for(const args of [[{url,isMainFrame:true,isSameDocument:false}],[{}, {url,isMainFrame:true,isSameDocument:false}],[{},url,false,true]])
    assert.deepEqual(navigationDetails(...args),{url,isMainFrame:true,isSameDocument:false});
  assert.equal(inPageDetails({},url,true).isMainFrame,true);
  assert.equal(inPageDetails({url,isMainFrame:false}).isMainFrame,false);
  assert.equal(navigationDetails({},url).isMainFrame,undefined);
});
test('redirect ownership is exact, bounded, and document scoped',()=>{
  let now=0;
  const tab={contents:{id:1,isDestroyed:()=>false},documentEpoch:2},other={contents:{id:2},documentEpoch:2};
  const group={live:true,tabs:new Map([[1,tab],[2,other]])};
  const owners=requestOwners(group,()=>now);
  const a={id:7,url:'https://example.test/api',resourceType:'xhr',method:'POST',webContentsId:1};
  const b={id:7,url:'https://cdn.example.test/result',resourceType:'xhr',method:'GET'};
  const c={url:a.url,method:'POST',type:'xmlhttprequest',tabId:1,frameId:0,documentUrl:'https://example.test/',top:new URL(a.url),doc:new URL(a.url)};
  owners.rememberResource(a,tab,c);
  assert.equal(owners.tab(b),undefined);
  owners.redirect({...a,statusCode:303,redirectURL:b.url});
  assert.equal(owners.tab(b),tab);
  assert.equal(owners.resourceHop(b).context,c);
  for(const invalid of [{...b,id:8},{...b,url:b.url+'x'},{...b,method:'POST'},{...b,resourceType:'script'},{...b,webContentsId:2}])
    assert.equal(owners.resourceHop(invalid),null);
  owners.rememberResource(b,tab,{...c,url:b.url,method:'GET'});
  assert.equal(owners.resource(b).tab,tab);
  assert.equal(owners.resourceHop(b),null);
  const d={...b,url:'https://example.test/final'};
  owners.redirect({...b,statusCode:307,redirectURL:d.url});
  assert.equal(owners.tab(d),tab);
  tab.documentEpoch++;
  assert.equal(owners.tab(d),undefined);
  tab.documentEpoch--;now=600001;
  assert.equal(owners.tab(d),undefined);
  owners.finish(b);assert.equal(owners.resource(b),null);
});
