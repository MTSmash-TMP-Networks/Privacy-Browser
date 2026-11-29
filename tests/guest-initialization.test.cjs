'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {protect}=require('../engines/chromium/guest.cjs');

test('native popup network gate waits for cookie controls, not a Page command which depends on navigation',async()=>{
  const dbg=new EventEmitter(),calls=[];
  let cookieDone,atCookie,opened=0;
  const cookie=new Promise(r=>cookieDone=r),entered=new Promise(r=>atCookie=r);
  let releaseNavigation;
  const navigation=new Promise(r=>releaseNavigation=r);
  dbg.attach=()=>{};
  dbg.sendCommand=async(method,params,id)=>{
    calls.push({method,params,id});
    if(method==='Network.setCookieControls'&&!id){atCookie();await cookie;}
    // Model a native popup with its first request blocked in onBeforeRequest.
    if(method==='Page.enable'&&!id)await navigation;
  };
  const work=protect({debugger:dbg,isDestroyed:()=>false},{cores:4},[],()=>{},()=>{
    opened++;releaseNavigation();
  });
  await entered;
  assert.equal(opened,0);
  assert.equal(calls.some(x=>x.method==='Page.enable'),false);
  cookieDone();
  await work;
  assert.equal(opened,1);
  const policy=calls.find(x=>x.method==='Network.setCookieControls').params;
  assert.deepEqual(policy,{enableThirdPartyCookieRestriction:true,disableThirdPartyCookieMetadata:true,disableThirdPartyCookieHeuristics:true});
  assert.ok(calls.some(x=>x.method==='Page.addScriptToEvaluateOnNewDocument'&&!x.id&&x.params.runImmediately));
  assert.ok(calls.some(x=>x.method==='Target.setAutoAttach'&&!x.id&&x.params.waitForDebuggerOnStart&&x.params.flatten));
});

test('network remains closed when root cookie policy cannot be installed',async()=>{
  const dbg=new EventEmitter();let opened=0;
  dbg.attach=()=>{};
  dbg.sendCommand=async method=>{if(method==='Network.setCookieControls')throw Error('policy failed');};
  await assert.rejects(protect({debugger:dbg,isDestroyed:()=>false},{cores:4},[],()=>{},()=>opened++),/policy failed/);
  assert.equal(opened,0);
});

test('related popup and iframe receive the document protection before being resumed',async()=>{
  const dbg=new EventEmitter(),calls=[];
  dbg.attach=()=>{};
  dbg.sendCommand=async(method,params,id)=>{calls.push({method,params,id});};
  await protect({debugger:dbg,isDestroyed:()=>false},{cores:4},[],()=>{},()=>{});
  for(const type of ['page','iframe']){
    dbg.emit('message',{},'Target.attachedToTarget',{sessionId:type,targetInfo:{type,targetId:type}});
  }
  await new Promise(r=>setImmediate(r));
  for(const id of ['page','iframe']){
    const methods=calls.filter(x=>x.id===id).map(x=>x.method);
    assert.ok(methods.includes('Network.setCookieControls'));
    assert.ok(methods.includes('Page.addScriptToEvaluateOnNewDocument'));
    assert.ok(methods.indexOf('Page.addScriptToEvaluateOnNewDocument')<methods.indexOf('Runtime.runIfWaitingForDebugger'));
  }
  assert.ok(!calls.some(x=>x.method==='Target.closeTarget'));
});
