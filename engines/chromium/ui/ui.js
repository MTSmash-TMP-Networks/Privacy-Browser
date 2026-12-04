'use strict';
const $=id=>document.getElementById(id);
const api=window.browserUI, keys=['tracker','script','image','cookie','validator','ping'], metrics=new Map();
let labels={}, open=false, last='', lastTab=null, words=[],homeSignature='',addressBox=null,findTimer=null,findVisible=false,findTab=null;
const controls={
de:['Webadresse in die Adressleiste eingeben.','Zurück','Vor','Neu laden','Öffnen','Seite konnte nicht geladen werden.'],
en:['Enter a website address in the address bar.','Back','Forward','Reload','Open','Page could not be loaded.'],
fr:['Saisissez une adresse dans la barre d’adresse.','Précédent','Suivant','Actualiser','Ouvrir','Chargement impossible.'],
es:['Introduce una dirección en la barra de direcciones.','Atrás','Adelante','Recargar','Abrir','No se pudo cargar la página.'],
it:['Inserisci un indirizzo nella barra degli indirizzi.','Indietro','Avanti','Ricarica','Apri','Pagina non disponibile.'],
nl:['Voer een webadres in de adresbalk in.','Terug','Vooruit','Vernieuwen','Openen','Pagina laden mislukt.'],
pl:['Wpisz adres strony w pasku adresu.','Wstecz','Dalej','Odśwież','Otwórz','Nie udało się wczytać strony.'],
pt:['Digite um endereço na barra de endereços.','Voltar','Avançar','Recarregar','Abrir','Falha ao carregar a página.'],
ru:['Введите адрес сайта в адресной строке.','Назад','Вперёд','Обновить','Открыть','Не удалось загрузить страницу.'],
uk:['Введіть адресу сайту в адресному рядку.','Назад','Вперед','Оновити','Відкрити','Не вдалося завантажити сторінку.'],
tr:['Adres çubuğuna bir web adresi girin.','Geri','İleri','Yenile','Aç','Sayfa yüklenemedi.'],
ja:['アドレスバーにウェブサイトのアドレスを入力します。','戻る','進む','再読み込み','開く','ページを読み込めませんでした。'],
ko:['주소 표시줄에 웹 주소를 입력하세요.','뒤로','앞으로','새로 고침','열기','페이지를 불러올 수 없습니다.'],
zh:['在地址栏中输入网址。','后退','前进','重新加载','打开','无法加载页面。'],
zh_TW:['在網址列輸入網址。','上一頁','下一頁','重新載入','開啟','無法載入頁面。'],
ar:['أدخل عنوان الموقع في شريط العناوين.','رجوع','تقدم','إعادة التحميل','فتح','تعذر تحميل الصفحة.'],
hi:['पता बार में वेबसाइट का पता दर्ज करें।','पीछे','आगे','फिर लोड करें','खोलें','पृष्ठ लोड नहीं हो सका।']};
const fields=['mode','blocked','trackers','identity','pairs','proxies','minutes','audio'];

function drawHome(s){
  const active=s.tools?.profile==='open',settings=s.tools?.homepage||{},books=active?(s.bookmarks||[]).slice(0,12):[];
  $('personalHome').hidden=!active;$('homeUnlock').hidden=active;$('openCustomHome').hidden=!active||!settings.url;
  const sig=JSON.stringify([active,books,settings]);if(sig===homeSignature)return;homeSignature=sig;
  const grid=$('homeFavorites');grid.replaceChildren();$('homeEmpty').hidden=books.length>0;
  for(const b of books){
    const card=document.createElement('button');card.type='button';card.className='home-favorite';
    const mark=document.createElement('span');mark.className='home-initial';
    mark.textContent=(b.title||b.url||'?').slice(0,1).toUpperCase();
    if(typeof b.icon==='string'&&b.icon.length<=8192&&/^data:image\/(?:png|gif|x-icon);base64,[A-Za-z0-9+/]+=*$/.test(b.icon)){
      const im=document.createElement('img');im.src=b.icon;im.alt='';im.onerror=()=>im.replaceWith(mark);card.append(im);
    }else card.append(mark);
    const title=document.createElement('strong');title.textContent=b.title||b.url;card.append(title);card.onclick=()=>api.run('go',b.url);grid.append(card);
  }
  if(!active)$('homeSearch').value='';
}
function draw(s){
  window.pbChrome.draw(s,labels,words);
  if(s.url!==last || s.selected!==lastTab){addressBox?.close();$('address').value=s.url;last=s.url;lastTab=s.selected;$('address').setCustomValidity('');}
  addressBox?.state(s);
  drawFind(s);
  $('exit').textContent=s.route||labels.systemRoute||'';
  $('back').disabled=!s.back;$('next').disabled=!s.next;$('reload').disabled=!s.url;
  $('panel').setAttribute('aria-expanded',String(s.panel&&!s.tools?.section));
  $('home').hidden=s.panel||Boolean(s.url);$('dashboard').hidden=!s.panel;drawHome(s);
  const dashboardVisible=s.panel&&!s.tools?.section;
  if(dashboardVisible&&!open) for(const key of fields)$(key).value=s.source[key];
  open=dashboardVisible;
  window.pbTools.draw(s);
  for(const [k,n] of metrics)n.textContent=String(s.counts[k]||0);
  $('status').textContent=s.busy?'…':s.sessionError?(document.documentElement.lang.startsWith('de')?'Website-Anmeldungen konnten nicht gespeichert oder geladen werden.':'Website sessions could not be saved or restored.'):s.status&&s.downloadIssue?.localNetworkHint?(document.documentElement.lang.startsWith('de')?'Lokales Netzwerk: macOS-Zugriff unter Datenschutz & Sicherheit prüfen.':'Local network: check macOS access in Privacy & Security.')+' ('+s.downloadIssue.code+')':s.status?(words[5]+(s.downloadIssue?.reason?' ('+s.downloadIssue.reason+')':s.downloadIssue?.code?' ('+s.downloadIssue.code+')':'')):s.chipTrace?.length?(document.documentElement.lang.startsWith('de')?'CHIP-Download: Details im Download-Manager':'CHIP download: see download manager'):'';
}
function drawFind(s){
  const visible=s.find?.open===true&&!s.panel;
  if(!visible||s.selected!==findTab){
    clearTimeout(findTimer);findTimer=null;
    $('pageFindInput').value='';$('pageFindCase').checked=false;
  }
  findVisible=visible;findTab=s.selected;$('findBar').hidden=!visible;
  const count=$('pageFindCount'),de=document.documentElement.lang.startsWith('de');
  count.textContent=!$('pageFindInput').value?'':s.find?.pending?'…':s.find?.matches?String(s.find.ordinal)+' / '+String(s.find.matches):(de?'Keine Treffer':'No matches');
}
function findQuery(direction=1){
  clearTimeout(findTimer);findTimer=null;
  if(!findVisible)return;
  void api.run('findQuery',{query:$('pageFindInput').value,matchCase:$('pageFindCase').checked,direction});
}
(async()=>{
  const s=await api.run('init');labels=s.language.labels;
  const code=s.language.code;
  document.documentElement.lang=code.replace('_','-');document.documentElement.dir=code==='ar'?'rtl':'ltr';
  window.pbTools.init(code);window.pbChrome.init(s.language,s.platform);
  words=controls[code]||controls[code.split('_')[0]]||controls.en;
  for(const node of document.querySelectorAll('[data-msg]'))node.textContent=labels[node.dataset.msg];
  $('new').title=labels.newTab;$('new').setAttribute('aria-label',labels.newTab);
  $('new').onclick=()=>api.run('new');
  $('applyReset').onclick=()=>{if(confirm(labels.resetText)){api.run('rotate');$('reset').open=false;}};
  $('find').placeholder=labels.find;
  $('findForm').onsubmit=async e=>{e.preventDefault();const query=$('find').value;if(query.trim()&&await api.run('findOpen')){$('pageFindInput').value=query;findQuery();}};
  api.find(()=>{addressBox?.close();$('findBar').hidden=false;$('pageFindInput').focus();$('pageFindInput').select();});
  $('pageFindInput').oninput=()=>{clearTimeout(findTimer);$('pageFindCount').textContent='…';findTimer=setTimeout(()=>findQuery(),120);};
  $('pageFindForm').onsubmit=e=>{e.preventDefault();findQuery(1);};
  $('pageFindPrev').onclick=()=>findQuery(-1);$('pageFindCase').onchange=()=>findQuery();
  $('pageFindClose').onclick=()=>api.run('findClose');
  $('pageFindInput').onkeydown=e=>{if(e.key==='Enter'&&e.shiftKey&&!e.isComposing){e.preventDefault();findQuery(-1);}};
  $('intro').textContent=words[0];
  const de=code.startsWith('de'),homeText=(d,e)=>de?d:e;
  $('pageFindInput').placeholder=homeText('Auf Seite suchen','Find in page');$('pageFindInput').setAttribute('aria-label',$('pageFindInput').placeholder);
  for(const [id,d,e] of [['pageFindPrev','Vorheriger Treffer','Previous match'],['pageFindNext','Nächster Treffer','Next match'],['pageFindClose','Suche schließen (Esc)','Close find (Esc)']]){$(id).title=homeText(d,e);$(id).setAttribute('aria-label',$(id).title);}
  $('pageFindCaseLabel').querySelector('span').textContent=homeText('Groß-/Kleinschreibung','Match case');
  $('homeSearch').placeholder=homeText('Suchen oder Webadresse eingeben','Search or enter a web address');$('homeSearch').setAttribute('aria-label',$('homeSearch').placeholder);
  $('homeSearchButton').textContent=homeText('Öffnen','Go');$('favoriteTitle').textContent=homeText('Meine Lesezeichen','My bookmarks');
  $('homeSettings').textContent=homeText('Startseite einrichten','Home settings');$('homeUnlock').textContent=homeText('Persönliches Profil öffnen','Open personal profile');
  $('homeEmpty').textContent=homeText('Gespeicherte Lesezeichen erscheinen hier nach dem Entsperren.','Saved bookmarks appear here after unlocking.');
  $('openCustomHome').textContent=homeText('Eigene Startseite öffnen','Open custom home page');
  $('homeSearchForm').onsubmit=async e=>{e.preventDefault();const value=$('homeSearch').value.trim();if(value&&await api.run('go',value))$('homeSearch').value='';};
  $('homeButton').onclick=()=>api.run('home');$('openCustomHome').onclick=()=>api.run('home');
  $('homeSettings').onclick=$('homeUnlock').onclick=()=>api.run('tool.open','profile');
  [$('back'),$('next'),$('reload')].forEach((n,i)=>{n.title=words[i+1];n.setAttribute('aria-label',words[i+1]);});
  for(const k of keys){const box=document.createElement('div'),value=document.createElement('strong'),name=document.createElement('span');box.className='metric';name.textContent=labels['count_'+k];box.append(value,name);$('metrics').append(box);metrics.set(k,value);}
  addressBox=window.pbAddress.init({input:$('address'),list:$('addressSuggestions'),api,de,invalid:labels.invalid});
  draw(s);api.state(draw);api.address(()=>{addressBox.close();$('address').focus();$('address').select();});$('address').focus();
  for(const id of ['back','next','panel'])$(id).onclick=()=>api.run(id);
  $('addressForm').onsubmit=e=>{e.preventDefault();void addressBox.submit();};
  $('settings').onsubmit=async e=>{e.preventDefault();const config=Object.fromEntries(fields.map(k=>[k,k==='minutes'?Number($(k).value):$(k).value]));if(config.proxies!==(await api.run('snapshot')).source.proxies&&!confirm(labels.resetText))return;$('feedback').textContent=labels[await api.run('save',config)?'saved':'invalid'];};
  setInterval(async()=>{if(open)draw(await api.run('snapshot'));},700);
})().catch(()=>{$('status').textContent='Privacy Browser · UI unavailable';});
