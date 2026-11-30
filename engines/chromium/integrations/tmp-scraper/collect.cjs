'use strict';
// Runs only in an isolated world of the selected main frame after a toolbar action.
module.exports = function collectPage(visual=false,imagesOnly=false) {
  const here = location.href;
  const privateField = /(?:passw(?:or)?d|token|secret|session|authorization|signature|authcode|^code$|^state$|^key$|api.?key)/i;
  const signedMediaField = /^(?:sig|auth|jwt|credential|credentials|policy|key-pair-id|x-amz-.+|x-goog-.+)$/i;
  function safeURL(value, media=false) {
    if (typeof value !== 'string' || !value.trim() || value.length > 8192) return '';
    try {
      const u = new URL(value.trim(), document.baseURI);
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return '';
      const keys = [...u.searchParams.keys()];
      // Do not send private/signed image links or pretend they work after stripping their signature.
      if (media && keys.some(key=>privateField.test(key)||signedMediaField.test(key))) return '';
      // Avoid reserializing ordinary query strings (CDN transformations can depend on encoding).
      for (const key of keys) if (privateField.test(key)) u.searchParams.delete(key);
      u.hash = '';
      return u.href;
    } catch { return ''; }
  }
  const root = document.documentElement;
  if (!root || !document.body || !/^https?:$/.test(location.protocol)) return {error:'page'};
  if (document.querySelector('input[type=password]')) return {error:'sensitive'};
  if (root.getElementsByTagName('*').length > 50000) return {error:'size'};
  const excluded='script,style,template,iframe,frame,object,embed,noscript,base,meta,[hidden],input,textarea,select,[contenteditable]:not([contenteditable=false])'+(visual?',link,canvas,foreignObject,animate,animateMotion,animateTransform,set,audio':'');
  const inert = imagesOnly?null:document.implementation.createHTMLDocument('');
  const clone = imagesOnly?null:inert.importNode(root, true);
  const liveNodes=imagesOnly?[]:[root,...root.querySelectorAll('*')], clonedNodes=imagesOnly?[]:[clone,...clone.querySelectorAll('*')];
  const images=new Set(), resolved=new Map();
  // The visual export is a frozen, inert copy, never a live clone of page scripts.
  const assets=[], assetIndex=new Map(), rules=[], styleIndex=new Map();
  const nonce=visual?Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join(''):'';
  let omitted=0,styleBytes=0;
  function asset(raw){
    if(typeof raw!=='string'||!raw)return '';
    const url=/^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[a-z0-9+/]+=*$/i.test(raw)&&raw.length<=2*1024*1024?raw:safeURL(raw,true);
    if(!url){omitted++;return '';}
    if(assetIndex.has(url))return assetIndex.get(url);
    if(assets.length>=256){omitted++;return '';}
    const token='pbasset-'+nonce+'-'+assets.length+'-end';
    assets.push({url,token});assetIndex.set(url,token);return token;
  }
  const cssURL=/url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)]*))\s*\)/gi;
  function freezeValue(value){
    if(typeof value!=='string'||value.length>16384)return '';
    // Avoid executable CSS, CSS variables carrying arbitrary source text, and external loads.
    if(/(?:expression\s*\(|image-set\s*\(|element\s*\(|paint\s*\(|attr\s*\()/i.test(value))return '';
    return value.replace(cssURL,(_m,a,b,c)=>{
      const raw=(a??b??c).trim().replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi,(_,hex,ch)=>hex?String.fromCodePoint(Math.min(parseInt(hex,16)||0xfffd,0x10ffff)):ch);
      const token=asset(raw);return 'url("'+(token||'data:,')+'")';
    });
  }
  // Explicit presentation-only allowlist. No custom properties, external sheets,
  // animation, behavior, generated network requests or original event handlers.
  const props=('display position top right bottom left z-index box-sizing width height min-width min-height max-width max-height margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius outline-width outline-style outline-color outline-offset box-shadow background-color background-image background-position background-size background-repeat background-origin background-clip background-attachment color font-family font-size font-weight font-style font-stretch font-variant line-height letter-spacing word-spacing text-align text-indent text-transform text-decoration-line text-decoration-style text-decoration-color text-decoration-thickness text-shadow text-overflow white-space word-break overflow-wrap vertical-align direction writing-mode opacity visibility overflow-x overflow-y object-fit object-position aspect-ratio float clear transform transform-origin perspective filter backdrop-filter clip-path mask-image mask-size mask-position mask-repeat isolation mix-blend-mode flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self align-content justify-content justify-items justify-self order row-gap column-gap grid-template-columns grid-template-rows grid-auto-columns grid-auto-rows grid-auto-flow grid-column-start grid-column-end grid-row-start grid-row-end list-style-type list-style-position list-style-image table-layout border-collapse border-spacing caption-side fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stop-color stop-opacity').split(' ');
  function declaration(style,pseudo=false){
    const out=[];for(const prop of (pseudo?[...props,'content']:props)){
      const value=freezeValue(style.getPropertyValue(prop));if(!value)continue;
      // CSSOM returns serialized values; do not allow rule/HTML delimiters.
      if(/[{}<>;]/.test(value.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,'')))continue;
      out.push(prop+':'+value.replace(/</g,'\\3c ').replace(/>/g,'\\3e '));
    }return out.join(';');
  }
  function frozenClass(node,copy){
    const computed=getComputedStyle(node), parts=[declaration(computed)];
    for(const pseudo of ['::before','::after']){
      const ps=getComputedStyle(node,pseudo);parts.push(ps.content&& !['none','normal'].includes(ps.content)?declaration(ps,true):'');
    }
    const key=JSON.stringify(parts);let name=styleIndex.get(key);
    if(!name){name='pbs-'+nonce+'-'+styleIndex.size;styleIndex.set(key,name);
      const selector='.'+name;const rule=selector+'{'+parts[0]+'}'+(parts[1]?selector+'::before{'+parts[1]+'}':'')+(parts[2]?selector+'::after{'+parts[2]+'}':'');
      styleBytes+=rule.length;if(styleBytes>3*1024*1024)return false;rules.push(rule);
    }
    copy.setAttribute('class',name);return true;
  }
  const MAX_IMAGES=1024;
  const addImage=(value)=>{
    const url=safeURL(value,true);
    if(url && images.size<MAX_IMAGES) images.add(url);
    return url;
  };
  // Parse URL tokens before descriptors, not by splitting on every comma (data: and CDN URLs can contain commas).
  function srcset(value) {
    if(typeof value!=='string'||value.length>65536) return [];
    const entries=[];let pos=0;
    while(pos<value.length&&entries.length<128){
      while(pos<value.length&&/[\s,]/.test(value[pos]))pos++;
      const start=pos;
      while(pos<value.length&&!/\s/.test(value[pos]))pos++;
      let url=value.slice(start,pos);if(!url)break;
      let descriptor='';
      if(/,$/.test(url))url=url.replace(/,+$/,'');
      else {const from=pos;while(pos<value.length&&value[pos]!==',')pos++;descriptor=value.slice(from,pos).trim();if(pos<value.length)pos++;}
      const match=/^(\d+(?:\.\d+)?)(w|x)$/.exec(descriptor);
      if(!descriptor||match&&Number(match[1])>0)entries.push({url,rank:match?Number(match[1]):1});
    }
    return entries.sort((a,b)=>b.rank-a.rank).map(entry=>entry.url);
  }
  function firstSafe(values){for(const value of values){const url=safeURL(value,true);if(url)return url;}return '';}
  function attributeValues(node, names){return names.map(name=>node.getAttribute(name)).filter(Boolean);}
  const lazyAttrs=['data-src','data-lazy-src','data-original','data-original-src','data-image-src','data-actualsrc','data-hires','data-large-image','data-full-src','data-flickity-lazyload'];
  const lazySets=['data-srcset','data-lazy-srcset','data-original-srcset','data-flickity-lazyload-srcset'];
  function responsive(node, attrs){return attributeValues(node,attrs).flatMap(srcset);}
  function placeholder(value){
    if(!value||/^(?:data:|blob:|about:)/i.test(value))return true;
    try{return /(?:^|[\\/_.-])(?:placeholder|spacer|transparent|blank|loading|pixel)(?:[\\/_.-]|$)/i.test(new URL(value,document.baseURI).pathname);}catch{return true;}
  }
  function chooseImage(img){
    const current=img.currentSrc, raw=img.getAttribute('src');
    const picture=img.parentElement?.localName==='picture'?img.parentElement:null;
    const pictureSets=[];
    if(picture)for(const source of picture.querySelectorAll('source')){
      if(source.parentElement!==picture)continue;
      const media=source.getAttribute('media');
      if(media&&!matchMedia(media).matches)continue;
      const options=responsive(source,[...lazySets,'srcset']);
      if(options.length)pictureSets.push(...options);
    }
    const lazy=[...responsive(img,lazySets),...attributeValues(img,lazyAttrs),...pictureSets];
    const ordinary=[...responsive(img,['srcset']),raw];
    // Prefer the real displayed source. If a lazy loader has supplied a pending URL,
    // prefer it to a placeholder or a small preview while the image is not loaded.
    const tiny=img.complete&&img.naturalWidth>0&&img.naturalWidth<=2&&img.naturalHeight<=2;
    const preview=img.complete&&img.naturalWidth>0&&img.naturalWidth<=48&&img.naturalHeight<=48;
    const pending=lazy.length&&(placeholder(current||raw)||preview||!img.complete);
    return firstSafe([...(pending?lazy:[]),...(!placeholder(current)&&!tiny?[current]:[]),...lazy,...ordinary.filter(v=>!placeholder(v)),...(!tiny?[current,raw].filter(v=>!placeholder(v)):[])]);
  }
  // Lightweight repeated collection: no DOM clone, CSS walk, network requests,
  // hidden JSON state, synthetic clicks, scrolling or iframe access. Only
  // currently exposed image references, using the existing URL safety rules.
  if(imagesOnly){
    for(const node of document.querySelectorAll('img,svg image,video[poster]')){
      if(images.size>=MAX_IMAGES)break;
      if(node.closest(excluded))continue;
      if(node.localName==='img')addImage(chooseImage(node));
      else if(node.localName==='image'&&node.namespaceURI==='http://www.w3.org/2000/svg')addImage(node.getAttribute('href')||node.getAttribute('xlink:href'));
      else if(node.localName==='video')addImage(node.getAttribute('poster'));
    }
    for(const meta of document.querySelectorAll('meta[property="og:image"],meta[property="og:image:url"],meta[property="og:image:secure_url"],meta[name="twitter:image"],meta[name="twitter:image:src"],link[rel="image_src"]')){
      if(images.size>=MAX_IMAGES)break;
      addImage(meta.getAttribute('content')||meta.getAttribute('href'));
    }
    // Only links already exposed by the page, not guessed or requested post IDs.
    const post_paths=new Set();
    const own=new URL(here);
    if(own.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(own.hostname)&&!own.port){
      for(const link of document.querySelectorAll('a[href]')){
        if(post_paths.size>=1024)break;
        if(link.closest(excluded))continue;
        const raw=safeURL(link.getAttribute('href'));if(!raw)continue;
        const u=new URL(raw);
        if(u.origin===own.origin&&/^\/p\/[A-Za-z0-9_-]{1,64}\/?$/.test(u.pathname))post_paths.add(u.pathname.replace(/\/$/,''));
      }
    }
    return {documentURL:here,image_urls:[...images],post_paths:[...post_paths],limited:images.size>=MAX_IMAGES};
  }
  // Resolve against the original document/base before sanitizing the inert HTML clone.
  // Never scroll the live page, fetch a new image or collect from embedded frames.
  for(let i=0;i<liveNodes.length;i++){
    const node=liveNodes[i],copy=clonedNodes[i];
    if(node.closest(excluded)||visual&&!node.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true}))continue;
    if(node.localName==='img'){
      const url=chooseImage(node);resolved.set(copy,url);if(url)addImage(url);
    }else if(node.localName==='image'&&node.namespaceURI==='http://www.w3.org/2000/svg'){
      const url=addImage(node.getAttribute('href')||node.getAttribute('xlink:href'));resolved.set(copy,url);
    }else if(node.localName==='video'&&node.getAttribute('poster')){
      const url=addImage(node.getAttribute('poster'));resolved.set(copy,url);
    }
  }
  // CSSOM yields resolved background-image URLs, including lazy CSS backgrounds once applied.
  // Limit the work on very large documents and omit hidden/editor/control subtrees.
  let scanned=0;
  for(const node of liveNodes){
    if(images.size>=MAX_IMAGES||scanned>=10000)break;
    if(node.closest(excluded)||!document.body.contains(node))continue;
    scanned++;
    const style=getComputedStyle(node);
    if(style.display==='none'||style.visibility==='hidden')continue;
    for(const value of attributeValues(node,['data-bg','data-background-image','data-lazy-background'])) {
      if(!/^url\(/i.test(value.trim()))addImage(value);
    }
    const css=[style.backgroundImage,...attributeValues(node,['data-bg','data-background-image','data-lazy-background']).filter(value=>/^url\(/i.test(value.trim()))].filter(Boolean).join(',');
    if(!css||css==='none'||css.length>65536)continue;
    const re=/url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)]*))\s*\)/gi;
    for(const m of css.matchAll(re)){
      const value=(m[1]??m[2]??m[3]).replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi,(_,hex,c)=>hex?String.fromCodePoint(Math.min(parseInt(hex,16)||0xfffd,0x10ffff)):c);
      addImage(value);if(images.size>=MAX_IMAGES)break;
    }
  }
  // Common article/social preview metadata is also useful when the hero image is lazy or CSS-based.
  for(const meta of document.querySelectorAll('meta[property="og:image"],meta[property="og:image:url"],meta[property="og:image:secure_url"],meta[name="twitter:image"],meta[name="twitter:image:src"],link[rel="image_src"]')){
    if(images.size>=MAX_IMAGES)break;
    addImage(meta.getAttribute('content')||meta.getAttribute('href'));
  }
  // Snapshot styles must be read from the live DOM, before removing nodes.
  const frozen=new Map();
  if(visual){
    if(liveNodes.length>3500)return {error:'size'};
    const removed=new Set();
    for(let i=0;i<liveNodes.length;i++){
      const node=liveNodes[i],copy=clonedNodes[i];
      if(removed.has(node.parentElement)||node.matches(excluded)) {removed.add(node);copy.remove();continue;}
      const style=getComputedStyle(node);
      if(style.display==='none'||style.visibility==='hidden'){removed.add(node);copy.remove();continue;}
      if(!frozenClass(node,copy))return {error:'size'};
      frozen.set(copy,copy.getAttribute('class'));
      if(node.localName==='img'){
        const displayed=node.currentSrc||node.getAttribute('src')||'';
        const actual=(!placeholder(displayed)||/^data:image\//i.test(displayed))?displayed:resolved.get(copy);
        resolved.set(copy,asset(actual||resolved.get(copy)));
      }else if(resolved.has(copy))resolved.set(copy,asset(resolved.get(copy)));
    }
  }
  for (const node of clone.querySelectorAll(excluded)) node.remove();
  const comments = inert.createTreeWalker(clone, 128), discard=[];
  while (comments.nextNode()) discard.push(comments.currentNode);
  for (const n of discard) n.remove();
  const urlAttributes = new Set(['href','src','poster','action','cite','xlink:href']);
  const svgAttrs=new Set('viewbox preserveaspectratio d x y x1 y1 x2 y2 cx cy r rx ry points transform gradientunits gradienttransform spreadmethod offset fx fy fr patternunits patterncontentunits patterntransform clipPathUnits maskunits maskcontentunits'.toLowerCase().split(' '));
  for (const node of [clone,...clone.querySelectorAll('*')]) {
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase();
      if (urlAttributes.has(name)) {
        if(visual){
          if(node.namespaceURI==='http://www.w3.org/2000/svg'&&['href','xlink:href'].includes(name)&&/^#[a-zA-Z0-9_.:-]+$/.test(attr.value))continue;
          node.removeAttribute(name);continue;
        }
        const media=node.localName==='img'||node.localName==='image'||name==='poster'||node.localName==='source'&&node.parentElement?.localName==='picture'||node.localName==='link'&&node.getAttribute('rel')==='image_src';
        const safe = safeURL(attr.value,media); if (safe) node.setAttribute(name,safe); else node.removeAttribute(name);
      } else if (!['id','class','lang','dir','title','alt','role','width','height','rel','colspan','rowspan'].includes(name)&&!(visual&&node.namespaceURI==='http://www.w3.org/2000/svg'&&svgAttrs.has(name))) node.removeAttribute(name);
    }
    if(visual&&frozen.has(node))node.setAttribute('class',frozen.get(node));
    if(resolved.has(node)){
      const url=resolved.get(node),attr=node.localName==='img'?'src':node.localName==='image'?'href':'poster';
      if(url)node.setAttribute(attr,url);else node.removeAttribute(attr);
    }
  }
  const image_urls=[...images];
  const video_urls = [...new Set([...document.querySelectorAll('video,video source')].map(v=>safeURL(v.currentSrc || v.getAttribute('src'),visual)).filter(Boolean))].slice(0,1024);
  if(visual){
    const head=clone.querySelector('head')||clone.insertBefore(inert.createElement('head'),clone.firstChild);
    const meta=inert.createElement('meta');meta.setAttribute('http-equiv','Content-Security-Policy');meta.setAttribute('content',"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'");head.prepend(meta);
    const style=inert.createElement('style');style.textContent=rules.join('\n')+'\n*{animation:none!important;transition:none!important;caret-color:transparent!important}';head.append(style);
    // Prevent form submission even when a receiver renders the copied HTML without its own sandbox.
    for(const form of clone.querySelectorAll('form')){const div=inert.createElement('div');div.className=form.className;while(form.firstChild)div.append(form.firstChild);form.replaceWith(div);}
  }
  const html_content = (visual?'<!doctype html>\n':'')+clone.outerHTML;
  // Visible text from the live document, excluding editable controls and their descendants.
  const segments=[]; let chars=0;
  const nodes=document.createTreeWalker(document.body,4);
  while(nodes.nextNode()) {
    const n=nodes.currentNode,p=n.parentElement;
    if (!p || !n.textContent.trim() || p.closest('script,style,noscript,template,input,select,textarea,[contenteditable]:not([contenteditable=false]),[hidden]')) continue;
    if (!p.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true})) continue;
    const s=n.textContent.trim(); chars+=s.length+1; if(chars>2*1024*1024)return {error:'size'};
    segments.push(s);
  }
  if (html_content.length > 6*1024*1024) return {error:'size'};
  return {documentURL:here, payload:{url:safeURL(here),html_content,text_content:segments.join(' '),image_urls,video_urls},...(visual?{snapshot:{assets,omitted}}:{})};
};
