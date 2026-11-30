'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {audioOrigins,audioSite,audioChange}=require('../engines/chromium/audio-policy.cjs');
const restrict=require('../engines/chromium/surface.cjs');
test('game audio approval is an exact HTTP(S) origin and cannot change another tab or navigation',()=>{
  const lan='http://192.168.1.20:8765',https='https://game.example';
  assert.deepEqual(audioOrigins(lan+'\n'+https+'\n'+lan),[lan,https]);
  for(const raw of ['http://192.168.1.20:8765/path','https://game.example/','https://a:b@game.example','file:///game','https://*.example','https://game.example?x=1'])assert.throws(()=>audioOrigins(raw));
  let url=lan+'/game';
  const tab={contents:{id:5,isDestroyed:()=>false,getURL:()=>url},scrapeEpoch:3,audioApproved:[]};
  const site=audioSite(tab);assert.deepEqual(site,{tabId:5,epoch:3,origin:lan,enabled:false});
  assert.deepEqual(audioChange(tab,{...site,enabled:true}),[lan]);
  assert.equal(audioChange(tab,{...site,enabled:true,tabId:7}),null);
  assert.equal(audioChange(tab,{...site,enabled:true,origin:https}),null);
  assert.equal(audioChange(tab,{...site,enabled:true,epoch:2}),null);
  tab.audioApproved=[lan,https];assert.deepEqual(audioChange(tab,{...site,enabled:false}),[https]);
  url=https+'/other';assert.equal(audioChange(tab,{...site,enabled:false}),null);
  tab.busy=true;assert.equal(audioSite(tab),null);
});
test('approved origins can use live and offline audio graphs; capture and WebRTC remain blocked',()=>{
  const origin='http://192.168.1.20:8765',other='https://other.example';
  function run(approved,actual){
    const c=vm.createContext({approved,actual});
    vm.runInContext("globalThis.location={origin:actual};for(const k of ['AudioContext','webkitAudioContext','OfflineAudioContext','webkitOfflineAudioContext','RTCPeerConnection','MediaRecorder'])globalThis[k]=function(){};class Devices{getUserMedia(){}getDisplayMedia(){}selectAudioOutput(){}}globalThis.navigator={mediaDevices:new Devices()};("+restrict.toString()+")(approved,4);",c);
    return vm.runInContext("({live:typeof AudioContext,offline:typeof OfflineAudioContext,mic:typeof navigator.mediaDevices.getUserMedia,screen:typeof navigator.mediaDevices.getDisplayMedia,rtc:typeof RTCPeerConnection,recorder:typeof MediaRecorder})",c);
  }
  const enabled=run([origin],origin);assert.equal(enabled.live,'function');assert.equal(enabled.offline,'function');
  for(const k of ['mic','screen','rtc','recorder'])assert.equal(enabled[k],'undefined');
  const blocked=run([origin],other);assert.equal(blocked.live,'undefined');assert.equal(blocked.offline,'undefined');
  const normal=run([],origin);assert.equal(normal.live,'undefined');assert.equal(normal.offline,'undefined');
});
