// SPDX-License-Identifier: MIT
'use strict';
function restrictSurface(approved,cores) {
  const hide=(o,key)=>{if(o && key in o)try{Object.defineProperty(o,key,{value:undefined,configurable:false,writable:false});}catch{}};
  for(const name of ['RTCPeerConnection','webkitRTCPeerConnection','RTCDataChannel','MediaRecorder',
    'SpeechRecognition','webkitSpeechRecognition'])hide(globalThis,name);
  if(!approved.includes(globalThis.location.origin))
    for(const name of ['AudioContext','webkitAudioContext','OfflineAudioContext','webkitOfflineAudioContext'])hide(globalThis,name);
  const device=globalThis.navigator?.mediaDevices;
  if(device)for(const name of ['getUserMedia','getDisplayMedia','selectAudioOutput'])hide(Object.getPrototypeOf(device),name);
  const proto=globalThis.navigator && Object.getPrototypeOf(navigator);
  if(proto && 'hardwareConcurrency' in proto)try{Object.defineProperty(proto,'hardwareConcurrency',{get:()=>cores,configurable:false});}catch{}
}

// This function is deliberately self-contained: it also runs in an isolated world.
function loginForm(expected, values, options = {}) {
  if (location.protocol !== 'https:' || location.origin !== expected || window !== top) return null;
  const attr=(e,k)=>e?.getAttribute?.(k)||'';
  const text=e=>[e?.name,e?.id,e?.autocomplete,e?.placeholder,attr(e,'aria-label'),attr(e,'title'),...attr(e,'aria-labelledby').split(/\s+/).filter(Boolean).map(id=>e?.getRootNode?.()?.getElementById?.(id)?.textContent||''),...Array.from(e?.labels||[],l=>l.textContent)].filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').slice(0,2048);
  const label=e=>[e?.textContent,e?.value,text(e)].filter(Boolean).join(' ');
  const login=/\b(?:log[\s_-]*in|logon|sign[\s_-]*in|anmeld(?:en|ung)|einloggen|connexion|authentica(?:te|tion)|iniciar sesi[oó]n)\b/i;
  const next=/\b(?:weiter|fortfahren|continue|next|suivant|siguiente)\b/i;
  const reject=/\b(?:register|registration|registrieren|registrierung|sign[\s_-]*up|create[\s_-]*(?:an[\s_-]*)?account|konto[\s_-]*erstellen|reset[\s_-]*(?:your[\s_-]*)?password|change[\s_-]*(?:your[\s_-]*)?password|passwort[\s_-]*(?:ändern|zurücksetzen))\b/i;
  const badPassword=e=>/new-password|one-time-code/i.test(e.autocomplete)||/(?:confirm|repeat|verify|new|wiederhol|bestätig|neu)[\s_-]*(?:password|passwd|passwort)|(?:password|passwd|passwort)[\s_-]*(?:confirm|repeat|new|2|wiederhol|bestätig|neu)|\b(?:otp|tan|pushtan|chiptan|smstan|captcha|passcode|verification[\s_-]*code|security[\s_-]*code|einmalcode)\b/i.test(text(e).replace(/[_-]/g,' '))||(pinLike(e)&&!bankPIN(e));
  const visible=e=>e instanceof HTMLInputElement&&!e.disabled&&e.isConnected!==false&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).display!=='none'&&(!e.checkVisibility||e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))&&!e.closest?.('[hidden],[inert],[aria-hidden="true"]');
  const safeAction=raw=>{try{return new URL(raw||location.href,location.href).origin===expected;}catch{return false;}};
  const query=(root,sel)=>Array.from(root?.querySelectorAll?.(sel)||[]);
  // A reusable login PIN differs from a TAN. Apply the same semantic checks
  // on every exact HTTPS origin. No hidden application state or storage reads.
  const pinLike=e=>/\b(?:pin|bankingpin|onlinebankingpin|pin[0-9]+|newpin|oldpin|confirmpin|repeatpin|neuepin|pinchange|pinreset)\b/i.test(text(e).replace(/[_-]/g,' '));
  function bankPIN(e){
    if(!expected.startsWith('https://')||location.origin!==expected||!pinLike(e)||!(e instanceof HTMLInputElement)||e.type!=='password'||!visible(e)||e.readOnly)return null;
    const norm=s=>String(s||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
    const descriptor=norm(text(e));
    const oneTime=/\b(?:tan|pushtan|chiptan|smstan|push\s+tan|chip\s+tan|sms\s+tan|otp|captcha|passcode|einmalcode|verification\s*code|security\s*code|freigabecode|bestätigungscode|karten\s*pin|card\s*pin|debit\s*pin|credit\s*pin|atm\s*pin|transaction\s*pin|payment\s*pin|authorization\s*pin|authorisation\s*pin|device\s*pin|app\s*pin|mobile\s*pin|unlock\s*pin|setup\s*pin|one\s*time\s*pin|temporary\s*pin|verification\s*pin|security\s*pin)\b/i;
    const change=/\b(?:new|old|repeat|confirm|verify|change|reset|neu(?:e[nrms]?)?|alte[rn]?|wiederhol(?:en|ung)?|bestätig(?:en|ung)?|(?:änder|aender)(?:n|ung)?|zurücksetzen|vergessen)[\s_-]*pin\b|\bpin[\s_-]*(?:new|old|repeat|confirm|verify|change|reset|neu|alt|wiederhol(?:en|ung)?|bestätig(?:en|ung)?|(?:änder|aender)(?:n|ung)?|zurücksetzen|vergessen|[23])\b/i;
    const forbidden=s=>oneTime.test(s)||change.test(s)||reject.test(s);
    if(forbidden(descriptor)||/new-password|one-time-code/i.test(e.autocomplete))return null;
    // A bare PIN name alone is not enough: require a reusable-login hint.
    const explicit=/\b(?:(?:online\s*|internet\s*)?banking\s*pin|online\s*pin|login\s*pin|anmelde\s*pin|sign\s*in\s*pin|bankingpin|onlinebankingpin)\b/i.test(descriptor)||e.autocomplete?.split(/\s+/).includes('current-password');
    if(!explicit)return null;
    const form=e.form||e.closest?.('form')||null;
    const route=s=>{try{return norm(decodeURIComponent(new URL(s||location.href,location.href).pathname));}catch{return 'reset pin';}};
    const unsafeRoute=s=>forbidden(s)||/\b(?:freigabe|entsperren|recovery|recover|reset|transaction|transfer|ueberweisung|überweisung|payment|authorize|authorise|verification|challenge|activation|activate|unlock|enroll|enrol|registration|zugangsdaten vergessen)\b/i.test(s);
    if(unsafeRoute(route(location.href))||form&&(!safeAction(form.action)||unsafeRoute(route(form.action))||forbidden(norm([form.id,attr(form,'name'),attr(form,'aria-label')].join(' ')))))return null;
    const show=n=>!!n&&n.isConnected!==false&&!n.disabled&&!!n.getClientRects?.().length&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))&&!n.closest?.('[hidden],[inert],[aria-hidden="true"]');
    const loginButton=b=>show(b)&&/^(?:anmelden|einloggen|login|log in|sign in|inloggen|connexion|se connecter|iniciar sesión|acceder|accedi|entrar)$/i.test(String(b.textContent||b.value||attr(b,'aria-label')).trim())&&(!b.hasAttribute?.('formaction')||safeAction(attr(b,'formaction')))&&(!b.form||b.form===form);
    if(options.submitter&&!loginButton(options.submitter))return null;
    if(options.kind==='click'&&options.target&&!loginButton(options.target))return null;
    const accountLabel=/^(?:anmeldename|legitimations[\s_-]*id|benutzername|kundennummer|username|user[\s_-]*id|login[\s_-]*name|customer[\s_-]*(?:id|number)|account[\s_-]*(?:id|name)|gebruikersnaam|identifiant)\s*:?\s*$/i;
    const clean=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=128&&!/[\r\n\x00-\x1f]/.test(v.trim())&&!/^(?:ändern|bearbeiten|anzeigen|anmelden|weiter|anmeldename|legitimations-id)$/i.test(v.trim())?v.trim():'';
    function shownAccount(n){
      if(!show(n)||n.matches?.('button,a,input,select,textarea,[role=button]')||n.querySelector?.('button,a,input,select,textarea,[role=button]'))return '';
      return clean(n.innerText??n.textContent);
    }
    for(let n=e.parentElement||form,i=0;n&&n!==document.body&&n!==document.documentElement&&i<12;n=n.parentElement,i++){
      const fields=[...new Set([...query(n,'input'),...(n===form?Array.from(form.elements||[]):[])])].filter(x=>x instanceof HTMLInputElement);
      if(!fields.includes(e))continue;
      if(fields.some(x=>x!==e&&(x.type==='password'||visible(x)&&(oneTime.test(norm(text(x)))||change.test(norm(text(x)))||/one-time-code|new-password/i.test(x.autocomplete)))))return null;
      const buttons=[...new Set([...query(n,'button,input[type=submit],input[type=button],[role=button]'),...(n===form?Array.from(form.elements||[]).filter(x=>['submit','button','image'].includes(x.type)):[])])];
      if(!buttons.some(loginButton))continue;
      if(form&&Array.from(form.elements||[]).some(x=>x.hasAttribute?.('formaction')&&!safeAction(attr(x,'formaction'))))return null;
      const accounts=new Set();
      for(const field of fields){
        if(field===e||field.disabled||field.form&&field.form!==form||!['text','email','tel','number','hidden'].includes(field.type))continue;
        if(!/\b(?:anmelde[\s_-]*name|legitimations[\s_-]*id|login[\s_-]*name|user[\s_-]*(?:name|id)|benutzer(?:name|kennung)?|kundennummer|customer[\s_-]*(?:id|number)|account[\s_-]*(?:id|name)|gebruikersnaam|identifiant)\b/i.test(text(field))&&!field.autocomplete?.split(/\s+/).includes('username'))continue;
        if(field.type==='hidden'&&!field.autocomplete?.split(/\s+/).includes('username')&&!/^(?:loginname|anmeldename|legitimationsid|username|userid|benutzername|kundennummer|customerid|customer_number|accountid)$/i.test(field.name||''))continue;
        if(field.type!=='hidden'&&!visible(field))continue;
        const v=clean(field.value);if(v)accounts.add(v);
      }
      // Only a value adjacent to a visible exact account label in the local
      // login container is eligible, not general page text or web storage.
      for(const tag of query(n,'label,dt,span,div,p,strong').slice(0,300)){
        if(!show(tag)||!accountLabel.test(String(tag.textContent||'').trim()))continue;
        const v=shownAccount(tag.nextElementSibling)||
          (tag.parentElement&&accountLabel.test(String(tag.parentElement.textContent||'').trim())?shownAccount(tag.parentElement.nextElementSibling):'');
        if(v)accounts.add(v);
      }
      if(accounts.size>1)return null;
      if(accounts.size===1)return {account:[...accounts][0]};
    }
    return null;
  }
  const roots=[document];
  // Traverse open component roots only; never pierce a closed shadow root or frame.
  for(let i=0;i<roots.length&&i<128;i++)for(const el of query(roots[i],'*'))if(el.shadowRoot&&!roots.includes(el.shadowRoot)&&roots.length<128)roots.push(el.shadowRoot);
  const inputs=[...new Set(roots.flatMap(r=>query(r,'input')))].filter(e=>e instanceof HTMLInputElement);
  const all=inputs.filter(e=>e.type==='password'&&visible(e)&&!e.readOnly);
  let active=options.target||document.activeElement;
  while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;
  const owner=e=>e?.form||e?.closest?.('form')||null;
  const root=e=>e?.getRootNode?.()||document;
  const sameScope=(a,b)=>owner(a)?owner(a)===owner(b):!owner(b)&&root(a)===root(b);
  const localScope=e=>{
    if(owner(e))return owner(e);
    for(let node=e?.parentElement;node&&node!==document.body&&node!==document.documentElement;node=node.parentElement){
      const list=query(node,'input').filter(f=>f instanceof HTMLInputElement&&sameScope(e,f));
      if(list.some(f=>f.type==='password'&&visible(f))&&(list.some(f=>userScore(f)>0)||node.matches?.('[role=form],[role=dialog],dialog')))return node;
    }
    return root(e);
  };
  const fieldsFor=e=>{const f=owner(e);if(f)return Array.from(f.elements||[]);const scope=localScope(e);return inputs.filter(x=>sameScope(e,x)&&(scope===root(e)||scope.contains(x)));};
  const controlsFor=e=>owner(e)?fieldsFor(e):query(localScope(e),'button,input[type=submit],input[type=button],[role=button]');
  const safeScope=e=>{
    const f=owner(e),fields=fieldsFor(e),controls=controlsFor(e);
    if(f&&(!safeAction(f.action)||reject.test([f.id,attr(f,'name'),attr(f,'aria-label'),new URL(f.action||location.href,location.href).pathname].join(' '))))return false;
    if(reject.test(location.pathname||new URL(location.href).pathname))return false;
    if([...fields,...controls].some(c=>c.hasAttribute?.('formaction')&&!safeAction(attr(c,'formaction'))))return false;
    const submit=controls.filter(c=>['submit','image'].includes(c.type));
    if(submit.some(c=>reject.test(label(c)))&&!submit.some(c=>login.test(label(c))))return false;
    return !fields.some(c=>c.type==='password'&&badPassword(c));
  };
  const userScore=e=>{
    if(!visible(e)||!['text','email','tel','number'].includes(e.type)||/one-time-code|new-password|cc-|address|postal-code|given-name|family-name/i.test(e.autocomplete)||/\b(?:captcha|search|otp|verification|first[\s_-]*name|last[\s_-]*name|vorname|nachname)\b/i.test(text(e)))return 0;
    if(e.autocomplete?.split(/\s+/).includes('username'))return 5;
    if(e.autocomplete?.split(/\s+/).includes('email')||/\b(?:user(?:[\s_-]*name|[\s_-]*id)?|log(?:in|on)(?:[\s_-]*(?:name|id))?|e[\s_-]*mail|anmelde[\s_-]*name|legitimations[\s_-]*id|benutzer(?:name|kennung)?|account(?:[\s_-]*(?:id|name))?|kundennummer|identifier|identifiant|telefon(?:nummer)?|phone|mobile|matrikelnummer)\b/i.test(text(e)))return 4;
    if(['email','tel'].includes(e.type))return 3;
    return e.type==='text'?1:0;
  };
  let candidates=all;
  if(active instanceof HTMLFormElement)candidates=all.filter(e=>owner(e)===active);
  else if(active instanceof HTMLInputElement||options.target)candidates=all.filter(e=>sameScope(active,e));
  // A focus in an unrelated search field must not choose another login.
  if(candidates.length!==1&&all.length)return null;
  const password=candidates[0];
  let username=null,identityHint=null;
  if(password){
    if(!safeScope(password)||badPassword(password))return null;
    const fields=fieldsFor(password);
    if(fields.filter(e=>e.type==='password'&&visible(e)&&!e.readOnly).length!==1)return null;
    const eligible=fields.filter(e=>userScore(e)>0&&(userScore(e)>=4||Boolean(e.compareDocumentPosition(password)&Node.DOCUMENT_POSITION_FOLLOWING)));
    if(eligible.length){const high=Math.max(...eligible.map(userScore)),best=eligible.filter(e=>userScore(e)===high);if(best.length!==1)return null;username=best[0];}
    const hints=fields.filter(e=>e instanceof HTMLInputElement&&['hidden','text','email','tel','number'].includes(e.type)&&
      (e.type==='hidden'||!visible(e))&&!e.disabled&&e.autocomplete?.split(/\s+/).includes('username')&&e.value&&e.value.length<=512);
    if(new Set(hints.map(e=>e.value)).size>1||username?.value&&hints.some(e=>e.value!==username.value))return null;
    identityHint=hints[0]||null;
    const bank=bankPIN(password);
    if(bank){
      // Never fill a PIN for another account, even if it is the only saved login.
      if(username?.value&&username.value!==bank.account||identityHint&&identityHint.value!==bank.account)return null;
      identityHint={value:bank.account};
      username=null; // Do not write to an identifier on the PIN step.
    }
    const current=password.autocomplete?.split(/\s+/).includes('current-password');
    if(!username&&!identityHint&&!current)return null;
    if(options.kind==='click'){
      const button=options.target;
      if(!button||button.disabled||owner(button)!==owner(password)||reject.test(label(button))||(!(owner(password)&&['submit','image'].includes(button.type))&&!login.test(label(button))))return null;
    }
    if(options.kind==='enter'&&active!==password&&active!==username)return null;
    if(options.submitter?.hasAttribute?.('formaction')&&!safeAction(attr(options.submitter,'formaction')))return null;
  }else{
    // Username-first flows: fill an explicitly identified account field, only
    // in a recognizable login context. No password is passed to this document.
    if(values===null||options.passwordPhase||options.verify)return null;
    const users=inputs.filter(e=>userScore(e)>=3&&!e.readOnly&&safeScope(e)&&!fieldsFor(e).some(f=>f.type==='password'&&visible(f))&&
      (login.test(location.pathname||new URL(location.href).pathname)||login.test(owner(e)?.id||'')||
       (owner(e)&&login.test(new URL(owner(e).action||location.href,location.href).pathname))||
       controlsFor(e).some(c=>login.test(label(c)))||(e.autocomplete?.split(/\s+/).includes('username')&&controlsFor(e).some(c=>next.test(label(c))))));
    if(users.length!==1)return null;
    username=users[0];
  }
  if(values===null){
    if(!password?.value||password.value.length>4096||(username?.value.length||0)>512)return null;
    return {origin:expected,username:username?.value||identityHint?.value||'',password:password.value};
  }
  if(options.accountProbe)return password&&!password.value?(username?.value||identityHint?.value||null):null;
  if(options.probe)return password?!password.value:!!username&&!username.value;
  if(options.requireAccount&&((username?.value||identityHint?.value||'')!==values?.username))return null;
  if(identityHint&&identityHint.value!==values?.username)return null;
  if(username?.readOnly&&username.value!==values?.username)return null;
  if (!values || typeof values.username!=='string' || typeof values.password!=='string') return null;
  const seen=globalThis.__pbFilledFields ||= new WeakSet();
  const attempts=globalThis.__pbFillAttempts ||= new WeakMap();
  if(!globalThis.__pbEditedFields){
    const edited=globalThis.__pbEditedFields=new WeakSet();
    const remember=e=>{if(e.isTrusted && e.target instanceof HTMLInputElement)edited.add(e.target);};
    document.addEventListener?.('beforeinput',remember,true);
    document.addEventListener?.('input',remember,true);
  }
  const edited=globalThis.__pbEditedFields;
  if(options.prepare&&!options.auto&&password)edited.delete(password);
  // Read-back is deliberately separate from writing. Never return a password
  // to the browser UI; only report whether the active form retained it.
  if(options.verify){
    if((username && username.value!==values.username)||edited.has(password))return null;
    if(password.value===values.password && values.password){seen.add(password);return true;}
    return !password.value && !seen.has(password) ? 'password-rejected' : null;
  }
  if(!password){
    if(!username||!values.username||username.readOnly||edited.has(username)||seen.has(username)||username.value)return null;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(username,values.username);
    username.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
    if(username.isConnected!==false)username.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
    seen.add(username);return 'identifier-filled';
  }
  if (options.auto) {
    if (seen.has(password) || edited.has(password) || password.value || (attempts.get(password)||0)>=2 ||
        (username?.value && username.value!==values.username) || (username&&edited.has(username)&&username.value!==values.username)) return null;
    if (username && !values.username) return null;
  }
  if(options.passwordPhase && edited.has(password))return null;
  if(options.retry && password.value)return null;
  // Re-check the account after username events: reactive frameworks can
  // replace the password input or reset its value while handling those events.
  if (options.passwordPhase && username && username.value!==values.username) return null;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  const emit = field => {
    const event=typeof InputEvent==='function' ? new InputEvent('input',{bubbles:true,composed:true,inputType:'insertReplacementText'}) : new Event('input',{bubbles:true,composed:true});
    field.dispatchEvent(event);
    if(field.isConnected!==false)field.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
  };
  if (username && username.value!==values.username) {
    setter.call(username,values.username);
    emit(username);
    if (options.deferPassword) return 'username-ready';
    // In synchronous callers, resolve the form again without using stale nodes.
    return loginForm(expected,values,{...options,passwordPhase:true});
  }
  if(options.prepare)return 'password-ready';
  if (!values.password) return null;
  if(options.auto)attempts.set(password,(attempts.get(password)||0)+1);
  if(password.value!==values.password){
    setter.call(password,values.password);
    emit(password);
  }
  // Browser callers re-resolve the live field after a short settling period,
  // including when event handlers replaced the original input synchronously.
  if(options.deferCommit)return 'password-written';
  if(password.isConnected===false || password.value!==values.password ||
      (username && (username.isConnected===false || username.value!==values.username)))return null;
  seen.add(password);
  return true;
}

// Capture is intentionally separate from autofill. It may recognize additional
// layouts, but never injects a secret into them. Only the sandbox preload or an
// explicit browser-chrome command calls this helper.
function captureLogin(expected, options = {}) {
  if(location.protocol!=='https:' || location.origin!==expected || window!==top)return null;
  const attr=(e,k)=>e?.getAttribute?.(k)||'';
  const text=e=>[e?.name,e?.id,e?.autocomplete,e?.placeholder,attr(e,'aria-label'),attr(e,'title'),
    ...attr(e,'aria-labelledby').split(/\s+/).filter(Boolean).map(id=>e?.getRootNode?.()?.getElementById?.(id)?.textContent||''),...Array.from(e?.labels||[],l=>l.textContent)].filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').slice(0,2048);
  const label=e=>[e?.textContent,e?.value,text(e),...attr(e,'aria-labelledby').split(/\s+/).filter(Boolean).map(id=>e?.getRootNode?.()?.getElementById?.(id)?.textContent||'')].filter(Boolean).join(' ').slice(0,2048);
  const login=/\b(?:log[\s_-]*in|sign[\s_-]*in|anmeld(?:en|ung)|einloggen|connexion|se connecter|iniciar sesi[oó]n|accedi|entrar|inloggen|authentica(?:te|tion)|logon)\b|登录|登入|ログイン|로그인/i;
  const next=/\b(?:weiter|fortfahren|continue|next|suivant|continuer|siguiente|continuar|avanti|volgende)\b|下一步|次へ/i;
  const reject=/\b(?:sign[\s_-]*up|register|registration|registrieren|registrierung|create[\s_-]*(?:an[\s_-]*)?account|konto[\s_-]*erstellen|reset[\s_-]*(?:your[\s_-]*)?password|change[\s_-]*(?:your[\s_-]*)?password|passwort[\s_-]*(?:ändern|zurücksetzen|vergessen)|forgot[\s_-]*(?:your[\s_-]*)?password|logout|log[\s_-]*out|sign[\s_-]*out)\b/i;
  const badPassword=e=>/new-password|one-time-code/i.test(e.autocomplete)||
    /(?:confirm|repeat|verify|new|wiederhol|bestätig|neu)[\s_-]*(?:password|passwd|passwort)|(?:password|passwd|passwort)[\s_-]*(?:confirm|repeat|new|2|wiederhol|bestätig|neu)|\b(?:otp|tan|pushtan|chiptan|smstan|captcha|verification[\s_-]*code|security[\s_-]*code|einmalcode|passcode)\b/i.test(text(e).replace(/[_-]/g,' '))||(pinLike(e)&&!bankPIN(e));
  const badUser=e=>/one-time-code|new-password|cc-|street-address|address-line|address-level|postal-code|given-name|family-name/i.test(e.autocomplete)||
    /\b(?:captcha|search|otp|verification|first[\s_-]*name|last[\s_-]*name|vorname|nachname|postal|zip|security[\s_-]*code)\b/i.test(text(e));
  const visible=e=>e instanceof HTMLInputElement&&!e.disabled&&e.isConnected!==false&&e.getClientRects().length>0&&
    getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).display!=='none'&&
    (!e.checkVisibility||e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))&&!e.closest?.('[hidden],[inert],[aria-hidden="true"]');
  const safeAction=raw=>{try{return new URL(raw||location.href,location.href).origin===expected;}catch{return false;}};
  const query=(root,s)=>Array.from(root?.querySelectorAll?.(s)||[]);
  // A reusable login PIN differs from a TAN. Apply the same semantic checks
  // on every exact HTTPS origin. No hidden application state or storage reads.
  const pinLike=e=>/\b(?:pin|bankingpin|onlinebankingpin|pin[0-9]+|newpin|oldpin|confirmpin|repeatpin|neuepin|pinchange|pinreset)\b/i.test(text(e).replace(/[_-]/g,' '));
  function bankPIN(e){
    if(!expected.startsWith('https://')||location.origin!==expected||!pinLike(e)||!(e instanceof HTMLInputElement)||e.type!=='password'||!visible(e)||e.readOnly)return null;
    const norm=s=>String(s||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
    const descriptor=norm(text(e));
    const oneTime=/\b(?:tan|pushtan|chiptan|smstan|push\s+tan|chip\s+tan|sms\s+tan|otp|captcha|passcode|einmalcode|verification\s*code|security\s*code|freigabecode|bestätigungscode|karten\s*pin|card\s*pin|debit\s*pin|credit\s*pin|atm\s*pin|transaction\s*pin|payment\s*pin|authorization\s*pin|authorisation\s*pin|device\s*pin|app\s*pin|mobile\s*pin|unlock\s*pin|setup\s*pin|one\s*time\s*pin|temporary\s*pin|verification\s*pin|security\s*pin)\b/i;
    const change=/\b(?:new|old|repeat|confirm|verify|change|reset|neu(?:e[nrms]?)?|alte[rn]?|wiederhol(?:en|ung)?|bestätig(?:en|ung)?|(?:änder|aender)(?:n|ung)?|zurücksetzen|vergessen)[\s_-]*pin\b|\bpin[\s_-]*(?:new|old|repeat|confirm|verify|change|reset|neu|alt|wiederhol(?:en|ung)?|bestätig(?:en|ung)?|(?:änder|aender)(?:n|ung)?|zurücksetzen|vergessen|[23])\b/i;
    const forbidden=s=>oneTime.test(s)||change.test(s)||reject.test(s);
    if(forbidden(descriptor)||/new-password|one-time-code/i.test(e.autocomplete))return null;
    // A bare PIN name alone is not enough: require a reusable-login hint.
    const explicit=/\b(?:(?:online\s*|internet\s*)?banking\s*pin|online\s*pin|login\s*pin|anmelde\s*pin|sign\s*in\s*pin|bankingpin|onlinebankingpin)\b/i.test(descriptor)||e.autocomplete?.split(/\s+/).includes('current-password');
    if(!explicit)return null;
    const form=e.form||e.closest?.('form')||null;
    const route=s=>{try{return norm(decodeURIComponent(new URL(s||location.href,location.href).pathname));}catch{return 'reset pin';}};
    const unsafeRoute=s=>forbidden(s)||/\b(?:freigabe|entsperren|recovery|recover|reset|transaction|transfer|ueberweisung|überweisung|payment|authorize|authorise|verification|challenge|activation|activate|unlock|enroll|enrol|registration|zugangsdaten vergessen)\b/i.test(s);
    if(unsafeRoute(route(location.href))||form&&(!safeAction(form.action)||unsafeRoute(route(form.action))||forbidden(norm([form.id,attr(form,'name'),attr(form,'aria-label')].join(' ')))))return null;
    const show=n=>!!n&&n.isConnected!==false&&!n.disabled&&!!n.getClientRects?.().length&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))&&!n.closest?.('[hidden],[inert],[aria-hidden="true"]');
    const loginButton=b=>show(b)&&/^(?:anmelden|einloggen|login|log in|sign in|inloggen|connexion|se connecter|iniciar sesión|acceder|accedi|entrar)$/i.test(String(b.textContent||b.value||attr(b,'aria-label')).trim())&&(!b.hasAttribute?.('formaction')||safeAction(attr(b,'formaction')))&&(!b.form||b.form===form);
    if(options.submitter&&!loginButton(options.submitter))return null;
    if(options.kind==='click'&&options.target&&!loginButton(options.target))return null;
    const accountLabel=/^(?:anmeldename|legitimations[\s_-]*id|benutzername|kundennummer|username|user[\s_-]*id|login[\s_-]*name|customer[\s_-]*(?:id|number)|account[\s_-]*(?:id|name)|gebruikersnaam|identifiant)\s*:?\s*$/i;
    const clean=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=128&&!/[\r\n\x00-\x1f]/.test(v.trim())&&!/^(?:ändern|bearbeiten|anzeigen|anmelden|weiter|anmeldename|legitimations-id)$/i.test(v.trim())?v.trim():'';
    function shownAccount(n){
      if(!show(n)||n.matches?.('button,a,input,select,textarea,[role=button]')||n.querySelector?.('button,a,input,select,textarea,[role=button]'))return '';
      return clean(n.innerText??n.textContent);
    }
    for(let n=e.parentElement||form,i=0;n&&n!==document.body&&n!==document.documentElement&&i<12;n=n.parentElement,i++){
      const fields=[...new Set([...query(n,'input'),...(n===form?Array.from(form.elements||[]):[])])].filter(x=>x instanceof HTMLInputElement);
      if(!fields.includes(e))continue;
      if(fields.some(x=>x!==e&&(x.type==='password'||visible(x)&&(oneTime.test(norm(text(x)))||change.test(norm(text(x)))||/one-time-code|new-password/i.test(x.autocomplete)))))return null;
      const buttons=[...new Set([...query(n,'button,input[type=submit],input[type=button],[role=button]'),...(n===form?Array.from(form.elements||[]).filter(x=>['submit','button','image'].includes(x.type)):[])])];
      if(!buttons.some(loginButton))continue;
      if(form&&Array.from(form.elements||[]).some(x=>x.hasAttribute?.('formaction')&&!safeAction(attr(x,'formaction'))))return null;
      const accounts=new Set();
      for(const field of fields){
        if(field===e||field.disabled||field.form&&field.form!==form||!['text','email','tel','number','hidden'].includes(field.type))continue;
        if(!/\b(?:anmelde[\s_-]*name|legitimations[\s_-]*id|login[\s_-]*name|user[\s_-]*(?:name|id)|benutzer(?:name|kennung)?|kundennummer|customer[\s_-]*(?:id|number)|account[\s_-]*(?:id|name)|gebruikersnaam|identifiant)\b/i.test(text(field))&&!field.autocomplete?.split(/\s+/).includes('username'))continue;
        if(field.type==='hidden'&&!field.autocomplete?.split(/\s+/).includes('username')&&!/^(?:loginname|anmeldename|legitimationsid|username|userid|benutzername|kundennummer|customerid|customer_number|accountid)$/i.test(field.name||''))continue;
        if(field.type!=='hidden'&&!visible(field))continue;
        const v=clean(field.value);if(v)accounts.add(v);
      }
      // Only a value adjacent to a visible exact account label in the local
      // login container is eligible, not general page text or web storage.
      for(const tag of query(n,'label,dt,span,div,p,strong').slice(0,300)){
        if(!show(tag)||!accountLabel.test(String(tag.textContent||'').trim()))continue;
        const v=shownAccount(tag.nextElementSibling)||
          (tag.parentElement&&accountLabel.test(String(tag.parentElement.textContent||'').trim())?shownAccount(tag.parentElement.nextElementSibling):'');
        if(v)accounts.add(v);
      }
      if(accounts.size>1)return null;
      if(accounts.size===1)return {account:[...accounts][0]};
    }
    return null;
  }
  const active=options.kind==='manual'?document.activeElement:null;
  const anchor=options.target||(active instanceof HTMLInputElement&&active.type==='password'?active:null);
  const observing=options.kind==='observe';
  if(observing&&(!(anchor instanceof HTMLInputElement)||anchor.type!=='password'||!visible(anchor)))return null;
  let form=anchor instanceof HTMLFormElement?anchor:anchor?.form||anchor?.closest?.('form')||null;
  const root=anchor?.getRootNode?.()||document;
  const controls=s=>[...new Set([...query(s,'button,input[type=submit],input[type=button],[role=button],a'),...(s instanceof HTMLFormElement?Array.from(s.elements||[]).filter(e=>['submit','button','image'].includes(e.type)):[])])];
  const userScore=e=>{
    if(!visible(e)||!['text','email','tel','number'].includes(e.type)||badUser(e))return 0;
    const t=text(e);
    if(/(?:^|\s)username(?:\s|$)/i.test(e.autocomplete))return 5;
    if(/(?:^|\s)email(?:\s|$)/i.test(e.autocomplete))return 4;
    if(/\b(?:user(?:[\s_-]*name|[\s_-]*id)?|log(?:in|on)(?:[\s_-]*(?:name|id))?|e[\s_-]*mail|anmelde[\s_-]*name|legitimations[\s_-]*id|benutzer(?:name|kennung)?|account(?:[\s_-]*(?:id|name))?|kundennummer|mitarbeiter(?:nummer|kennung)|identifier|identifiant|telefon(?:nummer)?|phone(?:[\s_-]*number)?|mobile|matrikelnummer|usuario|utilisateur)\b|用户|用户名|邮箱/i.test(t))return 4;
    if(e.type==='email'||e.type==='tel')return 3;
    return e.type==='text'?1:0;
  };
  const fieldsIn=s=>s instanceof HTMLFormElement?Array.from(s.elements||[]):query(s,'input');
  // Multi-step sign-in controls often live beside, rather than inside, the
  // form. Resolve a unique local owner; never search the whole page for a
  // form to pair with a click. A generic Next needs explicit login evidence.
  let external=false;
  if(!form&&options.kind==='click'&&anchor&&(login.test(label(anchor))||next.test(label(anchor)))&&!reject.test(label(anchor))){
    const named=login.test(label(anchor));
    for(let node=anchor.parentElement,depth=0;node&&node!==document.body&&node!==document.documentElement&&depth<16;node=node.parentElement,depth++){
      const local=fieldsIn(node).filter(e=>visible(e)&&(e.type==='password'||userScore(e)>0));
      const owners=new Set(local.map(e=>e.form||null));
      if(!owners.size)continue;
      // Do not fall back to the document after finding ambiguous form owners.
      if(owners.size>1)return null;
      if(owners.size===1){
        const only=[...owners][0];
        if(only instanceof HTMLFormElement){
          const fields=fieldsIn(only),passwords=fields.filter(e=>e.type==='password'&&visible(e)&&!e.readOnly);
          const accounts=fields.filter(e=>userScore(e)>=3);
          const context=login.test(location.pathname||new URL(location.href).pathname)||
            login.test([only.id,attr(only,'name')].join(' '))||
            (safeAction(only.action)&&login.test(new URL(only.action||location.href,location.href).pathname));
          const current=passwords.some(e=>e.autocomplete?.split(/\s+/).includes('current-password'));
          const identifier=accounts.length===1&&accounts[0].autocomplete?.split(/\s+/).includes('username');
          if(passwords.length===1&&(named||context||current)||passwords.length===0&&accounts.length===1&&(named||context||identifier)){
            form=only;external=true;
          }else return null;
        }
      }
      break;
    }
  }
  const passwords=s=>fieldsIn(s).filter(e=>e instanceof HTMLInputElement&&e.type==='password');
  // Use the closest scope that contains the clicked control and login fields.
  // Never combine two separate forms, or choose between multiple passwords.
  let scope=form;
  if(!scope&&anchor){
    let node=anchor.parentElement,fallback=null;
    // A nested password/submit wrapper is not necessarily the login card:
    // keep looking for its account field, but never merge multiple live
    // passwords or cross an explicit form/dialog boundary into page content.
    for(let depth=0;node&&node!==document.body&&node!==document.documentElement&&depth<16;depth++,node=node.parentElement){
      const fields=fieldsIn(node).filter(e=>!e.form);
      const live=fields.filter(e=>e.type==='password'&&visible(e)&&!e.readOnly);
      if(live.length>1)return null;
      const boundary=node.matches?.('[role=form],[role=dialog],dialog');
      if(live.length===1){
        fallback ||= node;
        if(fields.some(e=>userScore(e)>0)){scope=node;break;}
        if(boundary){scope=node;break;}
      }else if(boundary){scope=node;break;}
    }
    scope ||= fallback;
    if(!scope)scope=root;
  }
  if(!scope)scope=root;
  let fields=fieldsIn(scope).filter(e=>scope instanceof HTMLFormElement||!anchor||!e.form);
  const all=fields.filter(e=>e instanceof HTMLInputElement&&e.type==='password');
  const live=all.filter(e=>visible(e)&&!e.readOnly);
  // Refuse even hidden new/confirmation fields; a password change can have only
  // one currently visible field. Invisible unrelated honeypots alone are ignored.
  if(live.length>1||all.some(badPassword))return null;
  const password=live[0];
  if(observing&&password!==anchor)return null;
  const owner=form||password?.form||null;
  if(owner){
    fields=fieldsIn(owner);
    if(!safeAction(owner.action)||Array.from(owner.elements||[]).some(e=>e.hasAttribute?.('formaction')&&!safeAction(attr(e,'formaction'))))return null;
    if(reject.test([owner.id,attr(owner,'name'),attr(owner,'aria-label'),new URL(owner.action||location.href,location.href).pathname].join(' ')))return null;
    if(passwords(owner).some(badPassword))return null;
  }
  const button=options.submitter||(options.kind==='click'?anchor:null);
  if(button&&attr(button,'href')&&!safeAction(attr(button,'href')))return null;
  if(button&&(button.disabled||attr(button,'aria-disabled')==='true'||reject.test(label(button))||
    (button.hasAttribute?.('formaction')&&!safeAction(attr(button,'formaction')))))return null;
  const pagePath=location.pathname||new URL(location.href).pathname;
  if(reject.test(pagePath))return null;
  const scopeControls=controls(owner||scope);
  const loginControl=scopeControls.some(e=>login.test(label(e))&&!reject.test(label(e)));
  const submitControl=scopeControls.some(e=>['submit','image'].includes(e.type)&&!reject.test(label(e)));
  const signupControl=scopeControls.some(e=>['submit','image'].includes(e.type)&&reject.test(label(e)));
  const actionLabel=label(button);
  if(button&&/\b(?:show|hide|toggle|anzeigen|ausblenden|sichtbar|help|hilfe|cancel|abbrechen|remember|merken|back|zurück)\b/i.test(actionLabel)&&!login.test(actionLabel))return null;
  const localCard=!owner&&scope&&scope!==root&&scope!==document.body&&scope!==document.documentElement&&
    login.test([scope.id,attr(scope,'name'),attr(scope,'aria-label')].join(' '));
  const strongLogin=login.test(actionLabel)||loginControl||login.test(pagePath)||login.test([owner?.id,attr(owner,'name')].join(' '))||Boolean(owner&&login.test(new URL(owner.action||location.href,location.href).pathname))||localCard;
  const current=Boolean(password?.autocomplete?.split(/\s+/).includes('current-password'));
  if(signupControl&&!loginControl&&!login.test(actionLabel)&&!current)return null;
  if(observing&&scopeControls.some(e=>reject.test(label(e)))&&!strongLogin&&!current)return null;
  if(options.kind==='click'){
    if(!button)return null;
    if(owner&&!external&&(button.form||button.closest?.('form'))!==owner)return null;
    const genuine=Boolean(owner&&['submit','image'].includes(button.type));
    // Custom controls with unfamiliar labels are accepted only when an actual
    // form owns them, with a clear login context and a single account/password.
    // Never infer an action from arbitrary links or controls elsewhere on a page.
    const structural=Boolean((owner||localCard&&scope.contains?.(button))&&button.type==='button'&&(strongLogin||current)&&password&&fields.filter(e=>userScore(e)>0).length===1&&scopeControls.filter(e=>['button','submit','image'].includes(e.type)&&!e.disabled).length===1);
    if(!genuine&&!structural&&!login.test(actionLabel)&&!(next.test(actionLabel)&&(strongLogin||current||!password||owner)))return null;
  }
  if(options.kind==='enter'&&!(anchor instanceof HTMLInputElement))return null;
  const before=e=>!password||Boolean(e.compareDocumentPosition(password)&Node.DOCUMENT_POSITION_FOLLOWING);
  const users=fields.filter(e=>userScore(e)>0&&(before(e)||userScore(e)>=4));
  // Explicit association outranks DOM order, but never guess among tied accounts.
  let username=null;
  if(users.length){
    const highest=Math.max(...users.map(userScore)),best=users.filter(e=>userScore(e)===highest);
    if(best.length===1&&(highest>1||owner||strongLogin||current||options.kind==='manual'||observing))username=best[0];
    else if(best.length>1){const filled=best.filter(e=>e.value);if(observing&&filled.length===1)username=filled[0];else return null;}
  }
  // An explicit hidden username is a standard hint on password-only steps.
  // It is never used for autofill; the save prompt displays it for review.
  if(password){
    const hints=fields.filter(e=>e instanceof HTMLInputElement&&['hidden','text','email','tel','number'].includes(e.type)&&
      (e.type==='hidden'||!visible(e))&&!e.disabled&&e.autocomplete?.split(/\s+/).includes('username')&&e.value&&e.value.length<=512);
    if(new Set(hints.map(e=>e.value)).size>1||username?.value&&hints.some(e=>e.value!==username.value))return null;
    if(!username&&hints.length&&(owner||strongLogin||current))username=hints[0];
  }
  const bank=password?bankPIN(password):null;
  if(bank){
    if(username?.value&&username.value!==bank.account)return null;
    if(!username?.value)username={value:bank.account};
  }
  if(!password){
    // Username-first flow: save no password here. Require a single explicit
    // identifier and an actual login/continue action, not arbitrary text input.
    if(options.kind==='manual'||!username||userScore(username)<3||!username.value||username.value.length>512)return null;
    if(options.kind==='enter'&&anchor!==username)return null;
    const continuation=next.test(actionLabel)||((options.kind==='enter'||options.kind==='submit')&&scopeControls.some(e=>next.test(label(e))));
    if(all.length&&!continuation)return null;
    if(!strongLogin&&!(continuation&&username.autocomplete?.split(/\s+/).includes('username')))return null;
    return {origin:expected,stage:'username',username:username.value};
  }
  if(options.kind==='enter'&&anchor!==password&&anchor!==username)return null;
  if(!owner&&!strongLogin&&!current&&options.kind!=='manual'&&!observing)return null;
  if(owner&&!strongLogin&&!current&&!submitControl&&options.kind!=='submit'&&options.kind!=='manual'&&!observing)return null;
  // Observation is not a save request. Require an identified account or a
  // current-password hint before retaining a snapshot for a later action.
  if(observing&&!username?.value&&!current&&!strongLogin)return null;
  if(!password.value||password.value.length>4096||username?.value.length>512)return null;
  // A password-only login can use the preceding identifier, bound to the same
  // selected tab and exact HTTPS origin by the browser process.
  if(!username?.value){
    if(username&&!username.value&&!current&&!strongLogin)return null;
    if(!current&&!strongLogin&&!submitControl)return null;
    if(options.kind==='manual'&&!current&&!strongLogin&&!owner)return null;
    return {origin:expected,stage:'password',username:'',password:password.value,needsUsername:!!username||(!current&&!strongLogin)};
  }
  return {origin:expected,username:username.value,password:password.value};
}

// Track a single genuinely edited password field, before page handlers can
// remove it. Unknown controls need both a local association and a later
// navigation/removal signal. No password is sent on each keystroke.
function loginLifecycle(read,send,now=Date.now){
  let field=null, snapshot=null, armed=null, enabled=false;
  const drop=()=>{if(armed)send('cancel');armed=null;snapshot=null;field=null;};
  const configure=on=>{enabled=on===true;if(!enabled)drop();};
  const readField=(f,submitter)=>{try{return read(f,submitter);}catch{return null;}};
  function input(e,target){
    if(!enabled||!e.isTrusted||!target)return;
    if(target.type==='password'){
      if(field&&field!==target)drop();
      if(armed){send('cancel');armed=null;}
      field=target;
    }else if(!field||!['text','email','tel','number'].includes(target.type)||
      (field.form&&target.form!==field.form))return;
    if(!field)return;
    if(!field.value||field.isConnected===false){drop();return;}
    const p=readField(field);
    snapshot=p?{until:now()+120000}:null;
  }
  function related(target){
    if(!field||!target)return false;
    if(target===field||field.form&&(target===field.form||target.form===field.form||target.closest?.('form')===field.form))return true;
    // Support controls just outside a form or on a custom form-free login card.
    // Never infer a relationship merely from sharing the whole page/body.
    for(let n=field.parentElement;n&&n!==document.body&&n!==document.documentElement;n=n.parentElement){
      if(n.contains?.(target)){
        const forms=new Set(Array.from(n.querySelectorAll?.('input[type=password]')||[]).map(p=>p.form||p));
        return forms.size===1;
      }
    }
    return false;
  }
  function attempt(e,target,kind){
    if(!enabled||!e.isTrusted)return false;
    if(!snapshot||snapshot.until<=now()||!related(target)){if(armed){send('cancel');armed=null;}return false;}
    if(kind==='click'&&(target===field||['text','email','tel','number','password','checkbox','radio'].includes(target.type)||target.matches?.('a[href]')))return false;
    // Revalidate the live form and the clicked submitter (including exclusions
    // and destination). A field cleared by a user never reuses its old value.
    const p=readField(field,kind==='click'?target:undefined);
    if(!p){drop();return false;}
    armed={until:now()+15000,field};
    send('arm',p);return true;
  }
  function complete(reason){
    if(!enabled||!armed)return false;
    if(armed.until<=now()){drop();return false;}
    if(reason==='mutation'){
      const f=armed.field;
      // A password visibility toggle is not a submission. A replacement field
      // is not success either: wait for real navigation or another interaction.
      if(f.isConnected!==false)return false;
      const scope=f.form?.isConnected?f.form:document;
      if(Array.from(scope.querySelectorAll?.('input[type=password]')||[]).some(p=>p.isConnected!==false&&p.getClientRects?.().length))return false;
    }
    send('complete');armed=null;snapshot=null;field=null;return true;
  }
  return {configure,input,attempt,complete,drop};
}

// A sandboxed page preload has no IPC bridge. Electron executes this before website scripts.
if(process.type==='renderer'){
  const prefix='--pb-surface=';
  const arg=process.argv.find(item=>item.startsWith(prefix));
  let profile={approved:[],cores:4};
  if(arg)try{profile=JSON.parse(decodeURIComponent(arg.slice(prefix.length)));}catch{}
  require('electron').contextBridge.executeInMainWorld({func:restrictSurface,args:[profile.approved,profile.cores]});
}else {module.exports=restrictSurface;module.exports.loginForm=loginForm;module.exports.captureLogin=captureLogin;module.exports.loginLifecycle=loginLifecycle;}

// Never expose a credential API to the page. Only trusted login actions may propose saving.
if (process.type === 'renderer' && process.isMainFrame) {
  const {ipcRenderer} = require('electron');
  let enabled=false, save=false, timer=null, observer=null, lastNotice=0, recentAction=null, warmup=[];
  const lifecycle=loginLifecycle((field,submitter)=>captureLogin(location.origin,{kind:'observe',target:field,submitter}),(action,p)=>ipcRenderer.send('login-observation',{action,p}));
  function notice(){
    if(!enabled||timer||location.protocol!=='https:')return;
    timer=setTimeout(()=>{
      timer=null;if(!enabled)return;
      if(Date.now()-lastNotice<800){notice();return;}
      if(loginForm(location.origin,{}, {probe:true})){lastNotice=Date.now();ipcRenderer.send('login-form-ready');}
    },850);
  }
  function configure(value){
    const wasEnabled=enabled;enabled=value?.fill===true;save=value?.save===true;lifecycle.configure(save);if(!save)recentAction=null;
    if(!enabled){clearTimeout(timer);timer=null;for(const id of warmup)clearTimeout(id);warmup=[];}
    if(enabled&&!wasEnabled){for(const delay of [1800,4000,8000,14000])warmup.push(setTimeout(notice,delay));}
    if(!enabled&&!save){observer?.disconnect();observer=null;return;}
    if(!observer&&typeof MutationObserver==='function'){observer=new MutationObserver(()=>{lifecycle.complete('mutation');notice();});observer.observe(document,{subtree:true,childList:true,attributes:true,characterData:true,attributeFilter:['type','style','class','hidden','inert','disabled','readonly','autocomplete','aria-hidden','aria-disabled','name','id','for','role','aria-label','aria-labelledby','placeholder','form','action','formaction']});}
    notice();
  }
  ipcRenderer.on('profile-active',(_event,value)=>configure(value));
  document.addEventListener('focusin',notice,true);
  document.addEventListener('input',e=>{if(e.isTrusted)notice();},true);
  document.addEventListener('change',e=>{if(e.isTrusted)notice();},true);
  document.addEventListener('visibilitychange',notice,true);
  window.addEventListener('pageshow',notice,true);
  function capture(event,options){
    if(!save||!event.isTrusted||location.protocol!=='https:')return;
    const target=options.target;
    const owner=target instanceof HTMLFormElement?target:target?.form||target?.closest?.('form');
    const activated=navigator.userActivation.isActive;
    if(options.kind==='submit'){
      if(!activated&&!(owner&&recentAction?.owner===owner&&recentAction.until>Date.now()))return;
      recentAction=null;
    }else{
      if(!activated)return;
      recentAction=null;
    }
    try {
      const p=captureLogin(location.origin,options);
      if(options.kind!=='submit'&&owner&&(p||['submit','image'].includes(target.type)||(options.kind==='enter'&&target.type==='password')))recentAction={owner,until:Date.now()+5000};
      if(p){lifecycle.drop();ipcRenderer.send('login-candidate',p);}
      else lifecycle.attempt(event,target,options.kind);
    }catch{}
  }
  window.addEventListener('input',event=>lifecycle.input(event,event.composedPath?.()[0]||event.target),true);
  window.addEventListener('change',event=>lifecycle.input(event,event.composedPath?.()[0]||event.target),true);
  window.addEventListener('pagehide',()=>lifecycle.complete('navigation'),true);
  window.addEventListener('submit',event=>{
    if(event.target instanceof HTMLFormElement)capture(event,{target:event.target,submitter:event.submitter,kind:'submit'});
  },true);
  window.addEventListener('pointerdown',event=>{
    if(!save||!event.isTrusted||event.button!==0)return;
    const button=event.composedPath().find(e=>e?.matches?.('button,input[type=submit],input[type=button],input[type=image],[role=button]'));
    if(button)lifecycle.attempt(event,button,'click');
  },true);
  window.addEventListener('click',event=>{
    const button=event.composedPath().find(e=>e?.matches?.('button,input[type=submit],input[type=button],input[type=image],[role=button],a'));
    if(button)capture(event,{target:button,submitter:button,kind:'click'});
    else if(save&&event.isTrusted&&navigator.userActivation.isActive){const target=event.composedPath()[0];if(target?.tagName&&!target.closest?.('input,textarea,select,label,a[href]'))lifecycle.attempt(event,target,'click');}
  },true);
  window.addEventListener('keydown',event=>{
    const field=event.composedPath()[0];
    if(event.key==='Enter'&&!event.repeat&&!event.isComposing&&field instanceof HTMLInputElement)capture(event,{target:field,kind:'enter'});
  },true);
}
