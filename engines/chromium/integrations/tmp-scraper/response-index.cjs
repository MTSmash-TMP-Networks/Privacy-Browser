'use strict';
// Ephemeral, bounded image-request identifiers, only during an explicitly
// started collection. No headers, cookies, bodies, new network requests,
// subframe sessions or non-image request data are retained here.
const {imageURL}=require('./collection.cjs');
const LIMIT=1024,MAX_BYTES=8*1024*1024;
class ResponseIndex{
  constructor(debuggerClient){
    this.debugger=debuggerClient;this.pending=new Map();this.ready=new Map();this.bytes=0;
    this.listener=(_event,method,p,sessionId)=>{
      if(sessionId||!p||typeof p.requestId!=='string'||p.requestId.length>128)return;
      const id=p.requestId;
      if(method==='Network.requestWillBeSent'){
        this.pending.delete(id);
        const url=imageURL(p.request?.url);
        if(p.type!=='Image'||p.request?.method!=='GET'||!url||typeof p.frameId!=='string')return;
        if(this.pending.size>=LIMIT)this.pending.delete(this.pending.keys().next().value);
        this.pending.set(id,{url,frame:p.frameId,received:false});
      }else if(method==='Network.responseReceived'){
        const r=this.pending.get(id);
        if(!r)return;
        if(p.type!=='Image'||p.frameId!==r.frame||imageURL(p.response?.url)!==r.url||!/^image\//i.test(p.response?.mimeType||'')||p.response.status<200||p.response.status>=300){this.pending.delete(id);return;}
        r.received=true;
      }else if(method==='Network.loadingFailed')this.pending.delete(id);
      else if(method==='Network.loadingFinished'){
        const r=this.pending.get(id);this.pending.delete(id);
        if(!r?.received||!Number.isFinite(p.encodedDataLength)||p.encodedDataLength<0||p.encodedDataLength>MAX_BYTES)return;
        if(this.ready.has(r.url)){this.bytes-=this.ready.get(r.url).cost;this.ready.delete(r.url);}
        const cost=r.url.length+r.frame.length+id.length+32;
        while(this.ready.size&&(this.ready.size>=LIMIT||this.bytes+cost>1024*1024)){
          const k=this.ready.keys().next().value;this.bytes-=this.ready.get(k).cost;this.ready.delete(k);
        }
        if(cost>1024*1024)return;
        this.ready.set(r.url,{id,frame:r.frame,cost});this.bytes+=cost;
      }
    };
    this.debugger?.on?.('message',this.listener);
  }
  lookup(url,frame){const r=this.ready.get(url);return r?.frame===frame?r.id:'';}
  clear(){this.pending.clear();this.ready.clear();this.bytes=0;}
  close(){this.debugger?.removeListener?.('message',this.listener);this.clear();}
}
module.exports={ResponseIndex};
