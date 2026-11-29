'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {Worker}=require('node:worker_threads'),{createDecipheriv,randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {readResource}=require('./media-stream.cjs');
const {mediaName}=require('./documents.cjs');
const meta=require('./meta-media.cjs');
function background(data,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const w=new Worker(require.resolve('./media-worker.cjs'),{workerData:data,resourceLimits:{maxOldGenerationSizeMb:192}});
    const stop=()=>finish(false,Error('cancelled'));
    const timer=setTimeout(()=>finish(false,Error('timeout')),data.task==='parse'?8000:15*60*1000);
    let done=false;
    function finish(ok,value){if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',stop);void w.terminate();ok?resolve(value):reject(value);}
    w.on('message',r=>finish(r.ok,r.ok?r.value:Error(r.code)));
    w.on('error',()=>finish(false,Error('format')));w.on('exit',()=>finish(false,Error('format')));
    signal.addEventListener('abort',stop,{once:true});
  });
}
function proposedName(item){
  const raw=mediaName(item).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'').slice(0,110)||'Video';
  if(item.kind==='record')return raw+'.webm';
  if(item.kind!=='file')return raw.replace(/\.(mp4|m3u8|mpd)$/i,'')+'.mp4';
  if(/\.(mp4|webm|mov|m4v|ogv|mkv|avi|mpeg|mpg|ts)$/i.test(raw))return raw;
  const extension={'video/webm':'webm','video/ogg':'ogv','video/quicktime':'mov','video/mp2t':'ts','video/x-matroska':'mkv'}[(item.mime||'').split(';')[0]];
  return raw+'.'+(extension||'mp4');
}
const permittedErrors=new Set(['protected','format','range','gap','codec','incomplete','unavailable','size','timeout','cancelled','space']);
class Downloads {
  constructor(){this.jobs=new Map();}
  list(){return [...this.jobs.values()].map(({id,name,status,bytes,done,total,live,error})=>({id,name,status,bytes,done,total,live,error})).reverse();}
  cancelGroup(group){for(const j of this.jobs.values())if(j.group===group)j.controller?.abort();}
  cancelTab(tab){for(const j of this.jobs.values())if(j.tab===tab)j.controller?.abort();}
  async closeGroup(group){this.cancelGroup(group);await Promise.all([...this.jobs.values()].filter(j=>j.group===group).map(j=>j.promise));for(const [id,j] of this.jobs)if(j.group===group)this.jobs.delete(id);}
  control(id,finish){const j=this.jobs.get(id);if(!j?.controller)return false;if(finish){if(!j.live)return false;j.finish=true;j.wake?.();}else j.controller.abort();return true;}
  start(tab,group,item,dest){
    if(item.protected || !group.live || [...this.jobs.values()].filter(j=>j.controller).length>=3)throw Error('unavailable');
    const job={id:randomUUID(),group,tab,name:path.basename(dest),status:'loading',bytes:0,done:0,total:0,live:false,finish:false,controller:new AbortController()};
    this.jobs.set(job.id,job);
    for(const [id,row] of this.jobs)if(this.jobs.size>40&&!row.controller)this.jobs.delete(id);
    job.promise=this.run(job,item,dest).then(()=>{job.status='saved';},e=>{
      job.error=job.controller.signal.aborted?'cancelled':e.code==='ENOSPC'?'space':permittedErrors.has(e.message)?e.message:'unavailable';
      job.status=job.error==='cancelled'?'cancelled':'error';
    }).finally(()=>{job.controller=null;job.tab=null;});
    return job.id;
  }
  async run(job,item,dest){
    const signal=job.controller.signal, doc=job.tab.docs;
    const dir=await fs.mkdtemp(path.join(path.dirname(dest),'.privacy-video-'));
    const output=path.join(dir,'output');const files=[],states=[];
    const epoch=doc.epoch;
    const read=(url,range,cb,opts)=>{
      if(doc.epoch!==epoch)throw Error('cancelled');
      if(item.provider){
        if(!meta.allowed(url,item.provider))throw Error('format');
        if(!range&&opts?.direct)url=meta.completeURL(url);
      }
      return readResource(doc,item,url,range,signal,cb,opts);
    };
    async function small(url,max){
      const parts=[];const meta=await read(url,null,b=>parts.push(b),{max,direct:!!item.provider});return {bytes:Buffer.concat(parts),url:meta.url};
    }
    async function plan(url,kind,inline,depth=0){
      if(depth>2)throw Error('format');
      const source=inline?{bytes:inline,url}:await small(url,2*1024*1024);
      const parsed=await background({task:'parse',text:source.bytes.toString('utf8'),kind,url:source.url},signal);
      if(!parsed.urls)return parsed.tracks;
      const tracks=[];for(const u of parsed.urls)tracks.push(...await plan(u,kind,null,depth+1));
      if(tracks.length>2)throw Error('format');return tracks;
    }
    async function track(part,state,file){
      const sig=e=>JSON.stringify([e.url,e.range]);
      if(state.seen && part.segments[0].seq>state.last+1)throw Error('gap');
      for(const s of part.segments){
        if(state.seen && s.seq<=state.last)continue;
        if(s.discontinuity && state.seen)throw Error('gap');
        async function save(entry,key){
          let cipher;
          if(key){
            const secret=(await small(key.url,16)).bytes;
            try{if(secret.length!==16)throw Error('protected');cipher=createDecipheriv('aes-128-cbc',secret,Buffer.from(key.iv,'hex'));}
            finally{secret.fill(0);}
          }
          await read(entry.url,entry.range,async b=>{await file.writeFile(cipher?cipher.update(b):b);job.bytes+=b.length;},{direct:!!item.provider&&!entry.range});
          if(cipher)await file.writeFile(cipher.final());
        }
        if(s.map && sig(s.map)!==state.map){
          if(state.map)throw Error('gap');
          await save(s.map,s.key);state.map=sig(s.map);
        }
        await save(s,s.key);
        state.last=s.seq;state.seen=true;job.done++;
      }
    }
    async function adaptive(kind,url,inline){
      let tracks=await plan(url,kind,inline);
      if(!tracks.length||tracks.length>2)throw Error('format');
      job.live=tracks.some(t=>!t.ended);job.total=job.live?0:tracks.reduce((n,t)=>n+t.segments.length,0);
      for(let i=0;i<tracks.length;i++){files.push(await fs.open(path.join(dir,'track'+i),'wx',0o600));states.push({});}
      for(;;){
        for(let i=0;i<tracks.length;i++)await track(tracks[i],states[i],files[i]);
        if(!job.live||job.finish||tracks.every(t=>t.ended))break;
        const interval=Math.min(8000,Math.max(1000,Math.min(...tracks.map(t=>t.target))*500));
        await Promise.race([delay(interval,undefined,{signal}),new Promise(done=>{job.wake=done;})]);job.wake=null;
        if(job.finish)break;
        tracks=await plan(url,kind,inline);if(files.length!==tracks.length)throw Error('format');
      }
      await Promise.all(files.map(f=>f.close()));files.length=0;job.status='mux';
      await background({task:'mux',input:path.join(dir,'track0'),duration:item.duration,requireAudio:item.hasAudio===true,audio:states.length===2?path.join(dir,'track1'):null,output},signal);
    }
    async function social(){
      let last=Error('unavailable');
      for(const candidate of item.sources){
        signal.throwIfAborted();
        try{
          if(candidate.kind==='dash'||candidate.kind==='hls')await adaptive(candidate.kind,candidate.base||candidate.url,candidate.manifest);
          else{
            const file=await fs.open(path.join(dir,'progressive'),'w',0o600);
            try{await read(candidate.url,null,async b=>{await file.writeFile(b);job.bytes+=b.length;},{direct:true});}
            finally{await file.close();}
            job.status='mux';
            await background({task:'mux',input:path.join(dir,'progressive'),output,duration:item.duration,requireAudio:item.hasAudio===true},signal);
          }
          return;
        }catch(e){
          if(signal.aborted||['protected','cancelled','timeout'].includes(e.message)||e.code==='ENOSPC')throw e;
          last=e;
          await Promise.all(files.splice(0).map(f=>f.close()));
          for(const name of ['track0','track1','output','progressive'])await fs.rm(path.join(dir,name),{force:true});
          states.length=0;job.bytes=0;job.done=0;job.total=0;job.live=false;job.status='loading';
        }
      }
      throw last;
    }
    try {
      if(item.kind==='record'){
        job.live=!item.whole;
        const file=await fs.open(path.join(dir,'playback.webm'),'wx',0o600);
        try{await require('./media-record.cjs').recordPlayback(doc,item,job,async chunk=>{await file.writeFile(chunk);job.bytes+=chunk.length;});}
        finally{await file.close();}
        signal.throwIfAborted();if(!job.bytes)throw Error('incomplete');job.status='mux';
        await background({task:'mux',format:'webm',input:path.join(dir,'playback.webm'),duration:item.whole?item.duration:undefined,output},signal);
      }else if(item.kind==='meta'){
        await social();
      }else if(item.kind==='file'){
        const f=await fs.open(output,'wx',0o600);
        try{await read(item.url,null,async b=>{await f.writeFile(b);job.bytes+=b.length;},{direct:true});}finally{await f.close();}
      }else{
        await adaptive(item.kind,item.url);
      }
      signal.throwIfAborted();
      if(doc.epoch!==epoch)throw Error('cancelled');
      await fs.rename(output,dest);
    }finally{
      job.wake=null;await Promise.allSettled(files.map(f=>f.close()));await fs.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100});
    }
  }
}
module.exports={Downloads,proposedName};
