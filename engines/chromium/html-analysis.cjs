// SPDX-License-Identifier: MIT
'use strict';
// Only ordinary CSS tag, ID and class selectors and combinators.
function checkSelector(raw){
  if(typeof raw!=='string'||raw.length>128||!/^[A-Za-z0-9_#.\-*>,+~ ]*$/.test(raw))throw Error('invalid');
  return raw.trim();
}
function analyzeDOM(expected,selector){
  if(window!==top||location.href!==expected||!/^https?:$/.test(location.protocol)||!document.documentElement)return null;
  const short=(v,max=240)=>String(v??'').slice(0,max*4).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
  const target=raw=>{
    if(typeof raw!=='string'||raw.length>8192)return null;
    try{const u=new URL(raw,document.baseURI);if(!/^https?:$/.test(u.protocol)||u.username||u.password)return null;
      return {origin:u.origin,link:short(u.origin+u.pathname,512)};
    }catch{return null;}
  };
  const counts={links:0,images:0,missingAlt:0,forms:0,passwords:0,scripts:0,styles:0};
  const tags=new Map(),links=new Set(),origins=new Set(),headings=[],forms=[],matches=[];
  const report={title:short(document.title),lang:short(document.documentElement.getAttribute('lang'),32),doctype:short(document.doctype?.name,64),
    description:short(document.querySelector('meta[name="description" i]')?.getAttribute('content')),selector,selectorError:false,matchCount:0,elements:0,truncated:false,counts,headings,forms,matches};
  if(selector){try{document.documentElement.matches(selector);}catch{report.selectorError=true;}}
  const addResource=raw=>{if(origins.size<80&&raw){const u=target(raw);if(u)origins.add(u.origin);}};
  const headingText=el=>{
    if(el.closest('[contenteditable], [hidden], [inert], [aria-hidden="true"]'))return '';
    const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n,out='',i=0;
    while(i++<100&&out.length<240&&(n=walk.nextNode())){
      if(!n.parentElement?.closest('script,style,template,input,textarea,select,[contenteditable],[hidden],[inert],[aria-hidden="true"]'))
        out+=' '+n.nodeValue.slice(0,240-out.length);
    }
    return short(out);
  };
  const walker=document.createTreeWalker(document,NodeFilter.SHOW_ELEMENT);let el;
  while((el=walker.nextNode())){
    if(report.elements>=20000){report.truncated=true;break;}
    report.elements++;
    const tag=short(el.localName,64).toLowerCase();
    if(tags.has(tag)||tags.size<100)tags.set(tag,(tags.get(tag)||0)+1);
    if(tag==='a'&&el.hasAttribute('href')){
      counts.links++;if(links.size<80){const u=target(el.getAttribute('href'));if(u)links.add(u.link);}
    }
    if(tag==='img'){counts.images++;if(!el.hasAttribute('alt'))counts.missingAlt++;addResource(el.getAttribute('src'));}
    if(tag==='script'){counts.scripts++;addResource(el.getAttribute('src'));}
    if(tag==='style'||tag==='link'&&/\bstylesheet\b/i.test(el.getAttribute('rel')||'')){counts.styles++;if(tag==='link')addResource(el.getAttribute('href'));}
    if(tag==='iframe'||tag==='video'||tag==='audio'||tag==='source')addResource(el.getAttribute('src'));
    if(tag==='form'){
      counts.forms++;
      if(forms.length<40)forms.push({method:el.method==='post'?'POST':'GET',origin:target(el.getAttribute('action')||location.href)?.origin||''});
    }
    if(tag==='input'&&el.type==='password')counts.passwords++;
    if(/^h[1-6]$/.test(tag)&&headings.length<60)headings.push({tag:tag.toUpperCase(),text:headingText(el)});
    if(selector&&!report.selectorError&&el.matches(selector)){
      report.matchCount++;
      if(matches.length<30){
        const css=getComputedStyle(el);
        matches.push({tag,style:['display','position','color','font-size','width','height','margin','padding'].map(k=>k+': '+short(css.getPropertyValue(k),80))});
      }
    }
  }
  report.tags=[...tags].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,60);
  report.links=[...links];report.origins=[...origins];return report;
}
module.exports={checkSelector,analyzeDOM};
