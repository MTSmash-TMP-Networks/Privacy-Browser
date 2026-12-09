'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {bundledURL,frontendPolicy}=require('../engines/chromium/devtools-network.cjs');
const root='devtools://devtools/bundled/devtools_app.html?remoteBase=https://chrome-devtools-frontend.appspot.com/serve_file/@fixture/&can_dock=';
const asset='devtools://devtools/bundled/entrypoints/devtools_app/devtools_app.js';
function fixture(){
  const ses={},wc=Object.assign(new EventEmitter(),{id:2,session:ses,isDestroyed:()=>false,getType:()=> 'remote'});
  const contents={id:1,isDestroyed:()=>false,devToolsWebContents:null};
  const tab={contents,devtoolsPending:true,networkGate:true},owner={live:true,ses,tabs:new Map([[1,tab]])};
  const policy=frontendPolicy(owner);
  return {wc,tab,owner,policy,d:(url=root,more={})=>({id:42,url,method:'GET',resourceType:'mainFrame',webContentsId:wc.id,webContents:wc,...more})};
}
test('only canonical bundled resources are eligible, never remote frontend paths',()=>{
  assert.ok(bundledURL(root));assert.ok(bundledURL(asset));
  for(const u of ['https://chrome-devtools-frontend.appspot.com/serve_file/x','devtools://other/bundled/devtools_app.html','devtools://devtools/remote/a.js','devtools://devtools/bundled/../remote/a.js','devtools://devtools/bundled/%2e%2e/remote/a.js','devtools://devtools/bundled/foo%2fbar.js','devtools://devtools/bundled/foo\\bar.js','devtools://user@devtools/bundled/devtools_app.html'])assert.equal(bundledURL(u),null,u);
});
test('native frontend bootstrap binds a pending tab and permits only its bundled requests',()=>{
  const {wc,tab,policy,d}=fixture();
  assert.equal(policy.decision(d(asset,{resourceType:'script'})),false);
  assert.equal(policy.decision(d()),true);
  assert.equal(policy.decision(d(root,{webContents:undefined,webContentsId:undefined}),true),true);
  assert.equal(policy.decision(d(root,{webContents:undefined,webContentsId:undefined})),false);
  assert.equal(policy.decision(d(asset,{id:43,resourceType:'script'})),true);
  assert.equal(policy.decision(d('https://chrome-devtools-frontend.appspot.com/serve_file/x',{id:44,resourceType:'xhr'})),false);
  assert.equal(policy.decision(d('file:///etc/passwd',{id:45})),false);
  assert.equal(policy.decision(d('devtools://devtools/remote/a.js',{id:46,resourceType:'script'})),false);
  assert.equal(policy.decision(d(asset,{method:'POST',id:47,resourceType:'script'})),false);
  tab.contents.devToolsWebContents=wc;tab.devtoolsPending=false;
  assert.equal(policy.decision(d(asset,{id:48,resourceType:'script'})),true);
  tab.contents.devToolsWebContents=null;
  assert.equal(policy.decision(d(asset,{id:49,resourceType:'script'})),false);
  wc.emit('destroyed');
  assert.equal(policy.decision(d()),false);
});
test('page, anonymous, wrong session and non-pending targets cannot claim bootstrap',()=>{
  for(const change of [
    f=>{f.wc.getType=()=> 'browserView';},
    f=>{f.wc.session={};},
    f=>{f.tab.devtoolsPending=false;},
    f=>{f.tab.setupFailed=true;},
    f=>{f.owner.live=false;},
    f=>{f.owner.tabs.set(2,{contents:f.wc});}
  ]){const f=fixture();change(f);assert.equal(f.policy.decision(f.d()),false);}
  const f=fixture();
  assert.equal(f.policy.decision(f.d(root,{webContents:undefined,webContentsId:undefined})),false);
  assert.equal(f.policy.decision(f.d(root,{webContentsId:3})),false);
  assert.equal(f.policy.decision(f.d('https://example.org/',{webContents:undefined,webContentsId:1})),null);
});
