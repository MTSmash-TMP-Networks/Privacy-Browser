'use strict';
const {randomUUID} = require('node:crypto');
const {isIP}=require('node:net');
const {webURL} = require('./network.cjs');
const meta=require('./meta-media.cjs');
const MAX_SOURCE = 8 * 1024 * 1024;
function mediaKind(raw, mime='', fromVideo=false) {
  let path;
  try { path = new URL(raw).pathname.toLowerCase(); } catch { return ''; }
  if (/mpegurl/i.test(mime) || /\.m3u8$/.test(path)) return 'hls';
  if (/dash\+xml/i.test(mime) || /\.mpd$/.test(path)) return 'dash';
  if (/\.(?:m4s|cmfv|cmfa|m4a|aac)$/.test(path) || /^audio\//i.test(mime)) return '';
  if (fromVideo || /^video\//i.test(mime) || /\.(?:mp4|webm|mov|m4v|ogv|mkv|avi|mpeg|mpg|ts)$/.test(path)) return 'file';
  return '';
}
function proposed() {
  const pool=globalThis.__pbVideoElements ||= new Map();
  for(const [id,ref] of pool)if(!ref.deref()?.isConnected)pool.delete(id);
  // Also inspect open shadow roots used by modern custom video players. Bound the walk.
  const videos=[],roots=[document];let walked=0;
  while(roots.length&&videos.length<100&&walked<30000){
    const root=roots.shift();
    for(const v of root.querySelectorAll('video')){videos.push(v);if(videos.length>=100)break;}
    for(const el of root.querySelectorAll('*')){if(++walked>30000)break;if(el.shadowRoot)roots.push(el.shadowRoot);}
  }
  return videos.map(video=>{
    let id=[...pool].find(([,ref])=>ref.deref()===video)?.[0];
    if(!id){id=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');pool.set(id,new WeakRef(video));}
    return {id,sources:[video.currentSrc,video.src,...[...video.querySelectorAll('source')].map(s=>s.src)].filter(Boolean),
      duration:Number.isFinite(video.duration)&&video.duration>0&&video.seekable.length&&video.seekable.start(0)<.05?video.duration:0,
      visible:video.getBoundingClientRect().width>0 && video.getBoundingClientRect().height>0 && video.getBoundingClientRect().right>0 && video.getBoundingClientRect().left<innerWidth && video.getBoundingClientRect().bottom>0 && video.getBoundingClientRect().top<innerHeight,
      playing:!video.paused&&!video.ended&&video.readyState>=2,ready:video.readyState>=2,
      protected:!!video.mediaKeys,recordable:!video.srcObject && typeof video.captureStream==='function'};
  }).sort((a,b)=>Number(b.playing&&b.visible)-Number(a.playing&&a.visible)||Number(b.visible)-Number(a.visible)||Number(b.ready)-Number(a.ready)).slice(0,25);
}
class Documents {
  constructor(contents, onNavigate=()=>{}) {
    this.contents = contents; this.documents = new Map(); this.items = new Map(); this.epoch = 0;
    this.frame = null;this.childSessions=new Set();
    this.frames=new Map();this.metadata=new Map();this.pending=new Map();this.requestFrames=new Map();
    const locationKey=(sid,id)=>JSON.stringify([sid||'',id]);
    contents.debugger.on('message', (_event, method, d, sid) => {
      if(method==='Target.attachedToTarget' && d.targetInfo.type==='iframe')this.childSessions.add(d.sessionId);
      if(method==='Target.detachedFromTarget'){
        this.childSessions.delete(d.sessionId);
        for(const [key,item] of this.items)if(item.sid===d.sessionId)this.items.delete(key);
      }
      if(method==='Page.frameDetached'||method==='Target.detachedFromTarget'){
        for(const [key,f] of this.frames)if(method==='Page.frameDetached'?f.id===d.frameId&&f.sid===sid:f.sid===d.sessionId){
          this.frames.delete(key);this.metadata.delete(key);
          for(const [k,i] of this.items)if(i.frameId===f.id&&i.sid===f.sid)this.items.delete(k);
        }
      }
      if(method==='Page.navigatedWithinDocument'){
        const frame=this.frames.get(locationKey(sid,d.frameId));
        if(frame){
          const changed=meta.service(frame.url)&&meta.permalink(frame.url)!==meta.permalink(d.url);
          frame.url=d.url;
          if(changed){
            for(const [key,i] of this.items)if(i.frameId===frame.id&&i.sid===sid)this.items.delete(key);
            if(!sid&&frame.id===this.frame?.id){this.epoch++;onNavigate();}
          }
        }
      }
      if(method==='Page.frameNavigated' && sid){
        for(const [key,item] of this.items)if(item.sid===sid && item.frameId===d.frame.id)this.items.delete(key);
      }
      if (method === 'Page.frameNavigated' && !sid && !d.frame.parentId) {
        if(this.frame)onNavigate();
        this.frame = d.frame; this.epoch++;
        // A new document invalidates URLs discovered on its predecessor.
        this.items.clear();this.frames.clear();this.metadata.clear();this.pending.clear();this.requestFrames.clear();
      }
      if(method==='Page.frameNavigated'){
        const f={id:d.frame.id,url:d.frame.url,sid};
        const key=locationKey(sid,f.id);this.frames.set(key,f);this.metadata.delete(key);
        for(const [k,i] of this.items)if(i.frameId===f.id&&i.sid===sid)this.items.delete(k);
      }
      const req=locationKey(sid,d.requestId);
      if(method==='Network.requestWillBeSent'&&d.frameId&&meta.service(this.frames.get(locationKey(sid,d.frameId))?.url)){
        if(this.requestFrames.size>=512)this.requestFrames.delete(this.requestFrames.keys().next().value);
        this.requestFrames.set(req,d.frameId);
      }
      if(method==='Network.loadingFailed'){this.pending.delete(req);this.requestFrames.delete(req);}
      if(method==='Network.loadingFinished'){
        const ref=this.pending.get(req);this.pending.delete(req);this.requestFrames.delete(req);
        if(ref && d.encodedDataLength<=meta.MAX_JSON)void this.capture(ref,d.requestId);
      }
      if (method !== 'Network.responseReceived') return;
      if (!sid && d.type === 'Document') {
        if(this.documents.size>64)this.documents.clear();
        this.documents.set(d.loaderId,{id:d.requestId,frameId:d.frameId,origin:webURL(d.response.url)?.origin,ip:!d.response.fromDiskCache&&!d.response.fromServiceWorker&&isIP(d.response.remoteIPAddress||'')?d.response.remoteIPAddress:''});
      }
      if(d.response.status>=400)return;
      const url=d.response.url, mime=d.response.mimeType;
      const frameId=d.frameId||this.requestFrames.get(req);
      const key=locationKey(sid,frameId),frame=this.frames.get(key),provider=meta.service(frame?.url);
      if(provider && ['Fetch','XHR'].includes(d.type)&&meta.metadataURL(url,provider,mime)){
        if(this.pending.size>=40)this.pending.delete(this.pending.keys().next().value);
        this.pending.set(req,{key,frame});
      }
      if ((webURL(url)||/^blob:https?:/.test(url)) && mediaKind(url,mime)) this.add(url,mime,frameId,sid);
    });
  }
  async capture({key,frame},requestId){
    try{
      if(this.frames.get(key)!==frame)return;
      const {body,base64Encoded}=await this.send('Network.getResponseBody',{requestId},frame.sid);
      if(typeof body!=='string'||body.length>meta.MAX_JSON*(base64Encoded?4/3:1))return;
      const rows=meta.extract(meta.jsonRoots(decode(body,base64Encoded)),frame.url);
      if(!rows.length||this.frames.get(key)!==frame)return;
      const sets=this.metadata.get(key)||[];
      const weight=rows.reduce((n,r)=>n+r.sources.reduce((v,s)=>v+(s.manifest||s.url).length,128),0);
      sets.push({rows,weight});
      let sum=sets.reduce((n,s)=>n+s.weight,0);
      while(sets.length>24||sum>8*1024*1024)sum-=sets.shift().weight;
      this.metadata.set(key,sets);
    }catch{}
  }
  send(method,params={},sid) {return sid ? this.contents.debugger.sendCommand(method,params,sid) : this.contents.debugger.sendCommand(method,params);}
  add(url,mime,frameId,sid,fromVideo=false,protectedMedia=false) {
    const kind=mediaKind(url,mime,fromVideo);
    if(!kind || (!webURL(url) && !/^blob:https?:\/\//.test(url)) || url.length>8192) return;
    const key=JSON.stringify([sid||'',frameId||'',url]);
    const known=this.items.get(key);
    if(known){known.protected ||= protectedMedia; return;}
    if(this.items.size >= 150) return;
    this.items.set(key,{id:randomUUID(),kind,url,mime,frameId,sid,protected:protectedMedia});
  }
  serverIP(raw){
    const frame=this.frame,entry=this.documents.get(frame?.loaderId),origin=webURL(raw)?.origin;
    return origin&&entry&&frame&&entry.frameId===frame.id&&entry.origin===origin&&webURL(frame.url)?.origin===origin?entry.ip||'':'';
  }
  async source() {
    const {frameTree}=await this.send('Page.getFrameTree'), frame=frameTree.frame;
    if (!webURL(frame.url)) throw Error('source');
    const epoch=this.epoch, meta=this.documents.get(frame.loaderId);
    let value;
    if(meta && meta.frameId===frame.id) {
      try {const r=await this.send('Network.getResponseBody',{requestId:meta.id});value=decode(r.body,r.base64Encoded);} catch {}
    }
    if(value === undefined) {
      const r=await this.send('Page.getResourceContent',{frameId:frame.id,url:frame.url});
      value=decode(r.content,r.base64Encoded);
    }
    if(this.epoch!==epoch || typeof value!=='string')throw Error('source');
    return {url:frame.url,text:value.slice(0,MAX_SOURCE),truncated:value.length>MAX_SOURCE};
  }
  async context(frameId,sid) {
    return (await this.send('Page.createIsolatedWorld',{frameId,worldName:'privacy-browser-local-tools'},sid)).executionContextId;
  }
  player(row,frameId,sid){
    for(const u of row.sources)this.add(u,'',frameId,sid,true,row.protected);
    if(!row.recordable||this.items.size>=160)return;
    const key='player:'+row.id;
    this.items.set(key,{id:this.items.get(key)?.id||randomUUID(),kind:'record',player:row.id,frameId,sid,
      url:this.contents.getURL(),title:this.contents.getTitle(),protected:row.protected,
      whole:!!(row.duration&&meta.service(this.frames.get(JSON.stringify([sid||'',frameId]))?.url)),duration:row.duration});
  }
  async scan() {
    const epoch=this.epoch;
    const {frameTree}=await this.send('Page.getFrameTree');
    const socialFrames=new Set(),activeSocial=new Set(),socialPlayers=new Set(),lockedFrames=new Set(),scannedPlayers=new Set(),scannedFrames=new Set();
    const tree = async (node,sid) => {
      try {
        const c=await this.context(node.frame.id,sid);
        const {result}=await this.send('Runtime.evaluate',{contextId:c,expression:'('+proposed.toString()+')()',returnByValue:true},sid);
        if(this.epoch!==epoch)return;
        const frame=node.frame,key=JSON.stringify([sid||'',frame.id]);
        // Page.enable and scan can race; the live frame tree is authoritative when no entry exists.
        if(!this.frames.has(key))this.frames.set(key,{id:frame.id,url:frame.url,sid});
        const page=this.frames.get(key)?.url||frame.url,provider=meta.service(page);
        scannedFrames.add(key);
        const players=result.value||[];
        for(const row of players){
          if(provider&&!row.ready&&!row.protected)continue;
          this.player(row,frame.id,sid);scannedPlayers.add(row.id);
        }
        if(provider){
          socialFrames.add(key);
          const response=await this.send('Runtime.evaluate',{contextId:c,expression:'('+meta.pageData.toString()+')()',returnByValue:true},sid);
          if(this.epoch!==epoch||this.frames.get(key)?.url!==page)return;
          const info=response.result.value||{};
          const rows=(this.metadata.get(key)||[]).flatMap(s=>s.rows);
          for(const chunk of info.chunks||[])rows.push(...meta.extract(meta.jsonRoots(chunk),page));
          const slug=meta.permalink(page);
          if(meta.allowed(info.og,provider)&&(!slug||meta.permalink(info.canonical)===slug)){
            const matching=rows.find(r=>r.sources.some(s=>s.url===info.og));
            if(!matching)rows.push({key:rows.find(r=>slug&&r.ids.includes(slug))?.key||slug||info.og,ids:slug?[slug]:[],title:info.title||'',sources:[{kind:'file',url:meta.completeURL(info.og),rank:0}]});
          }
          const visiblePlayers=players.filter(r=>r.visible||r.playing);
          const locked=visiblePlayers.some(r=>r.protected);
          let selected=meta.select(rows,page);
          if(!selected.length){
            const active=players.filter(r=>r.visible&&r.playing);
            const visible=active.length===1?active:visiblePlayers.filter(r=>r.ready);
            // A single direct player on a permalink also works without JSON delivery metadata.
            if(!slug||visible.length===1)selected=visible.flatMap(r=>{
              const url=r.sources.find(u=>meta.allowed(u,provider)&&!/[?&](?:bytestart|byteend)=/i.test(u));
              return url?[{key:r.id,title:info.title||'',sources:[{kind:'file',url,rank:0}],protected:r.protected}]:[];
            });
          }
          for(const r of visiblePlayers)if(r.ready||r.protected)socialPlayers.add(r.id);
          if(locked||selected.some(r=>r.protected))lockedFrames.add(key);
          for(const row of selected.slice(0,30)){
            const k=JSON.stringify(['meta',key,row.key]);
            activeSocial.add(k);
            const prev=this.items.get(k);
            const i=prev||{id:randomUUID(),kind:'meta',frameId:frame.id,sid};
            Object.assign(i,{url:page,provider,sources:row.sources,protected:!!(row.protected||locked),hasAudio:row.hasAudio,duration:row.duration,
              title:provider+' – '+(row.title||((slug?'Reel ':'Video ')+(slug===row.key||!slug?row.key:slug+' · '+row.key))).slice(0,100)});
            this.items.set(k,i);
          }
        }
      } catch {}
      await Promise.all((node.childFrames||[]).map(child=>tree(child,sid)));
    };
    await tree(frameTree);
    for(const sid of this.childSessions){
      try {const child=await this.send('Page.getFrameTree',{},sid);if(this.epoch===epoch)await tree(child.frameTree,sid);}catch{}
    }
    if(this.epoch!==epoch)return [];
    for(const [k,i] of this.items){
      if(i.kind==='meta'&&!activeSocial.has(k))this.items.delete(k);
      if(i.kind==='record'&&scannedFrames.has(JSON.stringify([i.sid||'',i.frameId]))&&!scannedPlayers.has(i.player))this.items.delete(k);
    }
    const all=[...this.items.values()].filter(i=>{
      const scoped=socialFrames.has(JSON.stringify([i.sid||'',i.frameId]));
      // An isolated CDN response or a MediaSource blob can contain only a track fragment.
      if(!scoped)return true;
      if(lockedFrames.has(JSON.stringify([i.sid||'',i.frameId])))i.protected=true;
      return i.kind!=='file'&&(i.kind!=='record'||socialPlayers.has(i.player));
    }).sort((a,b)=>Number(b.kind==='meta')-Number(a.kind==='meta'));
    for(const p of all.filter(i=>i.kind==='record'&&i.protected))for(const i of all)if(i.kind!=='record'&&i.frameId===p.frameId)i.protected=true;
    const manifests=all.some(i=>i.kind==='hls'||i.kind==='dash');
    let unique=new Set();
    return all.filter(i=>!manifests||i.kind!=='file'||!(/\.ts($|\?)|^blob:/.test(i.url)))
      .filter(i=>{const key=i.kind==='meta'?i.id:i.player||i.url;if(unique.has(key))return false;unique.add(key);return true;})
      .map(i=>({id:i.id,kind:i.kind,whole:!!i.whole,protected:i.protected,name:mediaName(i),host:new URL(i.url).hostname||new URL(this.contents.getURL()).hostname}));
  }
  item(id) { return [...this.items.values()].find(i=>i.id===id); }
}
function mediaName(i) {
  if(i.kind==='record'||i.kind==='meta')return i.title||'Video';
  if(i.url.startsWith('blob:'))return 'Video';
  const name=new URL(i.url).pathname.split('/').filter(Boolean).at(-1)||'Video';
  try{return decodeURIComponent(name).slice(0,110);}catch{return name.slice(0,110);}
}
function decode(s,b64){return b64 ? Buffer.from(s,'base64').toString('utf8') : s;}
module.exports = {Documents,mediaKind,mediaName};
