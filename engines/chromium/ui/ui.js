'use strict';
const $=id=>document.getElementById(id);
const api=window.browserUI, keys=['tracker','script','image','cookie','validator','ping'], metrics=new Map();
let labels={}, open=false, last='', lastTab=null, words=[];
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

function draw(s){
  window.pbChrome.draw(s,labels,words);
  if(s.url!==last || s.selected!==lastTab){$('address').value=s.url;last=s.url;lastTab=s.selected;$('address').setCustomValidity('');}
  $('exit').textContent=s.route||labels.systemRoute||'';
  $('back').disabled=!s.back;$('next').disabled=!s.next;$('reload').disabled=!s.url;
  $('panel').setAttribute('aria-expanded',String(s.panel&&!s.tools?.section));
  $('home').hidden=s.panel||Boolean(s.url);$('dashboard').hidden=!s.panel;
  const dashboardVisible=s.panel&&!s.tools?.section;
  if(dashboardVisible&&!open) for(const key of fields)$(key).value=s.source[key];
  open=dashboardVisible;
  window.pbTools.draw(s);
  for(const [k,n] of metrics)n.textContent=String(s.counts[k]||0);
  $('status').textContent=s.busy?'…':s.sessionError?(document.documentElement.lang.startsWith('de')?'Website-Anmeldungen konnten nicht gespeichert oder geladen werden.':'Website sessions could not be saved or restored.'):s.status?(words[5]+(s.downloadIssue?.reason?' ('+s.downloadIssue.reason+')':s.downloadIssue?.code?' ('+s.downloadIssue.code+')':'')):'';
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
  $('findForm').onsubmit=e=>{e.preventDefault();api.run('find',$('find').value);};
  api.find(()=>$('find').focus());
  $('intro').textContent=words[0];
  [$('back'),$('next'),$('reload')].forEach((n,i)=>{n.title=words[i+1];n.setAttribute('aria-label',words[i+1]);});
  for(const k of keys){const box=document.createElement('div'),value=document.createElement('strong'),name=document.createElement('span');box.className='metric';name.textContent=labels['count_'+k];box.append(value,name);$('metrics').append(box);metrics.set(k,value);}
  draw(s);api.state(draw);api.address(()=>{$('address').focus();$('address').select();});$('address').focus();
  for(const id of ['back','next','panel'])$(id).onclick=()=>api.run(id);
  $('addressForm').onsubmit=async e=>{e.preventDefault();if(!await api.run('go',$('address').value)){$('address').setCustomValidity(labels.invalid);$('address').reportValidity();}};
  $('address').oninput=()=>$('address').setCustomValidity('');
  $('settings').onsubmit=async e=>{e.preventDefault();const config=Object.fromEntries(fields.map(k=>[k,k==='minutes'?Number($(k).value):$(k).value]));if(config.proxies!==(await api.run('snapshot')).source.proxies&&!confirm(labels.resetText))return;$('feedback').textContent=labels[await api.run('save',config)?'saved':'invalid'];};
  setInterval(async()=>{if(open)draw(await api.run('snapshot'));},700);
})().catch(()=>{$('status').textContent='Privacy Browser · UI unavailable';});
