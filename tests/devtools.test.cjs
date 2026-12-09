'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {canInspect,toggleDevTools,watchProtection}=require('../engines/chromium/devtools.cjs');
function fixture(url='https://example.org/'){
  const calls=[],dbg=new EventEmitter();
  let attached=true,opened=false,destroyed=false;
  dbg.isAttached=()=>attached;
  const wc={id:1,debugger:dbg,isDestroyed:()=>destroyed,getURL:()=>url,
    isDevToolsOpened:()=>opened,openDevTools:o=>{calls.push(['open',o]);opened=true;},
    closeDevTools:()=>{calls.push(['close']);opened=false;},
    inspectElement:(x,y)=>calls.push(['inspect',x,y])};
  const tab={contents:wc,networkGate:true,setupFailed:false,protectionPhase:'ready'},group={live:true,tabs:new Map([[1,tab]])};
  return {tab,group,wc,calls,lose(){attached=false;dbg.emit('detach');},destroy(){destroyed=true;}};
}
test('only live protected web targets can open native detached developer tools',()=>{
  const {tab,group,calls}=fixture();
  assert.equal(canInspect(tab,group),true);
  assert.equal(toggleDevTools(tab,group),true);
  assert.equal(calls[0][1].mode,'detach');
  assert.equal(toggleDevTools(tab,group,{inspect:{x:4,y:9}}),true);
  assert.deepEqual(calls.at(-1),['inspect',4,9]);
  assert.equal(toggleDevTools(tab,group,{inspect:{x:-1,y:9}}),false);
  assert.equal(toggleDevTools(tab,group),true);
  assert.deepEqual(calls.at(-1),['close']);
  for(const url of ['privacy-ui://shell/index.html','about:blank','file:///tmp/test.html']){
    const f=fixture(url);assert.equal(toggleDevTools(f.tab,f.group),false);assert.equal(f.calls.length,0);
  }
  tab.networkGate=false;assert.equal(toggleDevTools(tab,group),false);
});
test('unexpected internal debugger loss marks the tab fail-closed exactly once',()=>{
  const f=fixture();let lost=0;
  watchProtection(f.tab,f.group,t=>{assert.equal(t.setupFailed,true);assert.equal(t.networkGate,false);assert.equal(t.protectionPhase,'detached');lost++;});
  f.lose();f.lose();assert.equal(lost,1);assert.equal(toggleDevTools(f.tab,f.group),false);
});
test('normal tab closing and old identity do not trigger recovery',()=>{
  for(const change of [f=>{f.tab.closing=true;},f=>{f.group.live=false;},f=>{f.group.tabs.clear();},f=>f.destroy()]){
    const f=fixture();let lost=0;watchProtection(f.tab,f.group,()=>lost++);
    change(f);f.lose();assert.equal(lost,0);
  }
});
test('opening tools never succeeds if the internal debugger detaches during open',()=>{
  const f=fixture();watchProtection(f.tab,f.group,()=>{});
  f.wc.openDevTools=()=>f.lose();
  assert.equal(toggleDevTools(f.tab,f.group),false);
  assert.equal(f.tab.networkGate,false);
});
