'use strict';
const $=id=>document.getElementById(id),api=window.detachedUI;
let state,last='',timer;
function draw(s){
  state=s;document.documentElement.lang=s.de?'de':'en';
  if(s.url!==last){last=s.url;$('address').value=s.url;$('address').setCustomValidity('');}
  $('back').disabled=!s.ready||!s.back;$('next').disabled=!s.ready||!s.next;$('reload').disabled=!s.ready;
  $('reload').textContent=s.busy?'×':'↻';$('reload').title=s.busy?'Esc':'F5';
  const spinner=$('loadSpinner');spinner.hidden=!s.busy;spinner.setAttribute('aria-label',s.de?'Seite wird geladen':'Loading page');
  $('navigation').setAttribute('aria-busy',String(!!s.busy));
  $('reattach').textContent=s.de?'Tab zurückholen':'Return tab';$('reattach').disabled=!s.ready;
  $('go').textContent=s.de?'Öffnen':'Go';
  $('devtools').disabled=!s.canInspect;$('devtools').textContent='DevTools';$('devtools').setAttribute('aria-pressed',String(!!s.devtools));$('devtools').title=s.de?'Entwicklerwerkzeuge (F12)':'Developer tools (F12)';
  $('warning').hidden=!s.warning&&!s.failed;$('warning').textContent=s.warning?(s.de?'Zertifikatsfehler – unsicher: ':'Certificate error – unsafe: ')+s.warning:s.failed?(s.localNetworkHint?(s.de?'Lokales Netzwerk: macOS-Zugriff unter Datenschutz & Sicherheit prüfen.':'Local network: check macOS access in Privacy & Security.'):(s.de?'Seite konnte nicht geladen werden.':'Page could not be loaded.')):'';
  $('find').hidden=!s.find.open;
  if(!s.find.open){clearTimeout(timer);$('query').value='';}
  $('query').placeholder=s.de?'Auf Seite suchen':'Find in page';
  $('count').textContent=!$('query').value?'':s.find.pending?'…':s.find.ordinal+' / '+s.find.matches;
}
function query(direction=1){clearTimeout(timer);if(state?.find.open)void api.run('findQuery',{query:$('query').value,direction});}
api.state(draw);
api.address(()=>{$('address').focus();$('address').select();});
api.find(()=>{$('find').hidden=false;$('query').focus();$('query').select();});
$('navigation').onsubmit=async e=>{e.preventDefault();if(!await api.run('go',$('address').value)){$('address').setCustomValidity(state?.de?'Ungültige Adresse':'Invalid address');$('address').reportValidity();}};
$('address').oninput=()=>$('address').setCustomValidity('');
for(const id of ['back','next','reattach','findClose','devtools'])$(id).onclick=()=>api.run(id);
$('reload').onclick=()=>api.run(state?.busy?'stop':'reload');
$('find').onsubmit=e=>{e.preventDefault();query(1);};$('previous').onclick=()=>query(-1);
$('query').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>query(),120);};
let height;new ResizeObserver(()=>{const h=Math.max(38,Math.ceil($('bar').getBoundingClientRect().height));if(h!==height){height=h;void api.run('height',h);}}).observe($('bar'));
api.run('snapshot').then(draw);
