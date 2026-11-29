'use strict';
const {parentPort,workerData}=require('node:worker_threads');
function resolve(raw,base){
  if(typeof raw!=='string'||!raw||raw.length>8192)throw Error('format');
  const u=new URL(raw,base); if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('format');
  return u.href;
}
function resource(entry,base){
  const source={url:resolve(entry.resolvedUri||entry.uri,base)};
  if(entry.byterange){
    const {offset,length}=entry.byterange;
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<1||!Number.isSafeInteger(offset+length))throw Error('range');
    source.range={offset,length};
  }
  return source;
}
function parse(text,url,kind){
  const {hls,dash}=require('./vendor/playlists.cjs');
  if(text.length>2*1024*1024 || /<!DOCTYPE|<!ENTITY/i.test(text))throw Error('format');
  let model;
  if(kind==='dash'){
    if(!/<(?:\w+:)?MPD\b/i.test(text))throw Error('format');
    if(/<(?:\w+:)?ContentProtection\b/i.test(text))throw Error('protected');
    model=dash(text,{manifestUri:url});
  }else{
    if(!text.trimStart().startsWith('#EXTM3U'))throw Error('format');
    if(/^#EXT-X-(?:SESSION-)?KEY:.*(?:METHOD=SAMPLE|KEYFORMAT="(?!identity"))/mi.test(text))throw Error('protected');
    const parser=new hls();parser.push(text);parser.end();model=parser.manifest;
  }
  function pack(list){
    if(list.contentProtection)throw Error('protected');
    let segments=list.segments||[];
    // DASH SegmentBase indexes point into a complete independently addressable track file.
    if(!segments.length && list.sidx)segments=[{uri:list.sidx.resolvedUri||list.sidx.uri}];
    if(!segments.length||segments.length>25000)throw Error('format');
    return {ended:list.endList!==false && (kind==='dash'||!!list.endList),target:Number(list.targetDuration)||5,
      segments:segments.map((s,i)=>{
        if(s.gap)throw Error('gap');
        const seq=(list.mediaSequence||0)+i;
        let key=null;
        if(s.key && s.key.method!=='NONE'){
          if(s.key.method!=='AES-128'||(s.key.keyFormat && s.key.keyFormat!=='identity'))throw Error('protected');
          const iv=s.key.iv?Array.from(s.key.iv,x=>(x>>>0).toString(16).padStart(8,'0')).join(''):BigInt(seq).toString(16).padStart(32,'0');
          if(!/^[a-f0-9]{32}$/i.test(iv)||s.map&&!s.key.iv)throw Error('format');
          key={url:resolve(s.key.uri,url),iv};
        }
        return {...resource(s,url),map:s.map?resource(s.map,url):null,key,seq,discontinuity:!!s.discontinuity};
      })};
  }
  if(!model.playlists?.length)return {tracks:[pack(model)]};
  const pick=rows=>[...rows].sort((a,b)=>(b.attributes?.BANDWIDTH||0)-(a.attributes?.BANDWIDTH||0))[0];
  const video=pick(model.playlists);
  const groups=model.mediaGroups?.AUDIO||{}, family=groups[video.attributes?.AUDIO]||Object.values(groups)[0]||{};
  const audios=Object.values(family), audio=audios.find(a=>a.default)||audios[0];
  if(kind==='hls'){
    const urls=[resolve(video.uri,url)];if(audio?.uri)urls.push(resolve(audio.uri,url));return {urls};
  }
  const tracks=[pack(video)];
  if(audio?.playlists?.length)tracks.push(pack(pick(audio.playlists)));
  return {tracks};
}
async function mux({input,audio,output,format,requireAudio,duration}) {
  const mb=require('./vendor/mediabunny.cjs');
  const formats=[mb.MP4,mb.MPEG_TS,mb.WEBM,mb.MATROSKA,mb.ADTS,mb.OGG].filter(Boolean);
  const open=p=>new mb.Input({formats,source:new mb.FilePathSource(p)});
  const src=open(input);let snd,out;
  try{
    snd=audio?open(audio):src;
    const v=await src.getPrimaryVideoTrack(),a=await snd.getPrimaryAudioTrack();
    if(!v || ((audio||requireAudio)&&!a))throw Error('codec');
    out=new mb.Output({format:format==='webm'?new mb.WebMOutputFormat():new mb.Mp4OutputFormat({fastStart:false}),target:new mb.FilePathTarget(output)});
    const jobs=[];
    for(const [track,video] of [[v,true],[a,false]])if(track){
      const codec=await track.getCodec();if(!codec)throw Error('codec');
      const source=video?new mb.EncodedVideoPacketSource(codec):new mb.EncodedAudioPacketSource(codec);
      if(video)out.addVideoTrack(source,{rotation:await track.getRotation()});else out.addAudioTrack(source);
      const config=await track.getDecoderConfig();
      jobs.push(async()=>{
        let first=true,earliest=Infinity,latest=-Infinity;
        for await(const packet of new mb.EncodedPacketSink(track).packets()){
          if(duration&&video){earliest=Math.min(earliest,packet.timestamp);latest=Math.max(latest,packet.timestamp+packet.duration);}
          await source.add(packet,first&&config?{decoderConfig:config}:undefined);first=false;
        }
        if(first||(duration&&video&&latest-earliest<duration-Math.max(.5,Math.min(3,duration*.04))))throw Error('incomplete');
        source.close();
      });
    }
    await out.start();await Promise.all(jobs.map(job=>job()));await out.finalize();
  }catch(e){if(out && out.state!=='finalized')await out.cancel().catch(()=>{});throw e;}
  finally{src.dispose();if(snd&&snd!==src)snd.dispose();}
}
if(parentPort){
  Promise.resolve().then(()=>workerData.task==='parse'?parse(workerData.text,workerData.url,workerData.kind):mux(workerData))
    .then(value=>parentPort.postMessage({ok:true,value}),e=>parentPort.postMessage({ok:false,code:['protected','range','gap','codec','incomplete'].includes(e.message)?e.message:'format'}));
}else module.exports={parse,mux};
