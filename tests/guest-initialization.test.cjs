'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {protect}=require('../engines/chromium/guest.cjs');
test('release the first navigation only after the root privacy setup, with no competing page attachment',async()=>{
  const dbg=new EventEmitter(),calls=[];
  let release,entered,opened=0;
  const pending=new Promise(r=>release=r),atSetup=new Promise(r=>entered=r);
  dbg.attach=()=>{};
  dbg.sendCommand=async(method,params,id)=>{
    calls.push({method,params,id});
    if(method==='Target.setAutoAttach'&&!id){entered();await pending;}
  };
  const work=protect({debugger:dbg,isDestroyed:()=>false},{cores:4},[],()=>{},()=>opened++);
  await atSetup;
  assert.equal(opened,0);
  const filter=calls.find(x=>x.method==='Target.setAutoAttach').params.filter;
  assert.ok(filter.some(x=>x.type==='page'&&x.exclude===true));
  assert.ok(calls.some(x=>x.method==='Network.setCookieControls'&&!x.id));
  assert.ok(calls.some(x=>x.method==='Page.addScriptToEvaluateOnNewDocument'&&!x.id));
  release();await work;assert.equal(opened,1);
  // A late page event is released/detached, not initialized or closed.
  dbg.emit('message',{},'Target.attachedToTarget',{sessionId:'late',targetInfo:{type:'page',targetId:'popup'}});
  await new Promise(r=>setImmediate(r));
  assert.ok(calls.some(x=>x.method==='Runtime.runIfWaitingForDebugger'&&x.id==='late'));
  assert.ok(calls.some(x=>x.method==='Target.detachFromTarget'&&x.params.sessionId==='late'));
  assert.ok(!calls.some(x=>x.method==='Target.closeTarget'||x.id==='late'&&x.method==='Network.enable'));
});
