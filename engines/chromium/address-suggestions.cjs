'use strict';
const LIMIT=6;
const secret=/(?:^|[_-])(?:token|access_token|refresh_token|id_token|password|pass|secret|session(?:id)?|auth|authorization|code|state|signature|sig|key|otp|tan|pin)(?:$|[_-])/i;
function safeURL(raw){
  if(typeof raw!=='string'||raw.length>2048||/[\u0000-\u0020\\]/.test(raw))return null;
  try{
    const u=new URL(raw);
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return null;
    if([...u.searchParams.keys()].some(k=>secret.test(k))||/(?:token|password|secret|session|code|state|auth|signature|otp|pin|tan)=/i.test(u.hash))return null;
    return u;
  }catch{return null;}
}
const clean=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,max):'';
function variants(u){
  const short=u.href.slice(u.protocol.length+2);
  return [u.href,short,...(short.startsWith('www.')?[short.slice(4)]:[])];
}
function prefixOf(q,v){
  const path=v.indexOf('/',v.indexOf('://')>=0?v.indexOf('://')+3:0);
  const hostLength=path<0?v.length:path,n=Math.min(q.length,hostLength);
  return q.length<=v.length&&q.slice(0,n).toLowerCase()===v.slice(0,n).toLowerCase()&&q.slice(n)===v.slice(n,q.length);
}
function suggestAddresses(raw,history=[],bookmarks=[]){
  if(typeof raw!=='string'||raw.length>512||/[\x00-\x1f\\]/.test(raw))return [];
  const q=raw.trim();if(!q)return [];
  const needle=q.toLowerCase(),terms=needle.split(/\s+/).filter(Boolean),items=new Map();
  function add(row,bookmark){
    const u=safeURL(row?.url);if(!u)return;
    const url=u.href,at=Number.isFinite(row.at)?row.at:0,title=clean(row.title,240),old=items.get(url);
    if(!old)items.set(url,{url,u,title,at,bookmark,visits:bookmark?0:1});
    else{old.visits+=bookmark?0:1;if(bookmark&&title||!old.title||!old.bookmark&&at>old.at&&title)old.title=title;old.at=Math.max(old.at,at);old.bookmark||=bookmark;}
  }
  for(const row of history.slice(0,3000))add(row,false);
  for(const row of bookmarks.slice(0,3000))add(row,true);
  const matches=[];
  for(const row of items.values()){
    const v=variants(row.u),hay=[row.title.toLowerCase(),row.url.toLowerCase(),row.u.hostname.toLowerCase()].join(' ');
    if(!terms.every(t=>hay.includes(t)))continue;
    const prefixes=v.filter(x=>prefixOf(q,x));
    // Query/fragment values are never inserted as an inline completion.
    const base=prefixes.find(x=>!row.u.search&&!row.u.hash&&x.length>q.length)||'';
    const host=(!/[\s/?#]/.test(q)&&row.u.hostname.toLowerCase().replace(/^www\./,'').startsWith(needle));
    const score=(prefixes.length?100:host?90:row.title.toLowerCase().startsWith(needle)?60:30)+(row.bookmark?8:0)+(row.u.pathname==='/'?5:0)+Math.min(row.visits,5);
    matches.push({url:row.url,title:row.title||row.u.hostname,bookmark:row.bookmark,completion:base?q+base.slice(q.length):'',score,at:row.at});
  }
  return matches.sort((a,b)=>b.score-a.score||b.at-a.at||a.url.localeCompare(b.url)).slice(0,LIMIT).map(({score,at,...row})=>row);
}
module.exports={suggestAddresses,safeURL};
