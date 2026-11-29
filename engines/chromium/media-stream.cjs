'use strict';
// Network reads execute in the actual media frame and its Chromium session.
// Each remote object is closed before the operation relinquishes its frame.
async function openStream(url, range) {
  const headers = {};
  if (range) headers.Range='bytes='+range.offset+'-'+(range.offset+range.length-1);
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),30000);
  let response;
  try {
    const get = credentials=>fetch(url,{headers,credentials,signal:controller.signal,cache:'no-store'});
    try {response=await get('include');}
    catch(err){if(new URL(url).origin===location.origin||controller.signal.aborted)throw err;response=await get('omit');}
    if(!response.ok || !response.body)throw Error('http');
    if(range && (response.status!==206 || !(response.headers.get('Content-Range')||'').startsWith('bytes '+range.offset+'-'+(range.offset+range.length-1)+'/')))throw Error('range');
    return {reader:response.body.getReader(),controller,url:response.url,mime:response.headers.get('Content-Type')||'',status:response.status,range:response.headers.get('Content-Range'),encoding:response.headers.get('Content-Encoding'),length:response.headers.get('Content-Length')};
  }catch(e){controller.abort();throw e;}finally{clearTimeout(timeout);}
}
async function nextChunk() {
  const part=this.remaining || (await this.reader.read()).value;
  if(!part || !part.length)return null;
  const bytes=part.subarray(0,192*1024);this.remaining=part.length>bytes.length?part.subarray(bytes.length):null;
  let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(str);
}
function timed(work,signal) {
  signal.throwIfAborted();
  let timer,stop;
  const expiry=new Promise((_,reject)=>{
    stop=()=>reject(Error('cancelled'));signal.addEventListener('abort',stop,{once:true});
    timer=setTimeout(()=>reject(Error('timeout')),45000);
  });
  return Promise.race([work,expiry]).finally(()=>{clearTimeout(timer);signal.removeEventListener('abort',stop);});
}
async function readResource(doc,item,url,range,signal,write,{direct=false,max=Infinity}={}) {
  let objectId, handle, total=0, mime='',finalURL=url,expected,rangeHeader,status,length,encoding;
  const send=(m,p)=>doc.send(m,p,item.sid), x=(m,p)=>timed(send(m,p),signal);
  const emit=async bytes=>{if(!bytes.length)return;total+=bytes.length;if(total>max)throw Error('size');await write(bytes);};
  try {
    const frameId=item.frameId||doc.frame?.id;
    const ctx=await timed(doc.context(frameId,item.sid),signal);
    const identity=await x('Runtime.evaluate',{contextId:ctx,expression:'location.origin',returnByValue:true});
    const scope=identity.result.value;
    if(!scope || scope==='null' || (item.scope && item.scope!==scope))throw Error('unavailable');
    item.scope=scope;
    const opened=await x('Runtime.callFunctionOn',{functionDeclaration:openStream.toString(),executionContextId:ctx,arguments:[{value:url},{value:range||null}],awaitPromise:true});
    if(!opened.exceptionDetails && opened.result?.objectId)objectId=opened.result.objectId;
    if(objectId){
      const meta=await x('Runtime.callFunctionOn',{objectId,functionDeclaration:'function(){return [this.url,this.mime,this.length,this.range,this.status,this.encoding]}',returnByValue:true});
      const vals=meta.result.value; finalURL=vals[0]||url;mime=vals[1]||'';
      [length,rangeHeader,status,encoding]=vals.slice(2);
      if(range)expected=range.length;
      if(direct&&!range&&status===206&&!rangeHeader){
        await x('Runtime.callFunctionOn',{objectId,functionDeclaration:'function(){this.controller.abort();}'});
        await x('Runtime.releaseObject',{objectId});objectId=null;
      }
    }
    const cdnRange=range && item.provider && require('./meta-media.cjs').allowed(url,item.provider);
    if(!objectId && (direct&&!range||cdnRange) && /^https?:/.test(url)){
      let requestURL=url;
      if(cdnRange){
        const base=require('./meta-media.cjs').completeURL(url.split('#')[0]);
        requestURL=base+(base.includes('?')?'&':'?')+'bytestart='+range.offset+'&byteend='+(range.offset+range.length-1);
      }
      const reply=await x('Network.loadNetworkResource',{frameId,url:requestURL,options:{disableCache:true,includeCredentials:true}});
      const res=reply.resource;
      if(!res?.success||!res.stream||res.httpStatusCode>=400)throw Error('unavailable');
      handle=res.stream;
      const headers=Object.fromEntries(Object.entries(res.headers||{}).map(([k,v])=>[k.toLowerCase(),v]));
      mime=headers['content-type']||'';rangeHeader=headers['content-range'];status=res.httpStatusCode;
      length=headers['content-length'];encoding=headers['content-encoding'];
      if(cdnRange){
        const span=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(rangeHeader||'');
        if(!span||Number(span[1])!==range.offset||Number(span[2])!==range.offset+range.length-1||Number(span[3])<=Number(span[2]))throw Error('range');
        expected=range.length;
      }
    }else if(!objectId)throw Error('unavailable');
    if(direct && /^(?:text\/html|application\/(?:json|xhtml\+xml))/i.test(mime))throw Error('unavailable');
    if(direct && !range && status===206){
      const match=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(rangeHeader||'');
      if(!match)throw Error('range');
      const [start,end,size]=match.slice(1).map(Number);
      if(![start,end,size].every(Number.isSafeInteger)||end<start||end>=size)throw Error('range');
      if(start!==0||end!==size-1){
        if(objectId)await x('Runtime.callFunctionOn',{objectId,functionDeclaration:'function(){this.controller.abort();}'});
        if(handle){await x('IO.close',{handle});handle=null;}
        for(let offset=0;offset<size;offset+=1024*1024){
          await readResource(doc,item,url,{offset,length:Math.min(1024*1024,size-offset)},signal,emit);
        }
        return {url:finalURL,total,mime};
      }
    }
    if(expected===undefined && length && /^\d+$/.test(length) && (!encoding||encoding==='identity'))expected=Number(length);
    if(objectId){
      for(;;){
        const part=await x('Runtime.callFunctionOn',{objectId,functionDeclaration:nextChunk.toString(),returnByValue:true,awaitPromise:true});
        if(part.exceptionDetails)throw Error('unavailable');
        if(part.result.value===null)break;
        if(typeof part.result.value!=='string')throw Error('unavailable');
        await emit(Buffer.from(part.result.value,'base64'));
      }
    } else {
      for(;;){const r=await x('IO.read',{handle,size:192*1024});await emit(Buffer.from(r.data,r.base64Encoded?'base64':'utf8'));if(r.eof)break;}
    }
    if(!total || (expected!==undefined && expected!==total))throw Error('incomplete');
    return {url:finalURL,total,mime};
  }finally{
    if(objectId){await send('Runtime.callFunctionOn',{objectId,functionDeclaration:'function(){this.controller.abort();this.reader.cancel().catch(()=>{});}',silent:true}).catch(()=>{});await send('Runtime.releaseObject',{objectId}).catch(()=>{});}
    if(handle)await send('IO.close',{handle}).catch(()=>{});
  }
}
module.exports={readResource};
