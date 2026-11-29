'use strict';
const fs=require('node:fs/promises');
const {webURL}=require('./network.cjs');
const {bookmarkId}=require('./profile.cjs');
const MAX=8*1024*1024;
function decode(s){return s.replace(/&(#(?:x[\da-f]+|\d+)|amp|quot|lt|gt|apos|nbsp);/gi,(whole,k)=>{
  const names={amp:'&',quot:'"',lt:'<',gt:'>',apos:"'",nbsp:' '};k=k.toLowerCase();if(k[0]!=='#')return names[k]||whole;
  const n=Number.parseInt(k.slice(k[1]==='x'?2:1),k[1]==='x'?16:10);
  return Number.isInteger(n)&&n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'';
});}
function parseBookmarks(html){
  if(typeof html!=='string'||Buffer.byteLength(html)>MAX)throw Error('size');
  const list=[],seen=new Set();
  for(const m of html.matchAll(/<a\b((?:[^<>"']|"[^"<>]*"|'[^'<>]*')*)>([^<]*)<\/a\s*>/gi)){
    const attrs=m[1];let href;
    for(const attr of attrs.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))if(attr[1].toLowerCase()==='href'){href=decode(attr[2]??attr[3]??attr[4]);break;}
    const url=webURL(href);if(!url||seen.has(url.href))continue;
    seen.add(url.href);list.push({url:url.href,title:decode(m[2]).trim().slice(0,240)||url.hostname});if(list.length===3000)break;
  }
  return list;
}
async function importBookmarks(profile,dialog,win){
  if(!profile.unlocked)throw Error('locked');const key=profile.key;
  const result=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'HTML',extensions:['html','htm']}]});
  if(result.canceled||result.filePaths.length!==1)return 0;
  const handle=await fs.open(result.filePaths[0],'r');let raw;
  try{const st=await handle.stat();if(!st.isFile()||st.size>MAX)throw Error('size');const buf=Buffer.alloc(st.size);let got=0;while(got<buf.length){const r=await handle.read(buf,got,buf.length-got,got);if(!r.bytesRead)break;got+=r.bytesRead;}raw=buf.toString('utf8',0,got);}finally{await handle.close();}
  const list=parseBookmarks(raw);if(!list.length)throw Error('invalid');if(!profile.unlocked||profile.key!==key)throw Error('locked');
  return profile.change(d=>{const urls=new Set(d.bookmarks.map(b=>b.url));let n=0;
    for(const b of list){if(d.bookmarks.length>=3000)break;if(urls.has(b.url))continue;urls.add(b.url);d.bookmarks.push({...b,id:bookmarkId()});n++;}return n;});
}
module.exports={parseBookmarks,importBookmarks};
