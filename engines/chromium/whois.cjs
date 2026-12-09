'use strict';
const {isIP,BlockList}=require('node:net');
const {webURL,partition,seal}=require('./network.cjs');
const MAX=1024*1024;
const excluded=new BlockList();
for(const [ip,n] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])excluded.addSubnet(ip,n,'ipv4');
for(const [ip,n] of [['2001:db8::',32],['2001::',23],['2002::',16],['3fff::',20]])excluded.addSubnet(ip,n,'ipv6');
function ipValue(raw){const v=typeof raw==='string'?raw.replace(/^\[|\]$/g,''):'';return isIP(v)?v:'';}
function publicIP(raw){const ip=ipValue(raw),v=isIP(ip);return v===4?!excluded.check(ip,'ipv4'):v===6&&/^[23][0-9a-f]{3}:/i.test(ip)&&!excluded.check(ip,'ipv6');}
function domainName(raw){
  const host=typeof raw==='string'?raw.toLowerCase().replace(/\.$/,''):'';
  return host.length<=253&&!isIP(host)&&host.includes('.')&&!/\.(?:local|localhost|internal|lan|home|test|invalid|example|onion|arpa)$/.test(host)&&host.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))?host:'';
}
function siteInfo(tab,group){
  const u=tab&&!tab.contents.isDestroyed()&&webURL(tab.contents.getURL());
  if(!u||!group?.live||tab.busy||tab.status==='failed')return null;
  const literal=ipValue(u.hostname),observed=ipValue(tab.docs?.serverIP?.(u.href));
  const ip=observed||literal,host=u.hostname;
  const local=!!literal&&!publicIP(literal)||!!ip&&!publicIP(ip)||!literal&&!domainName(host);
  return {host,ip,observed:!!observed,proxy:!!group.route,local,domain:local?'':domainName(host),queryIP:!local&&ip&&publicIP(ip)?ip:''};
}
function endpoint(raw){
  const u=webURL(raw);
  return u?.protocol==='https:'&&domainName(u.hostname)&&!u.port&&!u.search&&!u.hash?u:null;
}
function registry(data,kind,value){
  let best=-1,base=null;
  for(const entry of Array.isArray(data?.services)?data.services:[]){
    if(!Array.isArray(entry)||!Array.isArray(entry[0])||!Array.isArray(entry[1]))continue;
    const url=entry[1].map(endpoint).find(Boolean);if(!url)continue;
    for(const prefix of entry[0]){
      if(typeof prefix!=='string')continue;
      let rank=-1;
      if(kind==='domain'){if(value===prefix||value.endsWith('.'+prefix))rank=prefix.split('.').length;}
      else {try{
        const [addr,bits]=prefix.split('/'),v=isIP(value),n=Number(bits);
        if(isIP(addr)!==v||!Number.isInteger(n)||n<0||n>(v===4?32:128))continue;
        const b=new BlockList(),type=v===4?'ipv4':'ipv6';b.addSubnet(addr,n,type);if(b.check(value,type))rank=n;
      }catch{}}
      if(rank>best&&rank>=0){best=rank;base=url;}
    }
  }
  return base;
}
async function readJSON(response){
  if(response.status===404){await response.body?.cancel().catch(()=>{});return null;}
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('http '+response.status);}
  const reader=response.body?.getReader();if(!reader)throw Error('empty');
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX)throw Error('size');chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function makeLookup(session){
  let current;
  async function lookup(info,grp,valid){
    if(!grp?.live||!valid()||info.local)return null;
    if(!current||current.grp!==grp){
      if(current)void current.ses.closeAllConnections().catch(()=>{});
      const ses=session.fromPartition(partition(),{cache:false}),allowed=new Set();
      seal(ses);
      ses.webRequest.onBeforeRequest({urls:['<all_urls>']},(d,cb)=>cb({cancel:d.method!=='GET'||!allowed.has(d.url)}));
      current={grp,ses,allowed,ready:ses.setProxy(grp.route?{mode:'fixed_servers',proxyRules:grp.route,proxyBypassRules:'<-loopback>'}:{mode:'system'})};
    }
    const selected=current,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    const alive=()=>selected===current&&grp.live&&valid()&&!controller.signal.aborted;
    const check=setInterval(()=>{if(!alive())controller.abort();},200);check.unref?.();
    async function get(url){
      if(!alive())throw Error('cancelled');
      selected.allowed.add(url);
      try{return await readJSON(await selected.ses.fetch(url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/rdap+json, application/json'},signal:controller.signal}));}
      finally{selected.allowed.delete(url);}
    }
    async function query(kind,value){
      if(!value)return {status:'skipped'};
      try{
        const file=kind==='domain'?'dns':isIP(value)===4?'ipv4':'ipv6';
        const data=await get('https://data.iana.org/rdap/'+file+'.json'),base=registry(data,kind,value);
        if(!base)return {status:'unsupported'};
        const labels=value.split('.');
        const candidates=kind==='domain'?[...new Set([value,...labels.slice(0,-1).map((_,i)=>labels.slice(i).join('.')).slice(-7)])]:[value];
        for(const candidate of candidates){
          const url=new URL(base.href.replace(/\/?$/,'/')+kind+'/'+encodeURIComponent(candidate));
          const result=await get(url.href);
          if(result&&typeof result==='object'&&!Array.isArray(result))return {status:'ok',query:candidate,source:url.origin,data:result};
        }
        return {status:'not-found'};
      }catch{return {status:controller.signal.aborted?'timeout':'unavailable'};}
    }
    try{
      await selected.ready;
      const [domain,ip]=await Promise.all([query('domain',domainName(info.domain)),query('ip',publicIP(info.queryIP)?info.queryIP:'')]);
      return selected===current&&grp.live&&valid()?{domain,ip}:null;
    }finally{clearTimeout(timer);clearInterval(check);selected.allowed.clear();}
  }
  return {lookup,reset(){const prev=current;current=null;if(prev){prev.allowed.clear();void prev.ses.closeAllConnections().catch(()=>{});}}};
}
module.exports={ipValue,publicIP,domainName,siteInfo,registry,makeLookup};
