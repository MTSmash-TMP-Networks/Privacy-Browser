'use strict';
window.pbChrome=(()=>{
  const $=id=>document.getElementById(id),api=window.browserUI;
  const icons={home:'M1.5 7.5L8 1.8l6.5 5.7M3 6.2v7.7h3.5V9.5h3v4.4H13V6.2',plus:'M8 2v12M2 8h12',back:'M13.5 8h-11M7.5 3l-5 5 5 5',forward:'M2.5 8h11m-5-5 5 5-5 5',reload:'M13.5 2.5v4h-4M13 6a5.4 5.4 0 1 0 .1 4.4',stop:'M3.5 3.5l9 9m0-9-9 9',sidebar:'M2 3h12v10H2zM6 3v10',shield:'M8 1.4l5.5 2.1v4.2c0 3.1-2.5 5.5-5.5 7-3-1.5-5.5-3.9-5.5-7V3.5zM5.7 7.7l1.6 1.6 3-3.1',page:'M4 1.8h6l2.5 2.7v9.7H4zM6.3 7h4m-4 2.8h3.3',star:'M8 1.4l2 4.3 4.7.6-3.4 3.3.9 4.7L8 12l-4.2 2.3.8-4.7-3.4-3.3 4.8-.6z',download:'M8 1.5v8m-3-3 3 3 3-3M2.5 11v2.3h11V11',menu:'M2.2 3.5h11.6M2.2 8h11.6M2.2 12.5h11.6',key:'M10.5 1.8a3.4 3.4 0 1 1-2.7 5.6l-4.6 4.7H1.8v-2l5-4.8a3.4 3.4 0 0 1 3.7-3.5z',import:'M7 2h5.4L14 3.8V14H6.5M1 8h8m-3-3 3 3-3 3',chevrons:'M2 3l5 5-5 5m6-10 5 5-5 5',globe:'M14 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0zM2 8h12M8 2c-3 2.8-3 9.2 0 12 3-2.8 3-9.2 0-12z',close:'M4 4l8 8m0-8-8 8'};
  function icon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');p.setAttribute('d',icons[name]);svg.append(p);return svg;}
  function siteIcon(value,fallback){if(typeof value==='string'&&value.length<=32800&&/^data:image\/(?:png|gif|x-icon);base64,[A-Za-z0-9+/]+=*$/.test(value)){const img=document.createElement('img');img.className='siteIcon';img.alt='';img.src=value;img.onerror=()=>img.replaceWith(icon(fallback));return img;}return icon(fallback);}
  const tip=(node,value)=>{node.title=value;node.setAttribute('aria-label',value);};
  const tabNodes=new Map();let w={},labels={},bookmarkKey='',previousActive=null,state=null,editing=false,importBar,reloadKey='';
  function popup(key,button){const r=button.getBoundingClientRect();api.run('menu.'+key,{x:document.dir==='rtl'?r.right:r.left,y:r.bottom,editing});}
  function menuButton(button,key){button.setAttribute('aria-haspopup','menu');button.addEventListener('pointerdown',e=>{editing=document.activeElement?.matches('input,textarea,[contenteditable=true]')||false;if(e.button===0)e.preventDefault();});button.onclick=()=>popup(key,button);}
  function init(lang,platform){
    w=lang.chrome;labels=lang.labels;document.documentElement.dataset.platform=platform;
    for(const n of document.querySelectorAll('[data-icon]'))n.replaceChildren(icon(n.dataset.icon));
    for(const key of ['file','edit','view','history','bookmarks','profile','tools','help']){
      const b=document.createElement('button');b.type='button';b.textContent=w[key];b.setAttribute('role','menuitem');menuButton(b,key);$('menubar').append(b);
    }
    $('menubar').onkeydown=e=>{const list=[...$('menubar').children];let i=list.indexOf(e.target);if(i<0)return;
      if(e.key==='ArrowDown'){e.preventDefault();e.target.click();}else if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){e.preventDefault();i=e.key==='Home'?0:e.key==='End'?list.length-1:(i+(e.key==='ArrowRight'?1:-1)+list.length)%list.length;list[i].focus();}};
    api.menuFocus(()=>$('menubar').firstElementChild.focus());api.rotateConfirm(()=>$('applyReset').click());
    $('importText').textContent=w.importBookmarks;tip($('importBookmarks'),w.importBookmarks);tip($('bookmarkMore'),w.bookmarks);$('bookmarkBar').setAttribute('aria-label',w.bookmarksBar);
    tip($('more'),w.more);tip($('collection'),w.history);tip($('homeButton'),lang.code.startsWith('de')?'Startseite':'Home page');tip($('clips'),'Downloads (Ctrl/⌘+J)');tip($('pageSource'),w.pageActions);tip($('whois'),'WHOIS / IP');tip($('candidate'),labels.passwordMenu);
    for(const [key,id] of [['more','more'],['scraper','scraper'],['bookmarkMore','bookmarkMore']])menuButton($(id),key);
    $('whois').onclick=()=>api.run('tool.open','whois');$('pageSource').onclick=()=>api.run('tool.open','source');$('reload').onclick=()=>api.run(state?.busy?'stop':'reload');
    new ResizeObserver(()=>{const h=Math.ceil($('browserChrome').getBoundingClientRect().height);if(h!==importBar){importBar=h;void api.run('toolbar.height',h);}overflow();}).observe($('browserChrome'));
    const bar=$('bookmarkLinks');new ResizeObserver(overflow).observe(bar);
  }
  function overflow(){const bar=$('bookmarkLinks');if(!bar.children.length){$('bookmarkMore').hidden=true;return;}const total=[...bar.children].reduce((sum,n)=>sum+n.getBoundingClientRect().width+2,0);const available=$('bookmarkBar').clientWidth-$('importBookmarks').offsetWidth-18;$('bookmarkMore').hidden=total<=available;}
  function createTab(id,l){
    const wrap=document.createElement('div');wrap.className='tab';wrap.dataset.tabId=String(id);
    const target=document.createElement('button');target.type='button';target.className='tabLabel';target.setAttribute('role','tab');
    const mark=document.createElement('span');mark.className='tabMark';mark.setAttribute('aria-hidden','true');
    const image=document.createElement('span');image.className='tabSiteIcon';
    const spinner=document.createElement('span');spinner.className='tabSpinner';spinner.hidden=true;
    mark.append(image,spinner);
    const span=document.createElement('span');span.className='tabTitle';target.append(mark,span);
    const row={wrap,target,image,spinner,span,tab:null,selected:null,icon:null,iconURL:null,busy:null,title:null};
    target.onclick=()=>{if(target.dataset.detachedDrag){delete target.dataset.detachedDrag;return;}api.run('select',id);};
    let drag=null;
    target.addEventListener('dragstart',e=>e.preventDefault());
    target.addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary||!row.tab?.url)return;delete target.dataset.detachedDrag;drag={id:e.pointerId,x:e.clientX,y:e.clientY};try{target.setPointerCapture(e.pointerId);}catch{drag=null;}});
    target.addEventListener('pointercancel',()=>{drag=null;});
    target.addEventListener('lostpointercapture',()=>{drag=null;});
    target.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId)return;const start=drag;drag=null;
      const r=$('tabbar').getBoundingClientRect();
      if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<24||!(e.clientY<r.top-18||e.clientY>r.bottom+18||e.clientX<r.left-18||e.clientX>r.right+18))return;
      target.dataset.detachedDrag='1';e.preventDefault();void api.run('tab.detach',id);
    });
    wrap.oncontextmenu=e=>{e.preventDefault();void api.run('tab.menu',{id});};
    const close=document.createElement('button');close.type='button';close.className='tabClose';close.append(icon('close'));tip(close,l.closeTab||'×');close.onclick=()=>api.run('close',id);
    wrap.onauxclick=e=>{if(e.button===1){e.preventDefault();api.run('close',id);}};wrap.append(target,close);
    return row;
  }
  function drawTabs(s,l){
    const bar=$('tabs'),live=new Set(s.tabs.map(t=>t.id)),de=document.documentElement.lang.startsWith('de');
    for(const [id,row] of tabNodes)if(!live.has(id)){row.wrap.remove();tabNodes.delete(id);}
    for(let i=0;i<s.tabs.length;i++){
      const tab=s.tabs[i];let row=tabNodes.get(tab.id);
      if(!row){row=createTab(tab.id,l);tabNodes.set(tab.id,row);}
      row.tab=tab;
      const selected=tab.id===s.selected,busy=tab.busy===true,title=tab.title||tab.url||l.newTab||'+',hasURL=!!tab.url;
      if(row.selected!==selected){row.selected=selected;row.wrap.classList.toggle('active',selected);row.target.setAttribute('aria-selected',String(selected));}
      if(row.icon!==tab.icon||row.iconURL!==hasURL){row.icon=tab.icon;row.iconURL=hasURL;row.image.replaceChildren(siteIcon(tab.icon,hasURL?'globe':'page'));}
      if(row.title!==title||row.busy!==busy){
        row.title=title;row.busy=busy;row.span.textContent=title;
        row.target.setAttribute('aria-busy',String(busy));
        row.spinner.hidden=!busy;row.image.hidden=busy;
        tip(row.target,busy?title+' — '+(de?'Seite wird geladen …':'Loading page…'):title);
      }
      // Move only if order changes; don't replace the live DOM on a title,
      // route or network-state update. Preserves pointer capture and focus.
      if(bar.children[i]!==row.wrap)bar.insertBefore(row.wrap,bar.children[i]||null);
    }
    if(s.selected!==previousActive){tabNodes.get(s.selected)?.wrap.scrollIntoView({block:'nearest',inline:'nearest'});previousActive=s.selected;}
  }
  function draw(s,l,controls){
    state=s;const active=s.tabs.find(t=>t.id===s.selected);
    drawTabs(s,l);
    const books=s.bookmarks||[];const key=JSON.stringify(books);$('bookmarkBar').hidden=!s.bookmarkBar;
    if(key!==bookmarkKey){bookmarkKey=key;const list=document.createDocumentFragment();for(const b of books.slice(0,60)){const btn=document.createElement('button');btn.type='button';btn.className='bookmark';const name=document.createElement('span');name.textContent=b.title||b.url;btn.append(siteIcon(b.icon,'globe'),name);tip(btn,b.url);btn.onclick=()=>api.run('go',b.url);list.append(btn);}$('bookmarkLinks').replaceChildren(list);requestAnimationFrame(overflow);}
    $('star').classList.toggle('isSaved',s.bookmarked===true);
    const reloadLabel=s.busy?w.stop+' (Esc)':controls[3]+' (F5)',nextReloadKey=String(!!s.busy)+reloadLabel;
    if(nextReloadKey!==reloadKey){reloadKey=nextReloadKey;$('reload').replaceChildren(icon(s.busy?'stop':'reload'));tip($('reload'),reloadLabel);}
    $('pageSource').disabled=!s.url;$('whois').disabled=!s.siteInfo;const ip=s.siteInfo?.ip||'';const ipLabel=$('whoisIP');ipLabel.hidden=!ip;ipLabel.textContent=ip;ipLabel.title=ip;tip($('whois'),'WHOIS / IP'+(ip?' · '+ip:''));
    const secure=active?.url?.startsWith('https:')&&!s.certWarning;const warning=s.certWarning?(document.documentElement.lang.startsWith('de')?'Zertifikatsfehler – unsicher':'Certificate error – unsafe'):'';tip($('panel'),(active?.url?(warning||(secure?w.https:w.plain))+' · ':'')+l.title);$('panel').classList.toggle('certWarning',!!s.certWarning);$('certificateWarning').hidden=!s.certWarning;$('certificateWarning').textContent=warning; 
    const raw=s.scraper||{},sc=raw.destination==='server'&&!raw.serverAvailable&&!raw.busy&&!raw.collecting?{...raw,message:'',http:0,auto:false}:raw,badge=$('scrapeBadge'),de=document.documentElement.lang.startsWith('de');const failed=['failed','size','page','sensitive'].includes(sc.message);badge.hidden=!sc.auto&&!sc.localAuto&&!sc.busy&&!sc.collecting&&!failed&&sc.message!=='sent';badge.textContent=sc.busy?'…':failed?'!':sc.message==='sent'?'✓':sc.collecting?(sc.collected>99?'99+':String(sc.collected)):'A';$('scraper').dataset.collecting=String(!!sc.collecting);
    const message=sc.message==='sent'&&sc.destination==='local'?(de?'Lokal indexiert':'Indexed locally'):(l[sc.message]||''),collecting=sc.collecting?' · '+(de?'Gesammelte Bild-URLs: ':'Collected image URLs: ')+sc.collected+(de?' · Offline gespeichert: ':' · Cached offline: ')+(sc.cached||0)+(sc.collectionLimited?(de?' (Limit erreicht)':' (limit reached)'):'')+(sc.collectionReturn?(de?' · Zum Ausgangsprofil zurück':' · Return to starting page'):''):'';tip($('scraper'),(de?'Webseitenarchiv':'Web archive')+(sc.localAuto?(de?' · Lokal-Automodus':' · Local auto-index'):'')+collecting+(message?' · '+message+(sc.http?' ('+sc.http+')':''):''));
    if($('srScraper').textContent!==message)$('srScraper').textContent=message;$('scraper').dataset.result=sc.busy?'sending':failed?'failed':sc.message||'';
  }
  return {init,draw};
})();
