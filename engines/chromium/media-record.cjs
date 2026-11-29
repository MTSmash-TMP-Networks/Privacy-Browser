'use strict';
// Runs in the selected video frame's private JavaScript world. Captures only element playback.
async function beginPlayback(id,whole) {
  const video=globalThis.__pbVideoElements?.get(id)?.deref();
  if(!(video instanceof HTMLVideoElement)||!video.isConnected||video.srcObject||video.mediaKeys||(!whole&&video.ended))throw Error('protected');
  const origin=new URL(video.currentSrc||video.src,location.href).origin;
  if(origin!==location.origin && !video.crossOrigin)throw Error('unavailable');
  if(typeof video.captureStream!=='function'||typeof MediaRecorder!=='function')throw Error('codec');
  let restore=()=>{},monitor,complete=false;
  try{
  if(whole){
    if(!Number.isFinite(video.duration)||video.duration<=0||!video.seekable.length||video.seekable.start(0)>.05)throw Error('unavailable');
    const previous={url:video.currentSrc,time:video.currentTime,paused:video.paused,loop:video.loop,rate:video.playbackRate};
    restore=()=>{
      clearInterval(monitor);
      if(!video.isConnected||previous.url!==video.currentSrc)return;
      video.loop=previous.loop;video.playbackRate=previous.rate;
      if(previous.paused)video.pause();video.currentTime=previous.time;
      if(!previous.paused)void video.play().catch(()=>{});
    };
    video.pause();video.loop=false;video.playbackRate=1;
    if(video.currentTime>.001){
      await new Promise((yes,no)=>{
        const finish=()=>{clearTimeout(timer);video.removeEventListener('seeked',finish);yes();};
        const timer=setTimeout(()=>{video.removeEventListener('seeked',finish);no(Error('unavailable'));},8000);
        video.addEventListener('seeked',finish);video.currentTime=0;
      });
    }
  }
  let playTimer;
  try{await Promise.race([video.play(),new Promise((_,fail)=>{playTimer=setTimeout(()=>fail(Error('unavailable')),12000);})]);}
  finally{clearTimeout(playTimer);}
  if(video.readyState<2)await new Promise((res,rej)=>{
    const timer=setTimeout(()=>{video.removeEventListener('loadeddata',yes);rej(Error('unavailable'));},8000);
    function yes(){clearTimeout(timer);res();}video.addEventListener('loadeddata',yes,{once:true});
  });
  if(video.mediaKeys||video.srcObject)throw Error('protected');
  const stream=video.captureStream(),track=stream.getVideoTracks()[0];
  if(!track||track.readyState!=='live'||track.muted){stream.getTracks().forEach(t=>t.stop());throw Error('unavailable');}
  const mime=['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm'].find(s=>MediaRecorder.isTypeSupported(s));
  if(!mime){stream.getTracks().forEach(t=>t.stop());throw Error('codec');}
  const recorder=new MediaRecorder(stream,{mimeType:mime}), queue=[];
  let stopped=false,failed='',notify,buffered=0,remaining=null;
  const wake=()=>{notify?.();notify=null;};
  function stop(){if(recorder.state!=='inactive')recorder.stop();}
  function fail(){failed='protected';queue.length=0;remaining=null;stop();wake();}
  const ended=()=>{complete=true;stop();};
  if(whole){
    let position=video.currentTime,changed=Date.now();
    monitor=setInterval(()=>{
      const now=video.currentTime;
      if(now+.4<position||Date.now()-changed>25000){failed='incomplete';stop();wake();}
      if(now>position+.02){position=now;changed=Date.now();}
    },1000);
  }
  video.addEventListener('encrypted',fail);video.addEventListener('emptied',fail);video.addEventListener('ended',ended);
  recorder.ondataavailable=e=>{
    if(failed||!e.data.size)return;
    if(video.mediaKeys||video.srcObject){fail();return;}
    if(buffered+e.data.size>24*1024*1024){failed='size';stop();wake();return;}
    queue.push(e.data);buffered+=e.data.size;wake();
  };
  recorder.onerror=()=>{failed='codec';stop();wake();};
  recorder.onstop=()=>{
    if(whole&&!complete&&!failed)failed='incomplete';
    stopped=true;video.removeEventListener('encrypted',fail);video.removeEventListener('emptied',fail);video.removeEventListener('ended',ended);
    stream.getTracks().forEach(t=>t.stop());restore();wake();
  };
  recorder.start(400);
  return {stop, next:async()=>{
    while(!remaining&&!queue.length&&!stopped&&!failed)await new Promise(res=>{notify=res;});
    if(failed)throw Error(failed);
    if(!remaining&&queue.length){const blob=queue.shift();buffered-=blob.size;remaining=new Uint8Array(await blob.arrayBuffer());}
    if(!remaining)return null;
    const bytes=remaining.subarray(0,192*1024);remaining=remaining.length>bytes.length?remaining.subarray(bytes.length):null;
    let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);
  }};
  }catch(error){restore();throw error;}
}
async function recordPlayback(doc,item,job,write){
  const send=(method,params)=>doc.send(method,params,item.sid);
  const ctx=await doc.context(item.frameId,item.sid);
  const start=await send('Runtime.callFunctionOn',{executionContextId:ctx,functionDeclaration:beginPlayback.toString(),arguments:[{value:item.player},{value:!!item.whole}],userGesture:true,awaitPromise:true});
  if(start.exceptionDetails)throw Error(/protected/.test(start.exceptionDetails.exception?.description||'')?'protected':'unavailable');
  const objectId=start.result.objectId;
  if(!objectId)throw Error('unavailable');
  const call=(fn,props={})=>send('Runtime.callFunctionOn',{objectId,functionDeclaration:fn,...props});
  const stop=()=>{void call('function(){this.stop();}').catch(()=>{});};
  const signal=job.controller.signal;job.wake=stop;signal.addEventListener('abort',stop,{once:true});
  try{
    if(job.finish||signal.aborted)stop();
    for(;;){
      signal.throwIfAborted();const part=await call('function(){return this.next();}',{awaitPromise:true,returnByValue:true});
      if(part.exceptionDetails)throw Error(/protected/.test(part.exceptionDetails.exception?.description||'')?'protected':'incomplete');
      if(part.result.value===null)break;
      if(typeof part.result.value!=='string')throw Error('incomplete');
      await write(Buffer.from(part.result.value,'base64'));
    }
  }finally{stop();signal.removeEventListener('abort',stop);job.wake=null;await send('Runtime.releaseObject',{objectId}).catch(()=>{});}
}
module.exports={recordPlayback};
