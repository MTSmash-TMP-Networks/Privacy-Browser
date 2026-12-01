// SPDX-License-Identifier: MIT
'use strict';
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {pdfBlob}=require('./pdf-viewer.cjs');

function safeName(raw){
  let name=path.win32.basename(String(raw||'')).replace(/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g,'_').replace(/[. ]+$/,'').trim();
  if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='_'+name;
  if(name.length>180){
    const ext=path.extname(name).slice(0,20);
    name=name.slice(0,180-ext.length)+ext;
  }
  return name||'download';
}
function count(n){return Number.isSafeInteger(n)&&n>=0?n:0;}
function host(raw){
  try{const u=new URL(raw);return (u.protocol==='blob:'?new URL(u.origin).hostname:u.hostname).slice(0,253);}catch{return '';}
}
class FileDownloads{
  constructor({notify=()=>{},reveal=()=>{},clock=()=>performance.now()}={}){
    this.entries=new Map();this.notify=notify;this.reveal=reveal;this.clock=clock;
  }
  active(){return [...this.entries.values()].filter(e=>e.item).length;}
  list(){
    const now=this.clock();
    return [...this.entries.values()].reverse().map(e=>({id:e.id,name:e.name,host:e.host,status:e.status,bytes:e.bytes,total:e.total,
      speed:e.status==='loading'&&now-e.sampleAt<3500?e.speed:0,active:!!e.item,canPause:!!e.item&&e.status==='loading',canResume:!!e.item&&e.resume}));
  }
  track(item,group,wc){
    if(!group?.live||!wc||!group.tabs?.has(wc.id)||this.active()>=24)return false;
    const url=item.getURL();
    if(!/^(?:https?:|blob:https?:)/i.test(url)&&!pdfBlob(group.tabs.get(wc.id),item))return false;
    while(this.entries.size>=100){
      const old=[...this.entries.values()].find(e=>!e.item);
      if(!old)return false;this.entries.delete(old.id);
    }
    const now=this.clock();
    const e={id:randomUUID(),group,item,name:safeName(item.getFilename()),host:host(url),status:'loading',
      bytes:count(item.getReceivedBytes()),total:count(item.getTotalBytes()),speed:0,sampleAt:now,sampleBytes:0,resume:false,savePath:''};
    e.sampleBytes=e.bytes;this.entries.set(e.id,e);
    const present=()=>this.entries.get(e.id)===e&&e.item===item;
    const sample=()=>{
      const n=this.clock(),bytes=count(item.getReceivedBytes()),dt=n-e.sampleAt;
      e.bytes=bytes;e.total=count(item.getTotalBytes());
      if(dt>=250){e.speed=Math.max(0,Math.round((bytes-e.sampleBytes)*1000/dt));e.sampleAt=n;e.sampleBytes=bytes;}
    };
    const sync=state=>{
      if(!present())return;
      try{
        sample();const old=e.status;
        e.status=state==='interrupted'?'interrupted':item.isPaused()?'paused':'loading';
        e.resume=e.status!=='loading'&&item.canResume();
        if(old!==e.status){e.speed=0;this.notify();}
      }catch{ /* Native item can disappear during shutdown. done owns final state. */ }
    };
    item.on('updated',(_event,state)=>sync(state));
    item.once('done',(_event,state)=>{
      if(!present())return;
      try{sample();if(state==='completed'){
        const saved=item.getSavePath();
        if(typeof saved==='string'&&path.isAbsolute(saved))e.savePath=saved;
      }}catch{}
      e.status=state==='completed'?'saved':state==='cancelled'?'cancelled':'error';
      e.item=null;e.speed=0;e.resume=false;this.notify();
    });
    this.notify();return true;
  }
  recordSaved(group,wc,file,bytes){
    if(!group?.live||!wc||!group.tabs?.has(wc.id)||!path.isAbsolute(file)||!Number.isSafeInteger(bytes)||bytes<=0)return false;
    while(this.entries.size>=100){
      const old=[...this.entries.values()].find(e=>!e.item);
      if(!old)return false;this.entries.delete(old.id);
    }
    const id=randomUUID(),now=this.clock();
    this.entries.set(id,{id,group,item:null,name:safeName(path.basename(file)),host:host(wc.getURL()),status:'saved',bytes,total:bytes,speed:0,sampleAt:now,sampleBytes:bytes,resume:false,savePath:file});
    this.notify();return true;
  }
  control(id,action){
    if(typeof id!=='string'||id.length>64||!['pause','resume','cancel','reveal','remove'].includes(action))return false;
    const e=this.entries.get(id);if(!e)return false;
    try{
      if(action==='remove'){
        if(e.item)return false;
        this.entries.delete(id);
      }else if(action==='reveal'){
        if(e.status!=='saved'||!e.savePath||!fs.lstatSync(e.savePath).isFile())return false;
        this.reveal(e.savePath);
      }else{
        if(!e.item||!e.group.live)return false;
        if(action==='pause'){
          if(e.status!=='loading')return false;
          e.item.pause();
          if(e.item){e.status='paused';e.resume=e.item.canResume();e.speed=0;}
        }else if(action==='resume'){
          if(!['paused','interrupted'].includes(e.status)||!e.item.canResume())return false;
          e.status='loading';e.resume=false;e.speed=0;e.sampleAt=this.clock();e.sampleBytes=e.bytes;
          e.item.resume();
        }else e.item.cancel();
      }
      this.notify();return true;
    }catch{return false;}
  }
  clear(){
    for(const [id,e] of this.entries)if(!e.item)this.entries.delete(id);
    this.notify();
  }
  closeGroup(group){
    for(const [id,e] of this.entries)if(e.group===group){
      this.entries.delete(id);
      try{e.item?.cancel();}catch{}
      e.item=null;e.savePath='';
    }
    this.notify();
  }
}
module.exports={FileDownloads,safeName};
