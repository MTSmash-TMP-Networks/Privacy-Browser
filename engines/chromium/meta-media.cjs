'use strict';
// Read playback descriptions already delivered to a Meta page. No provider API requests.
const {createHash}=require('node:crypto');
const MAX_JSON=8*1024*1024, MAX_MANIFEST=512*1024;
const markers=/video_versions|video_url|dash_manifest|playable_url|browser_native_|videoDelivery|video_delivery|progressive_url|manifest_xml|hls_playlist|contentUrl|sd_src|hd_src|is_drm_|is_encrypted/;
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function hostIn(host,domain){return host===domain||host.endsWith('.'+domain);}
function service(raw){
  if(typeof raw!=='string'||!raw.startsWith('https://'))return '';
  try{
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
    if(hostIn(u.hostname,'instagram.com'))return 'Instagram';
    if(hostIn(u.hostname,'facebook.com'))return 'Facebook';
  }catch{}
  return '';
}
function allowed(raw,provider){
  if(typeof raw!=='string'||raw.length>8192)return false;
  try{
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
    return (provider==='Instagram'?['instagram.com','cdninstagram.com','fbcdn.net']:['facebook.com','fbcdn.net']).some(h=>hostIn(u.hostname,h));
  }catch{return false;}
}
function permalink(raw){
  const provider=service(raw);if(!provider)return '';
  const u=new URL(raw);
  if(provider==='Instagram')return u.pathname.match(/^\/(?:[^/]+\/)?(?:reels?|p|tv)\/([\w-]+)(?:\/|$)/i)?.[1]||'';
  return u.pathname.match(/\/(?:reels?|videos|watch\/live)\/(?:[^/]+\/)?(\d+)(?:\/|$)/i)?.[1]
    ||(/^\/(?:watch\/?|video\.php|story\.php)$/.test(u.pathname)?u.searchParams.get('v')||u.searchParams.get('story_fbid')||'':'');
}
function igNumeric(code){
  if(!/^[\w-]{1,16}$/.test(code))return '';
  let n=0n;for(const c of code)n=(n<<6n)+BigInt(alphabet.indexOf(c));return String(n);
}
function metadataURL(raw,provider,mime=''){
  if(service(raw)!==provider)return false;
  const path=new URL(raw).pathname;
  return /^\/(?:api\/graphql|graphql(?:\/query)?|api\/v1\/(?:media|feed|clips|discover)|ajax\/(?:route-definition|bulk-route-definitions|video|watch|pagelet|navigation|comet_route|relay|bootloader))(?=\/|$)/i.test(path)
    && /json|javascript|text\/plain|octet-stream|multipart\/mixed/i.test(mime);
}
// Remove only playback byte selectors. Retain the exact spelling and order of signed parameters.
function completeURL(raw){
  const q=raw.indexOf('?');if(q<0)return raw;
  const params=raw.slice(q+1).split('&');
  if(!params.some(p=>/^(?:bytestart|byteend)=\d+$/i.test(p)))return raw;
  const rest=params.filter(p=>!/^(?:bytestart|byteend)=\d+$/i.test(p)).join('&');
  return raw.slice(0,q)+(rest?'?'+rest:'');
}
function jsonRoots(text){
  if(typeof text!=='string'||text.length>MAX_JSON||!markers.test(text))return [];
  const strip=s=>s.trim().replace(/^(?:for\s*\(\s*;\s*;\s*\)|while\s*\(\s*1\s*\))\s*;\s*/,'');
  // The Instagram media PK can exceed JavaScript's integer precision before conversion to a shortcode.
  function parse(s){
    const raw=strip(s);
    if(!/"(?:pk|pk_id|id|video_id)"\s*:\s*\d{16,}/.test(raw))return JSON.parse(raw);
    return JSON.parse(raw,(key,v,ctx)=>typeof v==='number'&&!Number.isSafeInteger(v)&&/^(?:pk|pk_id|id|video_id)$/.test(key)?ctx?.source||v:v);
  }
  try{return [parse(text)];}catch{}
  const result=[];
  // GraphQL multipart bodies may contain pretty-printed JSON rather than a single line.
  const boundary=text.match(/^\s*(--[^\r\n]{1,200})\r?\n/);
  if(boundary){
    for(const part of text.split(boundary[1]).slice(1,65)){
      const body=part.match(/\r?\n\r?\n([\s\S]*)$/)?.[1];
      if(body)try{result.push(parse(body));}catch{}
    }
    if(result.length)return result;
  }
  for(const line of text.split('\n',1024)){
    if(!/^[{[(]|^for ?\(/.test(line.trimStart()))continue;
    try{result.push(parse(line));}catch{}
  }
  return result;
}
function sanitizedId(v){return typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?v:typeof v==='number'&&Number.isSafeInteger(v)?String(v):'';}
function fingerprint(s){return createHash('sha256').update(s).digest('hex').slice(0,24);}
function sourceId(s){return s.url||fingerprint(s.manifest);}
function directSources(n,provider,page){
  const sources=[];let locked=n.is_drm_protected===true||n.is_drm_enabled===true||n.is_encrypted===true;
  function add(raw,rank=0,kind='file'){
    if(!allowed(raw,provider)||sources.length>=20)return;
    if(kind==='file'&&/\.mpd(?:[?#]|$)/i.test(raw))kind='dash';
    sources.push({kind,url:kind==='file'?completeURL(raw):raw,rank});
  }
  function manifest(value,base){
    if(typeof value!=='string'||value.length>MAX_MANIFEST)return;
    if(/^\s*%3c/i.test(value)){try{value=decodeURIComponent(value.replace(/\+/g,' '));}catch{return;}}
    if(!/<(?:\w+:)?MPD[\s>]/i.test(value))return;
    if(/<(?:\w+:)?ContentProtection\b/i.test(value)){locked=true;return;}
    sources.push({kind:'dash',manifest:value,base:allowed(base,provider)?base:page,rank:1e7});
  }
  for(const list of [n]){
    if(!list||typeof list!=='object')continue;
    const dashBase=list.dash_manifest_urls?.[0]?.manifest_url;
    for(const key of ['video_dash_manifest','dash_manifest','dash_manifest_xml_string','manifest_xml','manifest_xml_string'])manifest(list[key],dashBase);
    for(const entry of Array.isArray(list.dash_manifests)?list.dash_manifests.slice(0,4):[]){
      manifest(typeof entry==='string'?entry:entry?.manifest_xml||entry?.manifest_xml_string,entry?.manifest_url||dashBase);
      add(entry?.manifest_url,9e6,'dash');
    }
    for(const entry of Array.isArray(list.dash_manifest_urls)?list.dash_manifest_urls.slice(0,4):[])add(entry?.manifest_url,9e6,'dash');
    manifest(list.playable_url_dash,dashBase);
    add(list.playable_url_dash,400,/\.mpd(?:[?#]|$)/i.test(list.playable_url_dash||'')?'dash':'file');
    add(list.dash_manifest_url,9e6,'dash');
    for(const [name,rank] of [['browser_native_hd_url',1280],['playable_url_quality_hd',1280],['hd_src',1280],['browser_native_sd_url',480],['playable_url',480],['sd_src',480],['video_url',720]])add(list[name],rank);
    for(const v of Array.isArray(list.video_versions)?list.video_versions.slice(0,12):[])if(v)add(v.url,Math.min(9000,Number(v.height)||Number(v.width)||480));
    for(const v of Array.isArray(list.hls_playlist_urls)?list.hls_playlist_urls.slice(0,3):[])if(v)add(v.hls_playlist_url,8e6,'hls');
    for(const v of Array.isArray(list.progressive_urls)?list.progressive_urls.slice(0,12):[])if(v)add(v.progressive_url||v.url,/hd/i.test(v.metadata?.quality||v.quality||'')?1280:480);
    add(list.progressive_url,/hd/i.test(list.metadata?.quality||'')?1280:480);
  }
  if(n['@type']==='VideoObject')add(n.contentUrl,600);
  return {sources,locked};
}
function extract(roots,page){
  const provider=service(page);if(!provider)return [];
  const pageId=permalink(page),out=[],stack=roots.map(value=>({value,depth:0,context:null,delivery:false}));
  let count=0,budget=8*1024*1024,decoded=0;
  const deliveryKey=k=>/^(?:videoDelivery|video_delivery|video_dash_info|delivery_response|delivery_result)/i.test(k);
  const skip=new Set(['video_versions','dash_manifests','dash_manifest_urls','progressive_urls','hls_playlist_urls']);
  while(stack.length&&count++<100000&&out.length<120&&budget>0){
    const {value:n,depth,context,delivery}=stack.pop();
    if(!n||typeof n!=='object'||depth>64)continue;
    const slug=sanitizedId(n.shortcode)||sanitizedId(n.code)||permalink(n.permalink_url)||permalink(n.permalink)||permalink(n.url)||permalink(n.embedUrl)||permalink(n.mainEntityOfPage?.['@id']);
    const explicit=sanitizedId(n.video_id)||sanitizedId(n.videoId)||sanitizedId(n.pk_id)||sanitizedId(n.pk);
    const nativeId=explicit||sanitizedId(n.id)?.split('_')[0];
    const candidate=Object.keys(n).some(k=>/^(?:videoDelivery|video_delivery|video_dash|dash_manifest|manifest_xml|playable_url|browser_native_|progressive_url|video_versions|video_url$|hd_src$|sd_src$|is_drm_|is_encrypted$|@type$|hls_playlist_urls)/.test(k));
    const isVideo=/^(?:Video|VideoObject|VideoDeliveryVideo)$/i.test(n.__typename||n['@type']||'');
    // A delivery/result wrapper may have its own opaque ID. Keep it attached to the
    // enclosing video; a new explicit video identity outside delivery starts a new scope.
    const own=slug||explicit||(!delivery&&(isVideo||candidate||nativeId===pageId)?nativeId:'');
    const title=[n.title?.text,n.title,n.name,n.caption?.text].find(t=>typeof t==='string'&&t.trim())||'';
    const hasAudio=typeof n.has_audio==='boolean'?n.has_audio:undefined;
    const seconds=Number(n.video_duration||n.playable_duration_in_ms/1000||n.playable_duration);
    const duration=Number.isFinite(seconds)&&seconds>0&&seconds<86400?seconds:undefined;
    let scope=context;
    if(own){
      const ids=[...new Set([slug,explicit,nativeId].filter(Boolean))];
      // Instagram carousel children share the post shortcode; Facebook recommendations
      // must never inherit the enclosing reel's ID when they have their own video ID.
      if(provider==='Instagram'&&context?.slug)ids.push(context.slug);
      scope={key:nativeId||slug||explicit,ids:[...new Set(ids)],slug:slug||((provider==='Instagram')?context?.slug:''),title:title.trim().slice(0,100),hasAudio,duration};
    }else if(scope){
      scope={...scope,title:scope.title||title.trim().slice(0,100),hasAudio:hasAudio??scope.hasAudio,duration:duration??scope.duration};
    }
    const {sources,locked}=candidate?directSources(n,provider,page):{sources:[],locked:false};
    if(sources.length||locked){
      const key=scope?.key||(sources[0]&&fingerprint(sourceId(sources[0])))||'';
      if(key){out.push({key,ids:scope?.ids||[],title:scope?.title||title.trim().slice(0,100),sources,protected:locked,hasAudio:scope?.hasAudio??hasAudio,duration:scope?.duration??duration});
        for(const s of sources)budget-=(s.manifest||s.url).length;
      }
    }
    for(const [k,v] of Object.entries(n)){
      if(skip.has(k))continue;
      if(v&&typeof v==='object'&&stack.length<100000)stack.push({value:v,depth:depth+1,context:/^(?:recommendations|recommended_videos|related_videos|suggested_videos|next_video)$/i.test(k)?null:scope,delivery:delivery||deliveryKey(k)});
      // Some Relay envelopes contain JSON-encoded payloads, not executable scripts.
      else if(typeof v==='string'&&/^(?:payload|data|result|response|__bbox)$/.test(k)&&decoded+v.length<=MAX_JSON&&markers.test(v)){
        decoded+=v.length;
        for(const value of jsonRoots(v))stack.push({value,depth:depth+1,context:scope,delivery});
      }
    }
  }
  return out;
}
function select(rows,page){
  const id=permalink(page),numeric=service(page)==='Instagram'&&id?igNumeric(id):'';
  const matched=rows.filter(r=>!id||r.ids.includes(id)||(numeric&&r.ids.includes(numeric)));
  const groups=new Map(),aliases=new Map();
  for(const row of matched){
    const shared=row.sources.map(sourceId).map(k=>aliases.get(k)).find(Boolean);
    const key=shared||row.key, existing=groups.get(key);
    const dst=existing||{...row,key,sources:[]};
    dst.protected ||= row.protected;if(row.hasAudio!==undefined)dst.hasAudio=row.hasAudio;
    if(!dst.title)dst.title=row.title;if(!dst.duration)dst.duration=row.duration;
    const seen=new Set(dst.sources.map(sourceId));
    for(const src of row.sources){const k=sourceId(src);if(!seen.has(k)&&dst.sources.length<20){seen.add(k);dst.sources.push(src);aliases.set(k,key);}}
    groups.set(key,dst);
  }
  return [...groups.values()].map(r=>({...r,sources:r.sources.sort((a,b)=>b.rank-a.rank)}));
}
// This function is serialized into a Chromium isolated world. Never evaluate page-supplied script.
function pageData(){
  const chunks=[];let remaining=8*1024*1024;
  const marker=/video_versions|video_url|dash_manifest|playable_url|browser_native_|videoDelivery|video_delivery|progressive_url|manifest_xml|hls_playlist|contentUrl|sd_src|hd_src|is_drm_|is_encrypted/;
  for(const el of document.querySelectorAll('script[type="application/json"],script[type="application/ld+json"],script[data-sjs]')){
    const s=el.textContent;if(s.length>remaining||!marker.test(s))continue;
    chunks.push(s);remaining-=s.length;if(chunks.length>=80)break;
  }
  const meta=name=>document.querySelector('meta[property="'+name+'"]')?.content||'';
  return {chunks,og:meta('og:video:secure_url')||meta('og:video:url')||meta('og:video'),canonical:meta('og:url')||document.querySelector('link[rel="canonical"]')?.href||'',title:meta('og:title')};
}
module.exports={service,allowed,permalink,metadataURL,completeURL,jsonRoots,extract,select,pageData,MAX_JSON};
