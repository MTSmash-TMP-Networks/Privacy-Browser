'use strict';
// Runs only in an isolated world of the selected main frame after a toolbar action.
module.exports = function collectPage(visual=false,imagesOnly=false,watchMs=0,profileArchive=false) {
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
  const own=new URL(here);
  const ig=own.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(own.hostname)&&!own.port;
  const postPath=/^\/(?:[A-Za-z0-9_.]{1,30}\/)?(?:p|reel)\/[A-Za-z0-9_-]{1,64}\/?$/;
  const profile=ig&&/^\/[A-Za-z0-9_.]{1,30}\/?$/.test(own.pathname)&&!/^\/(?:accounts|explore|direct|reels|reel|p|stories|about|legal|challenge|privacy|settings|developer|developers|api|oauth|graphql|web|directory|create|notifications|help|terms|login|signup)\/?$/i.test(own.pathname);
  function sameCarousel(value){
    if(!ig||!postPath.test(own.pathname))return false;
    try{
      const next=new URL(value),a=new URL(here);
      if(next.origin!==a.origin||next.username||next.password||next.pathname.replace(/\/$/,'')!==a.pathname.replace(/\/$/,''))return false;
      if([...next.searchParams.keys(),...a.searchParams.keys()].some(k=>privateField.test(k)||signedMediaField.test(k)))return false;
      a.searchParams.delete('img_index');next.searchParams.delete('img_index');
      return a.search===next.search;
    }catch{return false;}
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
    if(assets.length>=1024){omitted++;return '';}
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
  let imageBytes=0,imageLimited=false;
  const addImage=(value)=>{
    const url=safeURL(value,true);
    if(url&&!images.has(url)){
      if(images.size>=MAX_IMAGES||imagesOnly&&imageBytes+url.length+8>1024*1024)imageLimited=true;
      else{images.add(url);imageBytes+=url.length+8;}
    }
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
  function chooseImage(img,preferLarge=false){
    const current=img.currentSrc, raw=img.getAttribute('src');
    const picture=img.parentElement?.localName==='picture'?img.parentElement:null;
    const pictureSets=[],matchedSets=[];
    if(picture)for(const source of picture.querySelectorAll('source')){
      if(source.parentElement!==picture)continue;
      const media=source.getAttribute('media');
      if(media&&!matchMedia(media).matches)continue;
      const options=responsive(source,[...lazySets,'srcset']);
      if(options.length){
        pictureSets.push(...options);
        // Only select a larger rendition from a source actually matching the
        // displayed picture, not an alternative art-direction/format source.
        if(current&&options.some(value=>safeURL(value,true)===safeURL(current,true)))matchedSets.push(options);
      }
    }
    const lazy=[...responsive(img,lazySets),...attributeValues(img,lazyAttrs),...pictureSets];
    const ordinarySet=responsive(img,['srcset']),ordinary=[...ordinarySet,raw];
    // Prefer the real displayed source. If a lazy loader has supplied a pending URL,
    // prefer it to a placeholder or a small preview while the image is not loaded.
    const tiny=img.complete&&img.naturalWidth>0&&img.naturalWidth<=2&&img.naturalHeight<=2;
    const preview=img.complete&&img.naturalWidth>0&&img.naturalWidth<=48&&img.naturalHeight<=48;
    const pending=lazy.length&&(placeholder(current||raw)||preview||!img.complete);
    if(preferLarge){
      const explicit=attributeValues(img,['data-full-src','data-original-src','data-original','data-hires','data-large-image','data-large-src','data-zoom-image','data-zoom-src']);
      const sameSource=ordinarySet.some(value=>safeURL(value,true)===safeURL(current,true))||!!current&&safeURL(raw,true)===safeURL(current,true);
      const best=firstSafe([...explicit,...matchedSets.flat(),...(!current||placeholder(current)||sameSource?ordinarySet:[]),...(pending?lazy:[])].filter(value=>!placeholder(value)));
      if(best)return best;
    }
    return firstSafe([...(pending?lazy:[]),...(!placeholder(current)&&!tiny?[current]:[]),...lazy,...ordinary.filter(v=>!placeholder(v)),...(!tiny?[current,raw].filter(v=>!placeholder(v)):[])]);
  }
  // Observe ordinary post tiles of the selected profile; do not fetch
  // additional pages, inspect hidden application state or access private APIs.
  function profileTile(img){
    if(!profile||!img?.isConnected||img.closest(excluded)||!img.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true}))return null;
    const a=img.closest('a[href]');
    if(!a||!a.closest('main,[role=main]')||a.closest('header,nav,aside,[role=dialog]'))return null;
    const raw=safeURL(a.getAttribute('href'),true);
    if(!raw)return null;
    const u=new URL(raw);
    if(u.origin!==own.origin||!postPath.test(u.pathname))return null;
    const rect=img.getBoundingClientRect();
    if(rect.width<48||rect.height<48||rect.width>4096||rect.height>4096)return null;
    const image=chooseImage(img,true);
    if(!image)return null;
    const source=img.complete&&img.naturalWidth>2&&img.naturalHeight>2?safeURL(img.currentSrc,true):'';
    const style=getComputedStyle(img);
    const key=u.pathname.replace(/\/$/,'').split('/').slice(-2).join('/');
    return {a,img,rect,entry:{key,path:u.pathname.replace(/\/$/,''),image,source,alt:(img.getAttribute('alt')||'').slice(0,512),ratio:Math.round(rect.width/rect.height*10000)/10000,fit:['cover','contain','fill','none','scale-down'].includes(style.objectFit)?style.objectFit:'cover',radius:Math.min(100,Math.max(0,parseFloat(style.borderTopLeftRadius)||0))}};
  }
  function profileGrid(){
    if(!profile)return null;
    const byKey=new Map();
    for(const img of document.querySelectorAll('main a[href] img,[role=main] a[href] img')){
      const t=profileTile(img);
      if(t&&!byKey.has(t.entry.key))byKey.set(t.entry.key,t);
      if(byKey.size>=1024)break;
    }
    const tiles=[...byKey.values()];
    if(!tiles.length)return null;
    let node=tiles[0].a.parentElement;
    while(node&&!tiles.every(t=>node.contains(t.a)))node=node.parentElement;
    if(!node||node===document.body||node===root||node.matches('main,[role=main]')||node.querySelector('header,nav,aside,[role=dialog]'))return null;
    const rects=tiles.map(t=>t.rect);
    function clusters(values){
      const out=[];for(const value of values.sort((a,b)=>a-b))if(!out.length||value-out.at(-1)>4)out.push(value);
      return out;
    }
    const xs=clusters(rects.map(r=>r.x)),ys=clusters(rects.map(r=>r.y));
    const w=rects[0].width,h=rects[0].height;
    const step=values=>values.length>1?Math.min(...values.slice(1).map((x,i)=>x-values[i])):0;
    const gapX=Math.max(0,Math.min(64,Math.round(step(xs)-w)));
    const gapY=ys.length>1?Math.max(0,Math.min(64,Math.round(step(ys)-h))):gapX;
    const columns=xs.length;
    if(columns<1||columns>8)return null;
    return {node,geometry:{columns,width:Math.round(w*columns+gapX*(columns-1)),gapX,gapY}};
  }
  // A bounded, read-only observation window captures dynamic gallery images
  // between polls. The observer is disconnected before returning; no resident
  // page instrumentation, auto-clicks, extra requests or hidden JSON access.
  if(imagesOnly){
    const post_paths=new Set(),imageRefs=new Map(),profileTiles=new Map();
    let profileGeometry=null;
    let refBytes=0;
    // Associate a preferred URL with the image actually displayed by this
    // element. An unloaded high-resolution variant is still only a link.
    function remember(key,raw){
      const source=safeURL(raw,true);
      if(!key||!source||placeholder(source)||!images.has(key)||imageRefs.has(key))return;
      const size=key.length+source.length+16;
      if(imageRefs.size>=MAX_IMAGES||refBytes+size>2*1024*1024){limited=true;return;}
      imageRefs.set(key,source);refBytes+=size;
    }
    function inspectImg(img){
      const key=addImage(chooseImage(img,true));
      if(img.complete&&img.naturalWidth>2&&img.naturalHeight>2&&img.checkVisibility({visibilityProperty:true,opacityProperty:true,contentVisibilityAuto:true}))remember(key,img.currentSrc);
      const tile=profileTile(img);
      if(tile&&images.has(tile.entry.image)&&(profileTiles.has(tile.entry.key)||profileTiles.size<MAX_IMAGES)){
        const old=profileTiles.get(tile.entry.key);
        if(!old||!old.source&&tile.entry.source)profileTiles.set(tile.entry.key,tile.entry);
        if(post_paths.size<1024)post_paths.add(tile.entry.path);
      }
    }
    const metaSelector='meta[property="og:image"],meta[property="og:image:url"],meta[property="og:image:secure_url"],meta[name="twitter:image"],meta[name="twitter:image:src"],link[rel="image_src"]';
    const bgAttrs=['data-bg','data-background-image','data-lazy-background','data-background','data-bg-src'];
    const cssSelector='[style*="background" i],[role="img"],[class*="photo" i],[class*="image" i],[class*="thumb" i],[class*="gallery" i],'+bgAttrs.map(a=>'['+a+']').join(',');
    const selector='img,svg image,video[poster],source, '+cssSelector+(ig?',a[href]':'');
    let work=0,cssWork=0,limited=false,invalid='';
    const workLimit=16000,cssLimit=1800;
    function valid(){
      if((location.href!==here&&!sameCarousel(location.href))||!document.body||document.documentElement!==root){invalid='page';return false;}
      if(document.querySelector('input[type=password]')){invalid='sensitive';return false;}
      return true;
    }
    function inspect(node){
      if(!node||node.nodeType!==1||!node.isConnected||node.closest(excluded))return;
      if(++work>workLimit){limited=true;return;}
      if(node.localName==='img')inspectImg(node);
      else if(node.localName==='source'&&node.parentElement?.localName==='picture'){
        const img=node.parentElement.querySelector('img');if(img&&!img.closest(excluded))inspectImg(img);
      }else if(node.localName==='image'&&node.namespaceURI==='http://www.w3.org/2000/svg')addImage(node.getAttribute('href')||node.getAttribute('xlink:href'));
      else if(node.localName==='video')addImage(node.getAttribute('poster'));
      if(ig&&node.localName==='a'&&post_paths.size<1024){
        const raw=safeURL(node.getAttribute('href'));if(raw){
          const u=new URL(raw);
          if(u.origin===own.origin&&postPath.test(u.pathname))post_paths.add(u.pathname.replace(/\/$/,''));
        }
      }
      if(!node.matches(cssSelector))return;
      if(++cssWork>cssLimit){limited=true;return;}
      const style=getComputedStyle(node);
      if(style.display==='none'||style.visibility==='hidden')return;
      const lazy=attributeValues(node,bgAttrs);
      for(const value of lazy)if(!/^url\(/i.test(value.trim()))addImage(value);
      const css=[style.backgroundImage,...lazy.filter(value=>/^url\(/i.test(value.trim()))].filter(Boolean).join(',');
      if(css.length>65536){limited=true;return;}
      for(const m of css.matchAll(cssURL)){
        const value=(m[1]??m[2]??m[3]).trim().replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi,(_,hex,c)=>hex?String.fromCodePoint(Math.min(parseInt(hex,16)||0xfffd,0x10ffff)):c);
        const key=addImage(value);
        if(style.backgroundImage.includes(value)&&node.checkVisibility({visibilityProperty:true,opacityProperty:true,contentVisibilityAuto:true}))remember(key,value);
      }
    }
    function scan(node){
      if(!node||node.nodeType!==1||!node.isConnected||node.closest(excluded))return;
      if(++work>workLimit){limited=true;return;}
      if(node.matches(selector))inspect(node);
      for(const n of node.querySelectorAll(selector)){
        if(work>=workLimit){limited=true;break;}
        inspect(n);
      }
    }
    function metaImages(){
      for(const meta of document.querySelectorAll(metaSelector)){
        if(images.size>=MAX_IMAGES){limited=true;break;}
        addImage(meta.getAttribute('content')||meta.getAttribute('href'));
      }
    }
    function result(){
      return invalid?{error:invalid}:{documentURL:here,image_urls:[...images],image_refs:[...imageRefs].map(([key,source])=>({key,source})),profile_tiles:[...profileTiles.values()],profile_geometry:profileGeometry,post_paths:[...post_paths],limited:limited||imageLimited||images.size>=MAX_IMAGES};
    }
    if(!valid())return result();
    // Only scan connected, eligible nodes. In particular never use detached
    // nodes, arbitrary historical attribute values, network logs or scripts.
    scan(root);metaImages();
    if(profile)profileGeometry=profileGrid()?.geometry||null;
    if(!watchMs)return result();
    return new Promise(resolve=>{
      let timer,done=false;
      // Load events catch a responsive currentSrc change without another full
      // style/layout scan. No event listener survives the observation window.
      const loaded=e=>{if(valid()&&work<workLimit)inspect(e.target);};
      const finish=()=>{
        if(done)return;done=true;observer.disconnect();root.removeEventListener('load',loaded,true);clearTimeout(timer);
        if(valid()&&work<workLimit)metaImages();
        resolve(result());
      };
      const observer=new MutationObserver(records=>{
        if(!valid()){finish();return;}
        if(records.length>2000){limited=true;finish();return;}
        for(const rec of records){
          if(++work>=workLimit){limited=true;finish();return;}
          if(rec.type==='attributes'){
            if(rec.attributeName==='hidden'||rec.attributeName==='class'&&rec.target.matches(cssSelector))scan(rec.target);
            else inspect(rec.target);
          }else{
            if(rec.target.localName==='picture')for(const img of rec.target.querySelectorAll('img'))inspect(img);
            for(const node of rec.addedNodes){if(++work>=workLimit){limited=true;finish();return;}scan(node);}
          }
        }
      });
      observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:[...new Set(['src','srcset','sizes','href','poster','media','style','class','hidden','role','type',...lazyAttrs,...lazySets,...bgAttrs,'data-large-src','data-zoom-image','data-zoom-src'])]});
      root.addEventListener('load',loaded,true);
      timer=setTimeout(finish,Math.max(1,Math.min(1000,Number(watchMs)||500)));
    });
  }
  // Resolve against the original document/base before sanitizing the inert HTML clone.
  // Never scroll the live page, fetch a new image or collect from embedded frames.
  for(let i=0;i<liveNodes.length;i++){
    const node=liveNodes[i],copy=clonedNodes[i];
    // Instagram carousels can keep other slides in the connected DOM but
    // outside the current visual viewport. Include their safe image URLs in
    // the index without revealing hidden/editor subtrees or changing the page.
    if(node.closest(excluded)||visual&&!ig&&!node.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true}))continue;
    if(node.localName==='img'){
      const url=chooseImage(node,ig);resolved.set(copy,url);if(url)addImage(url);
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
  const grid=visual&&profileArchive?profileGrid():null;
  const gridCopy=grid?clonedNodes[liveNodes.indexOf(grid.node)]:null;
  let profileSnapshot=null;
  if(visual){
    // A large mounted profile grid is replaced by the archived tiles below;
    // bound the style-freezing work by the number of nodes actually retained.
    if(!grid&&liveNodes.length>3500)return {error:'size'};
    let retained=0;
    const removed=new Set();
    for(let i=0;i<liveNodes.length;i++){
      const node=liveNodes[i],copy=clonedNodes[i];
      if(removed.has(node.parentElement)||node.matches(excluded)||grid&&node!==grid.node&&grid.node.contains(node)) {removed.add(node);copy.remove();continue;}
      const style=getComputedStyle(node);
      if(style.display==='none'||style.visibility==='hidden'){removed.add(node);copy.remove();continue;}
      if(++retained>3500||!frozenClass(node,copy))return {error:'size'};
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
  if(gridCopy&&clone.contains(gridCopy)){
    const marker='pbprofile-'+nonce;
    const slot=inert.createElement('div');slot.setAttribute('id',marker);
    for(let parent=gridCopy.parentElement;parent;parent=parent.parentElement){
      parent.setAttribute('style','height:auto!important;max-height:none!important;overflow:visible!important;');
    }
    gridCopy.replaceWith(slot);profileSnapshot={marker,...grid.geometry};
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
  // Additional local search metadata is kept outside the legacy five-field
  // server payload. Never capture editable values or hidden controls.
  const indexMeta={title:document.title.slice(0,512),links:[],imageLabels:[]};
  const linkSeen=new Set(),imageSeen=new Set();
  for(const a of document.querySelectorAll('a[href]')){
    if(indexMeta.links.length>=4096)break;
    if(a.closest('[hidden],input,textarea,select,[contenteditable]:not([contenteditable=false])')||!a.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true}))continue;
    const u=safeURL(a.href,true);if(!u||linkSeen.has(u))continue;
    linkSeen.add(u);indexMeta.links.push({url:u,text:(a.innerText||a.getAttribute('aria-label')||'').trim().slice(0,512)});
  }
  for(const img of document.querySelectorAll('img')){
    if(indexMeta.imageLabels.length>=4096)break;
    if(img.closest('[hidden],[contenteditable]:not([contenteditable=false])')||!img.checkVisibility({visibilityProperty:true,contentVisibilityAuto:true}))continue;
    const u=safeURL(img.currentSrc||img.src,true);if(!u||imageSeen.has(u))continue;
    imageSeen.add(u);indexMeta.imageLabels.push({url:u,text:(img.alt||img.title||'').trim().slice(0,512)});
  }
  return {documentURL:here,indexMeta, payload:{url:safeURL(here),html_content,text_content:segments.join(' '),image_urls,video_urls},...(visual?{snapshot:{assets,omitted,...(profileSnapshot?{profile:profileSnapshot}:{})}}:{})};
};
