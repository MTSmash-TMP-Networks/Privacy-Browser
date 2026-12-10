'use strict';
window.pbTools=(()=>{
  const $=id=>document.getElementById(id), api=window.browserUI;
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  let w={}, lang='en',state=null,section='',signature='',version=0,rows=[],pendingBookmark=false,pendingImport=false,waitingVideo=false,videoPolling=false;
  const notes={
    de:{create:'Mindestens 12 Zeichen. Nur dieses Passwort öffnet dein lokales Profil.',locked:'Entsperre dein lokales Profil für gespeicherte Lesezeichen und Logins.',session:'Die Chronik dieser Sitzung wird beim Identitätswechsel oder Beenden geleert.',video:'Noch keine speicherbare Videoquelle erkannt. Starte das Video auf der Webseite; solange diese Liste leer ist, wird automatisch erneut gesucht. Bei Livestreams beendet „Aufnahme abschließen“ die MP4-Datei.',source:'Der ursprüngliche Antworttext steht für diese Seite nicht zur Verfügung.',truncated:'Anzeige auf 8 MiB begrenzt.',https:'Öffne die passende HTTPS-Anmeldeseite.',form:'Kein passendes, sichtbares Anmeldeformular gefunden.',phrase:'Verwende mindestens 12 Zeichen und wiederhole das Passwort identisch.',profile:'Das Profil konnte mit diesem Passwort nicht geöffnet werden.',lockedError:'Entsperre zuerst dein Profil.',unavailable:'Die Quelle ist nicht mehr erreichbar oder der Anbieter erlaubt den Abruf nicht.',format:'Dieses Streamformat lässt sich nicht vollständig speichern.',range:'Der Server liefert den benötigten Bytebereich nicht.',gap:'Der Stream enthält eine Lücke oder einen Formatwechsel.',codec:'Diese Ton- oder Videospur lässt sich nicht in MP4 verpacken.',incomplete:'Der Download ist unvollständig.',size:'Die Wiedergabeliste ist zu groß.',timeout:'Der Anbieter hat nicht rechtzeitig geantwortet.',space:'Der Speicherplatz reicht nicht aus.',missing:'Dieser Eintrag ist abgelaufen.',page:'Öffne zuerst eine Webseite.',full:'Das Profil ist voll.',invalid:'Eingabe prüfen.'},
    en:{create:'Use at least 12 characters. This password unlocks your local profile.',locked:'Unlock your local profile to use saved bookmarks and logins.',session:'This session’s history is cleared when you change identity or quit.',video:'No saveable video source detected yet. Play the video on the page; the empty list refreshes automatically. For live streams, Finish recording finalizes the MP4.',source:'Original response text is unavailable for this page.',truncated:'Display limited to 8 MiB.',https:'Open the matching HTTPS login page.',form:'No matching visible login form was found.',phrase:'Use at least 12 characters and enter the same password twice.',profile:'Could not open the profile with this password.',lockedError:'Unlock your profile first.',unavailable:'The source expired or the provider did not allow the request.',format:'This stream format could not be saved completely.',range:'The server did not provide the required byte range.',gap:'There is a gap or format change in this stream.',codec:'This track could not be muxed into MP4.',incomplete:'The download is incomplete.',size:'Playlist is too large.',timeout:'The provider timed out.',space:'Insufficient disk space.',missing:'This entry has expired.',page:'Open a webpage first.',full:'The profile is full.',invalid:'Check the entry.'}
  };
  const note=k=>(notes[lang]||notes.en)[k]||w[k]||w.error;
  function button(label,click){const b=el('button',label);b.type='button';b.onclick=click;return b;}
  const feedback=s=>{$('toolFeedback').textContent=s||'';};
  async function act(action,arg,refresh=true){
    const r=await api.run('tool.'+action,arg);
    if(!r.ok){feedback(note(r.error==='locked'?'lockedError':r.error));return false;}
    if(refresh && section)await render();return true;
  }
  // Fixed local icon vocabulary. All labels, names and server data remain text.
  const toolIcons={search:'M7 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 11l3.5 3.5',whois:'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM1.5 8h13M8 1.5c-4 3-4 10 0 13m0-13c4 3 4 10 0 13',history:'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8 4v4l3 2',bookmarks:'M4 2h8v12l-4-3-4 3z',passwords:'M10.5 2a3.5 3.5 0 1 1-2.8 5.6L3 12.5H1.5V10l5.7-5A3.5 3.5 0 0 1 10.5 2z',source:'M5.5 4 2 8l3.5 4m5-8L14 8l-3.5 4M9 2.5l-2 11',analysis:'M7 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 11l3.5 3.5',downloads:'M8 1.5v8m-3-3 3 3 3-3M2.5 11v2.5h11V11',videos:'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM6 5l5 3-5 3z',profile:'M8 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM2.5 14v-1.5c0-2 2-3 5.5-3s5.5 1 5.5 3V14',external:'M9 2h5v5m0-5L7.5 8.5M6 3H2v11h11v-4',trash:'M2 4h12M6 4V2h4v2M4 4l.6 10h6.8L12 4M6.5 7v4m3-4v4',file:'M3 1.5h6l4 4V14.5H3zM9 1.5v4h4M6 9h4m-4 2.5h4',disc:'M3 1.5h6l4 4V14.5H3zM9 1.5v4h4M8 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 9.7v.6',check:'M3 8l3 3 7-7',cross:'M4 4l8 8M12 4l-8 8',pause:'M5.5 3v10m5-10v10',folder:'M2 4h5l2 2h5v8H2z',info:'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8 7v4m0-7v.2',play:'M5 3l8 5-8 5z'};
  function symbol(name){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.45');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
    p.setAttribute('d',toolIcons[name]||toolIcons.file);svg.append(p);return svg;
  }
  function markedButton(label,kind,click){const b=button(label,click);b.replaceChildren(symbol(kind),document.createTextNode(label));b.classList.add('tmp-action');return b;}
  function secretClear(){for(const id of ['phrase','repeatPhrase','manualPass'])if($(id))$(id).value='';}
  function draw(s){
    state=s;const t=s.tools;if(!t)return;
    $('collection').setAttribute('aria-expanded',String(!!t.section));
    const active=Math.min(99,t.activeDownloads||0);
    $('clips').dataset.active=active?String(active):'';
    $('clips').setAttribute('aria-label','Downloads'+(active?' ('+active+')':''));
    $('candidate').hidden=!t.prompt&&!t.canManageLogins;
    $('candidate').title=lang==='de'?'Passwörter und Anmeldung speichern':'Passwords and save sign-in';
    const prompt=t.prompt;
    $('loginPrompt').hidden=!prompt;
    if(prompt){
      const label=prompt.update?(lang==='de'?'Passwort aktualisieren?':'Update password?'):(lang==='de'?'Anmeldung speichern?':'Save sign-in?');
      $('loginPromptText').textContent=label+' '+prompt.origin+(prompt.username?' · '+prompt.username:'');
      $('loginPromptText').title=$('loginPromptText').textContent;
      $('loginPromptSave').textContent=prompt.update?(lang==='de'?'Aktualisieren':'Update'):w.save;
      $('loginPromptDismiss').textContent=lang==='de'?'Nicht jetzt':'Not now';
    }
    const page=s.panel?t.section:'';
    $('toolbox').hidden=!page;document.body.classList.toggle('tmp-tools-open',!!page);if(page)$('dashboard').hidden=true;
    const sig=page?JSON.stringify([page,s.selected,s.url,t.profile,t.prompt,page==='analysis'||page==='whois'?[s.analysisEpoch,s.busy,s.siteInfo]:null]):'closed';
    if(sig===signature)return;
    signature=sig;waitingVideo=false;if(page!=='bookmarks'){pendingImport=false;pendingBookmark=false;}secretClear();section=page;feedback('');$('filterTools').value='';$('jobList').replaceChildren();$('toolContent').replaceChildren();
    if(page)void render();else{version++;rows=[];}
  }
  function addRow(title,small,controls=[],open){
    const item=el('div',undefined,'toolrow'),left=el('div');
    const main=open?button(title,open):el('strong',title);
    if(open)main.className='rowlink';left.append(main);if(small)left.append(el('small',small));
    const actions=el('div',undefined,'toolactions');actions.append(...controls);item.append(left,actions);return item;
  }
  function entries(){
    const container=$('toolContent');container.replaceChildren();
    const filter=$('filterTools').value.toLocaleLowerCase();
    for(const r of rows.filter(r=>(r.url+' '+r.title).toLocaleLowerCase().includes(filter))){
      const buttons=[];
      if(section==='bookmarks')buttons.push(button(w.rename,()=>{
        const field=el('input');field.value=r.title;field.maxLength=240;field.className='editTitle';field.setAttribute('aria-label',w.name);
        const form=el('form'),save=el('button',w.save);form.append(field,save);form.onsubmit=e=>{e.preventDefault();void act('renameBookmark',{id:r.id,title:field.value});};row.replaceChildren(form);field.select();
      }));
      buttons.push(button(w.remove,()=>act(section==='bookmarks'?'removeBookmark':'historyDelete',r.id)));
      const meta=section==='history'?new Intl.DateTimeFormat(undefined,{dateStyle:'short',timeStyle:'short'}).format(r.at)+' · '+r.url:r.url;
      const row=addRow(r.title||r.url,meta,buttons,()=>api.run('go',r.url));container.append(row);
    }
    if(!container.children.length)container.append(el('p',w.empty));
  }
  function jobs(items){
    const box=$('jobList');box.replaceChildren();
    for(const j of items){
      const controls=[];
      if(j.live&&j.status==='loading')controls.push(button(w.finish,()=>act('finish',j.id)));
      if(j.status==='loading'||j.status==='mux')controls.push(button(w.cancel,()=>act('cancel',j.id)));
      const count=new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(j.bytes/1048576)+' MiB';
      box.append(addRow(j.name,[w[j.status],count,j.total?j.done+'/'+j.total:'',j.error?note(j.error):''].filter(Boolean).join(' · '),controls));
    }
  }
  const tr=(d,e)=>lang==='de'?d:e;
  function bytes(n){const units=['B','KiB','MiB','GiB','TiB'];let i=0;while(n>=1024&&i<units.length-1){n/=1024;i++;}return new Intl.NumberFormat(undefined,{maximumFractionDigits:i?1:0}).format(n)+' '+units[i];}
  function fileRows(data){
    const box=$('toolContent');box.replaceChildren();
    const labels={loading:tr('Wird geladen','Downloading'),paused:tr('Pausiert','Paused'),interrupted:tr('Unterbrochen','Interrupted'),saved:tr('Gespeichert','Saved'),cancelled:tr('Abgebrochen','Cancelled'),error:tr('Fehlgeschlagen','Failed')};
    const issue=state?.downloadIssue;
    const trace=state?.chipTrace||[];
    if(trace.length){
      const diagnostic=el('section',undefined,'home-config');
      diagnostic.append(el('h2',tr('CHIP-Download-Diagnose','CHIP download diagnostics')));
      const stages={wrapper:tr('Downloadlink erkannt','Download link recognized'),direct:tr('Direktes Ziel gewählt','Direct destination selected'),request:tr('Anfrage','Request'),redirect:tr('Weiterleitung','Redirect'),http:tr('Serverantwort','Server response'),complete:tr('Netzwerkanfrage beendet','Request complete'),'network-error':tr('Netzwerkfehler','Network error'),download:tr('Datei-Download gestartet','File download started'),blocked:tr('Schutzregel','Protection rule'),retry:tr('Erneuter Versuch','Retry'),original:tr('Original-Weiterleitung','Original redirect'),'download-denied':tr('Download nicht zugelassen','Download not accepted')};
      for(const event of trace)diagnostic.append(addRow(stages[event.stage]||event.stage,[event.host,event.http?'HTTP '+event.http:'',event.error,event.reason,event.content,event.resource].filter(Boolean).join(' · '),[]));
      diagnostic.append(button(tr('Diagnose kopieren','Copy diagnostics'),async()=>{if(await api.run('chipCopyTrace'))feedback(tr('Diagnose kopiert.','Diagnostics copied.'));}));
      if(state.chipCanRetry)for(const [choice,label] of [['original',tr('Original-Weiterleitung erneut öffnen','Retry original redirect')],['direct',tr('Direktes CHIP-Downloadziel öffnen','Open direct CHIP download destination')]]){
        diagnostic.append(button(label,async()=>{const ok=await api.run('chipRetry',choice);if(!ok)feedback(tr('Downloadlink oder Schutzmodus prüfen.','Check download link or protection mode.'));}));
      }
      diagnostic.append(el('p',tr('Bei HTTP 401, 403 oder 410 bitte einen frischen Downloadlink auf der CHIP-Produktseite erzeugen. Eine beendete Netzwerkanfrage allein bedeutet noch keinen Datei-Download.','For HTTP 401, 403 or 410, generate a fresh download link from the CHIP product page. A completed network request alone is not a file download.')));
      box.append(diagnostic);
    }
    if(issue)box.append(el('p',tr('Letzte Navigation: ','Last navigation: ')+[issue.reason?tr('Schutzregel ','Protection rule ')+issue.reason:'',issue.code?'Chromium '+issue.code:''].filter(Boolean).join(' · '),'download-note'));
    const notice=el('p',undefined,'tmp-download-notice');
    notice.append(symbol('info'),el('span',tr('Die Downloadliste wird beim Identitätswechsel oder Beenden geleert; gespeicherte Dateien bleiben erhalten.','The download list clears on identity change or exit; saved files remain.')));box.append(notice);
    if(!data.files.length){const empty=el('div',undefined,'tmp-download-empty');empty.append(symbol('downloads'),el('strong',tr('Keine Datei-Downloads','No file downloads')),el('small',tr('Neue Downloads erscheinen hier.','New downloads will appear here.')));box.append(empty);}
    for(const f of data.files){
      const controls=[],ctl=a=>act('fileControl',{id:f.id,action:a});
      if(f.canPause)controls.push(markedButton(tr('Pause','Pause'),'pause',()=>ctl('pause')));
      if(f.canResume)controls.push(markedButton(tr('Fortsetzen','Resume'),'play',()=>ctl('resume')));
      if(f.active)controls.push(markedButton(w.cancel,'cross',()=>ctl('cancel')));
      if(f.status==='saved')controls.push(markedButton(tr('Im Ordner zeigen','Show in folder'),'folder',()=>ctl('reveal')));
      if(!f.active)controls.push(markedButton(tr('Entfernen','Remove'),'trash',()=>ctl('remove')));
      const amount=bytes(f.bytes)+(f.total?' / '+bytes(f.total):'');
      const details=[labels[f.status]||f.status,amount,f.speed>0?bytes(f.speed)+'/s':'',f.host].filter(Boolean).join(' · ');
      const row=addRow(f.name,details,controls);row.classList.add('download-row');row.dataset.downloadId=f.id;
      row.dataset.status=Object.hasOwn(labels,f.status)?f.status:'error';
      const art=el('span',undefined,'tmp-file-icon');art.append(symbol(/\.(iso|img|dmg)$/i.test(f.name)?'disc':'file'));
      const flag=el('span',undefined,'tmp-file-state');
      flag.append(symbol(f.status==='saved'?'check':f.status==='paused'?'pause':f.status==='loading'?'downloads':'cross'));art.append(flag);
      if(f.active||f.status==='saved'){
        const p=el('progress');p.max=f.total||1;if(f.total)p.value=Math.min(f.bytes,f.total);else if(f.status==='saved')p.value=1;
        p.setAttribute('aria-label',tr('Downloadfortschritt','Download progress'));row.firstElementChild.append(p);
      }
      row.prepend(art);
      box.append(row);
    }
    jobs(data.jobs);
    if(data.jobs.length)$('jobList').prepend(el('h2',tr('Video-Aufträge','Video jobs')));
  }
  function homepageForm(v,box,s){
    const settings=v.homepage||{},sectionBox=el('section',undefined,'home-config');
    sectionBox.append(el('h2',tr('Startseite','Home page')),el('p',tr('Ohne Webadresse bleibt die lokale Startseite mit Suche und Lesezeichen aktiv. Deine Einstellungen sind verschlüsselt.','With no URL the local search and bookmarks page stays active. Your settings are encrypted.')));
    const form=el('form'),label=el('label'),input=el('input'),toggle=el('input'),auto=el('label');
    label.append(el('span',tr('Eigene Startseiten-Adresse (optional)','Custom home page URL (optional)')),input);
    input.type='url';input.maxLength=4096;input.placeholder='https://example.org/';input.value=settings.url||'';
    toggle.type='checkbox';toggle.checked=!!settings.auto;auto.append(toggle,document.createTextNode(' '+tr('Nach Entsperren (leerer Tab) und bei neuen Tabs automatisch öffnen','Open automatically after unlocking a blank tab and for new tabs')));
    const use=button(tr('Aktuelle Seite verwenden','Use current page'),()=>{input.value=state.url;input.focus();});use.disabled=!s.url;
    const clear=button(tr('Lokale Startseite','Local start page'),()=>{input.value='';toggle.checked=false;input.focus();});
    const controls=el('div',undefined,'home-config-actions');controls.append(use,clear,el('button',w.save));
    form.append(label,auto,controls);form.onsubmit=async e=>{e.preventDefault();if(await act('homepage',{url:input.value.trim(),auto:toggle.checked}))feedback(tr('Startseite gespeichert.','Home page saved.'));};
    sectionBox.append(form);box.append(sectionBox);
  }
  function analysisView(initial,box,actions){
    const form=el('form',undefined,'analysis-form'),field=el('input'),submit=el('button',tr('Analysieren','Analyze'));
    field.type='text';field.maxLength=128;field.placeholder='main > article, h1';field.setAttribute('aria-label',tr('CSS-Selektor (optional)','CSS selector (optional)'));
    form.append(field,submit);actions.append(form,button(tr('Original-Quelltext','Original source'),()=>act('open','source',false)));
    const output=el('div',undefined,'analysis-report');box.append(output);
    function reportSection(title,rows){
      const part=el('section',undefined,'analysis-section');part.append(el('h2',title));
      if(!rows.length)part.append(el('p',w.empty));
      for(const [label,detail] of rows)part.append(addRow(String(label),String(detail??'')));
      output.append(part);
    }
    function report(v){
      output.replaceChildren();if(!v){output.append(el('p',tr('Öffne eine vollständig geladene Webseite und starte die Analyse.','Open a fully loaded webpage and run the analysis.')));return;}
      output.append(el('p',tr('Lokale Momentaufnahme des Hauptdokuments. Keine Übertragung, keine Formularwerte.','Local snapshot of the main document. No transmission, no form values.')));
      if(v.truncated)output.append(el('p',tr('Große Seite: Analyse auf die ersten 20.000 Elemente begrenzt.','Large page: analysis limited to the first 20,000 elements.')));
      if(v.selectorError)output.append(el('p',tr('Ungültiger oder nicht unterstützter CSS-Selektor.','Invalid or unsupported CSS selector.')));
      const stats=el('div',undefined,'analysis-stats');
      for(const [label,value] of [[tr('Elemente','Elements'),v.elements],[tr('Links','Links'),v.counts.links],[tr('Bilder','Images'),v.counts.images],[tr('Formulare','Forms'),v.counts.forms],[tr('Skripte','Scripts'),v.counts.scripts],[tr('Stylesheets','Stylesheets'),v.counts.styles]]){const tile=el('div');tile.append(el('strong',String(value)),el('small',label));stats.append(tile);}
      output.append(stats);
      reportSection(tr('HTML & Metadaten','HTML & metadata'),[[tr('Titel','Title'),v.title],[tr('Sprache','Language'),v.lang],[tr('Dokumenttyp','Doctype'),v.doctype],[tr('Beschreibung','Description'),v.description],[tr('Bilder ohne Alt-Attribut','Images missing alt attribute'),v.counts.missingAlt],[tr('Passwortfelder (Anzahl)','Password fields (count)'),v.counts.passwords]]);
      if(v.selector)reportSection(tr('Selektor-Treffer','Selector matches')+' ('+v.matchCount+')',v.matches.map(m=>[m.tag,m.style.join(' · ')]));
      reportSection(tr('Überschriften (bis zu 60)','Headings (up to 60)'),v.headings.map(h=>[h.tag,h.text]));
      reportSection(tr('Elementtypen','Element types'),v.tags.map(t=>[t[0],t[1]]));
      reportSection(tr('Linkziele ohne Query/Fragment (bis zu 80)','Link destinations without query/fragment (up to 80)'),v.links.map(x=>[x,'']));
      reportSection(tr('Ressourcen-Ursprünge (bis zu 80)','Resource origins (up to 80)'),v.origins.map(x=>[x,'']));
      reportSection(tr('Formulare (bis zu 40)','Forms (up to 40)'),v.forms.map(f=>[f.method,f.origin]));
    }
    report(initial);
    form.onsubmit=async e=>{
      e.preventDefault();submit.disabled=true;const rev=version;
      try{const r=await api.run('tool.analyze',field.value.trim());if(section==='analysis'&&version===rev){if(r.ok){feedback('');report(r.value);}else feedback(tr('Selektor prüfen: einfache Tags, IDs, Klassen und Kombinatoren.','Check selector: simple tags, IDs, classes and combinators.'));}}
      finally{submit.disabled=false;}
    };
  }
  function whoisView(v,box,actions,rev){
    const tr=(de,en)=>lang==='de'?de:en;
    if(!v){box.append(el('p',tr('Öffne zuerst eine vollständig geladene Webseite.','Open a fully loaded webpage first.')));return;}
    const summary=el('section',undefined,'analysis-section');
    summary.append(el('h2',tr('Verbindungsinformationen','Connection details')));
    for(const [label,value] of [[tr('Hostname','Hostname'),v.host],[tr(v.observed?'Beobachtete Server-IP':'IP-Adresse','IP address'),v.ip||tr('Nicht vom Browser gemeldet','Not reported by the browser')],[tr('Quelle','Source'),v.observed?tr('Chromium-Netzwerkantwort','Chromium network response'):v.ip?tr('IP aus der Adresszeile','IP from address bar'):tr('Keine IP verfügbar','No IP available')]]){
      const row=el('p');row.append(el('strong',label+': '),document.createTextNode(value));summary.append(row);
    }
    if(v.proxy)summary.append(el('p',tr('Bei einem Proxy kann die gemeldete IP vom eigentlichen Webserver abweichen.','With a proxy the reported IP may differ from the actual web server.')));
    box.append(summary);
    if(v.local){box.append(el('p',tr('Lokale oder reservierte Adresse. Keine externe WHOIS-Abfrage.','Local or reserved address. No external WHOIS lookup.')));return;}
    const results=el('div');
    box.append(el('p',tr('Nur auf Klick werden der öffentliche Hostname und die verfügbare öffentliche IP an die zuständigen RDAP-Register übertragen. Keine URL-Pfade, Cookies oder Anmeldedaten.','Only on click are the public hostname and available public IP sent to the responsible RDAP registries. No URL paths, cookies or credentials.')),results);
    const lookup=button(tr('WHOIS-Daten abrufen','Look up WHOIS data'),async()=>{
      lookup.disabled=true;results.replaceChildren(el('p',tr('Abfrage läuft…','Looking up…')));
      try{
        const r=await api.run('tool.whois');
        if(section!=='whois'||version!==rev)return;
        results.replaceChildren();
        if(!r.ok){results.append(el('p',note(r.error)));return;}
        for(const [kind,title] of [['domain',tr('Domain-WHOIS (RDAP)','Domain WHOIS (RDAP)')],['ip',tr('IP-WHOIS (RDAP)','IP WHOIS (RDAP)')]]){
          const item=r.value[kind],part=el('section',undefined,'analysis-section');
          part.append(el('h2',title));
          if(item?.status!=='ok'){
            const messages={skipped:tr('Keine öffentliche Kennung verfügbar.','No public identifier available.'),unsupported:tr('Kein HTTPS-RDAP-Register verfügbar.','No HTTPS RDAP registry available.'),'not-found':tr('Kein Eintrag gefunden.','No record found.'),timeout:tr('Zeitüberschreitung.','Timed out.'),unavailable:tr('Register nicht erreichbar oder Weiterleitung erforderlich.','Registry unavailable or redirect required.')};
            part.append(el('p',messages[item?.status]||messages.unavailable));results.append(part);continue;
          }
          const d=item.data;
          const val=x=>typeof x==='string'?x.slice(0,2000):'';
          const names=(Array.isArray(d.nameservers)?d.nameservers:[]).slice(0,40).map(x=>val(x.ldhName||x.unicodeName)).filter(Boolean).join(', ');
          const entities=(Array.isArray(d.entities)?d.entities:[]).slice(0,30);
          const contacts=entities.map(x=>{const fields=Array.isArray(x.vcardArray?.[1])?x.vcardArray[1]:[];const n=fields.find(a=>Array.isArray(a)&&a[0]==='fn');return [val(n?.[3])||val(x.handle),(Array.isArray(x.roles)?x.roles:[]).map(val).join(', ')].filter(Boolean).join(' — ');}).filter(Boolean).join('\n');
          const events=(Array.isArray(d.events)?d.events:[]).slice(0,30).map(x=>val(x.eventAction)+' · '+val(x.eventDate)).join('\n');
          const fields=[[tr('Abfrage','Query'),item.query],[tr('Register','Registry'),item.source],[tr('Name','Name'),val(d.ldhName||d.name)],[tr('Kennung','Handle'),val(d.handle)],[tr('Netzbereich','Network range'),[val(d.startAddress),val(d.endAddress)].filter(Boolean).join(' – ')],[tr('Land','Country'),val(d.country)],[tr('ASN (falls vorhanden)','ASN (if provided)'),(Array.isArray(d.arin_originas0_originautnums)?d.arin_originas0_originautnums:Array.isArray(d.originAutnums)?d.originAutnums:[]).filter(Number.isSafeInteger).slice(0,40).map(x=>'AS'+x).join(', ')],[tr('Status','Status'),(Array.isArray(d.status)?d.status:[]).map(val).join(', ')],[tr('Nameserver','Name servers'),names],[tr('Organisation / Rollen','Organization / roles'),contacts],[tr('Registrierungsereignisse','Registration events'),events]];
          for(const [label,value] of fields){if(value){const p=el('p');p.append(el('strong',label+': '),document.createTextNode(value));part.append(p);}}
          const raw=el('details');raw.append(el('summary',tr('RDAP-Rohdaten anzeigen','Show raw RDAP data')),el('pre',JSON.stringify(d,null,2)));part.append(raw);results.append(part);
        }
      }catch{if(section==='whois'&&version===rev)results.replaceChildren(el('p',tr('Abfrage fehlgeschlagen.','Lookup failed.')));}
      finally{if(section==='whois'&&version===rev)lookup.disabled=false;}
    });
    actions.append(lookup,button(tr('TMP WHOIS-Portal öffnen','Open TMP WHOIS portal'),()=>api.run('go','https://ww2.tmp-networks.de/whois')));
  }
  function localSearchView(initial,box,actions,rev){
    const active=()=>section==='search'&&version===rev;
    const call=(op,arg)=>api.run('tool.search.'+op,arg);
    const err=r=>feedback(r.error==='publication'?tr('Nur freigabefähige HTTPS-Adressen ohne Suchparameter sind erlaubt.','Only eligible HTTPS URLs without query parameters may be published.'):r.error==='storage'?tr('Lokale Suchdatenbank oder Freigabedienst nicht verfügbar.','Local search database or sharing service unavailable.'):note(r.error));
    const status=el('div',undefined,'analysis-stats'),share=el('section',undefined,'home-config');
    const form=el('form',undefined,'tmp-search-form'),field=el('input');field.type='search';field.maxLength=512;field.placeholder=tr('Im eigenen Index suchen','Search your own index');field.setAttribute('aria-label',field.placeholder);
    const kind=el('select');kind.setAttribute('aria-label',tr('Suchbereich','Search category'));
    for(const [id,d,e] of [['web','Webseiten','Web pages'],['image','Bilder','Images'],['video','Videos','Videos'],['link','Links','Links']]){const n=el('option',tr(d,e));n.value=id;kind.append(n);}
    const sort=el('select');sort.setAttribute('aria-label',tr('Sortierung','Sort'));
    for(const [id,d,e] of [['relevance','Relevanz','Relevance'],['newest','Neueste','Newest']]){const n=el('option',tr(d,e));n.value=id;sort.append(n);}
    const submit=el('button',tr('Suchen','Search'));submit.className='save';submit.type='submit';form.append(field,kind,sort,submit);
    const results=el('div'),navigation=el('div',undefined,'toolactions'),preview=el('section',undefined,'home-config');preview.hidden=true;
    box.append(el('p',tr('Dein eigener Suchindex. Nur ausdrücklich erfasste Seiten werden dauerhaft lokal gespeichert. Das Archiv ist unabhängig vom verschlüsselten Passworttresor und nicht verschlüsselt.','Your own search index. Only explicitly captured pages are stored persistently. The archive is separate from the encrypted password vault and is not encrypted.')),status,share,form,results,navigation,preview);
    let query='',category='web',order='relevance',page=1,request=0,refreshSeq=0;
    async function refresh(){
      const seq=++refreshSeq,r=await call('stats');if(active()&&seq===refreshSeq){if(r.ok)drawStats(r.value);else err(r);}
    }
    function drawStats(v){
      status.replaceChildren();
      for(const [label,value] of [[tr('Webseiten','Pages'),v.pages],[tr('Bildverweise','Image references'),v.images],[tr('Videoverweise','Video references'),v.videos],[tr('Freigegeben','Published'),v.published],[tr('Offline-Webseiten freigegeben','Shared offline pages'),v.publishedArchives||0],[tr('Komprimierte Archive','Compressed archives'),bytes(v.archiveBytes)]]){
        const c=el('div');c.append(el('strong',value),el('small',label));status.append(c);
      }
      share.replaceChildren(el('h2',tr('Suchmaschine veröffentlichen','Publish search engine')),el('p',tr('Nur freigegebene Einträge erscheinen in der externen Suche. Offline-Webseiten benötigen eine zusätzliche Freigabe je Eintrag. Standard: nur dieses Gerät. Alternativ eine private LAN-Adresse wählen. Der Dienst verwendet HTTP; für das Internet einen eigenen HTTPS-Reverse-Proxy verwenden.','Only published entries appear in shared search. Offline pages require a separate approval per entry. Default: this device only. Alternatively choose a private LAN address. The service uses HTTP; use your own HTTPS reverse proxy for internet access.')));
      if(v.share){
        const link=el('input');link.value=v.share;link.readOnly=true;link.setAttribute('aria-label',tr('Freigabelink','Share link'));
        share.append(link,el('small',tr('Geheimer Link: nur mit berechtigten Personen teilen.','Secret link: share with authorized people only.')),button(tr('Dienst stoppen','Stop service'),async()=>{const r=await call('stop');if(!active())return;if(!r.ok)err(r);else{feedback('');await refresh();}}));
      }else{
        const host=el('select');host.setAttribute('aria-label',tr('Netzwerkschnittstelle','Network interface'));
        for(const addr of v.interfaces||['127.0.0.1']){const opt=el('option',addr==='127.0.0.1'?tr('Nur dieses Gerät (127.0.0.1)','This device only (127.0.0.1)'):addr+' · LAN');opt.value=addr;host.append(opt);}
        const port=el('input');port.type='number';port.min='1024';port.max='65535';port.value='8766';port.setAttribute('aria-label',tr('Port','Port'));
        const options=el('div',undefined,'tmp-search-form');options.append(host,port,button(tr('Freigabedienst starten','Start sharing service'),async()=>{if(!port.checkValidity()){port.reportValidity();return;}const r=await call('start',{host:host.value,port:Number(port.value)});if(!active())return;if(!r.ok)err(r);else{feedback('');await refresh();}}));share.append(options);
      }
    }
    async function action(op,id){
      const r=await call(op,id);if(!active())return;if(!r.ok){err(r);return;}
      feedback('');preview.hidden=true;await refresh();await load();
    }
    async function viewOffline(id){
      try{const r=await call('view',id);if(active()){if(!r.ok)err(r);else feedback('');}}
      catch{if(active())feedback(tr('Offline-Webseite konnte nicht geöffnet werden.','Could not open offline page.'));}
    }
    async function details(id){
      const r=await call('detail',id);if(!active())return;
      if(!r.ok||!r.value){err(r);return;}
      const p=r.value;preview.replaceChildren(el('h2',p.title),el('small',p.url),el('pre',p.body),button(tr('Schließen','Close'),()=>{preview.hidden=true;preview.replaceChildren();}));preview.hidden=false;
      if(p.archived)preview.append(button(tr('Offline-Webseite öffnen','Open offline page'),()=>viewOffline(id)),button(tr('HTML-Archiv exportieren','Export HTML archive'),()=>action('archive',id)));
      preview.scrollIntoView({block:'nearest'});
    }
    async function load(){
      const seq=++request;submit.disabled=true;
      try{
        const r=await call('search',{query,kind:category,sort:order,page});
        if(!active()||seq!==request)return;
        if(!r.ok){err(r);return;}
        page=r.value.page;results.replaceChildren();navigation.replaceChildren();preview.hidden=true;preview.replaceChildren();
        for(const row of r.value.rows){
          const buttons=[];
          if(category==='web'){
            if(row.archived)buttons.push(button(tr('Offline-Webseite öffnen','Open offline page'),()=>viewOffline(row.id)));
            buttons.push(button(tr('Offline-Text','Offline text'),()=>details(row.id)));
            buttons.push(button(row.published?tr('Freigabe zurückziehen','Unpublish'):tr('Freigeben','Publish'),()=>action(row.published?'unpublish':'publish',row.id)));
            if(row.published&&row.archived)buttons.push(button(row.archivePublished?tr('Offline-Freigabe zurückziehen','Unshare offline page'):tr('Offline-Webseite freigeben','Share offline page'),()=>action(row.archivePublished?'unpublishArchive':'publishArchive',row.id)));
            buttons.push(button(tr('Löschen','Delete'),()=>action('remove',row.id)));
          }else{
            buttons.push(button(tr('Offline-Webseite öffnen','Open offline page'),()=>viewOffline(row.page_id)),button(tr('Quelltext im Archiv','Archived page text'),()=>details(row.page_id)));
          }
          const item=addRow(row.title||row.url,[row.url,row.summary,row.source,row.updated?new Date(row.updated).toLocaleString():null].filter(Boolean).join('\n'),buttons,()=>api.run('go',row.url));
          item.classList.add('tmp-search-result');results.append(item);
        }
        if(!r.value.rows.length)results.append(el('p',tr('Keine Treffer. Erfasse Seiten über das Scraper-Menü.','No results. Capture pages using the scraper menu.')));
        if(page>1)navigation.append(button(tr('Zurück','Previous'),()=>{page--;void load();}));
        navigation.append(el('small',tr('Seite ','Page ')+page));
        if(r.value.hasNext)navigation.append(button(tr('Weiter','Next'),()=>{page++;void load();}));
      }catch{if(active()&&seq===request)feedback(tr('Suche nicht verfügbar.','Search unavailable.'));}
      finally{if(active()&&seq===request)submit.disabled=false;}
    }
    form.onsubmit=e=>{e.preventDefault();query=field.value.trim();category=kind.value;order=sort.value;page=1;feedback('');void load();};
    actions.append(button(tr('Aktualisieren','Refresh'),()=>{void refresh();void load();}));
    drawStats(initial);void load();
  }
  async function render(){
    const rev=++version,name=section,s=state;if(!name||!s)return;waitingVideo=false;
    const actions=$('toolActions'),box=$('toolContent'),locked=s.tools.profile!=='open',creating=s.tools.profile==='none';
    $('toolTitle').textContent=w[name];$('toolIcon').replaceChildren(symbol(name));
    for(const n of document.querySelectorAll('[data-page]'))n.setAttribute('aria-current',n.dataset.page===name?'page':'false');
    const gate=locked&&['bookmarks','passwords','profile'].includes(name);
    $('vaultGate').hidden=!gate;$('repeatBox').hidden=!creating;$('repeatPhrase').required=creating;
    $('gateText').textContent=note(creating?'create':'locked');$('unlockButton').textContent=w[creating?'create':'unlock'];
    $('phrase').minLength=creating?12:1;
    actions.replaceChildren();box.replaceChildren();$('filterTools').hidden=!['history','bookmarks'].includes(name)||gate;
    if(gate)return;
    const result=await api.run('tool.list',name);
    if(rev!==version||name!==section)return;
    if(!result.ok){feedback(note(result.error));return;}
    const v=result.value;
    if(name==='history'||name==='bookmarks'){
      rows=v;
      if(name==='bookmarks')actions.append(button(w.bookmark,()=>act('bookmark')));
      else {actions.append(button(w.clear,()=>{if(confirm(w.clear+'?'))void act('historyClear');}));
        actions.append(button(w.profile,()=>act('open','profile',false)));
        if(locked)actions.append(el('small',note('session')));
      }
      entries();
    }else if(name==='profile'){
      const label=el('label'),check=el('input');check.type='checkbox';check.checked=!!v.saveHistory;
      check.onchange=()=>act('rememberHistory',check.checked);label.append(check,document.createTextNode(' '+w.remember));
      const keep=el('label'),toggle=el('input');toggle.type='checkbox';toggle.checked=v.rememberSessions;toggle.onchange=()=>act('rememberSessions',toggle.checked);keep.append(toggle,document.createTextNode(lang==='de'?' Website-Anmeldungen verschlüsselt behalten':' Keep website sessions encrypted'));actions.append(label,keep,button(w.lock,()=>act('lock')));box.append(el('p',lang==='de'?'Nach dem Entsperren stehen gespeicherte Website-Cookies wieder zur Verfügung. Bereits offene Seiten bitte neu laden. Neue Identität verwirft diese Anmeldungen.':'After unlocking, saved website cookies are restored. Reload any open pages. A new identity discards those sessions.'));
      homepageForm(v,box,s);
    }else if(name==='search'){
      localSearchView(v,box,actions,rev);
    }else if(name==='whois'){
      whoisView(v,box,actions,rev);
    }else if(name==='analysis'){
      analysisView(v,box,actions);
    }else if(name==='source'){
      if(!v)box.append(el('p',note('source')));
      else {box.append(el('small',v.url));if(v.truncated)box.append(el('p',note('truncated')));box.append(el('pre',v.text));}
    }else if(name==='passwords'){
      const importer=button(tr('Passwörter importieren (CSV)','Import passwords (CSV)'),async()=>{
        importer.disabled=true;
        try{
          const r=await api.run('tool.importPasswords',lang==='de'?'de':'en');
          if(section!=='passwords')return;
          if(!r.ok){
            const errors={csvSize:tr('CSV zu groß (maximal 8 MiB / 50.000 Datensätze).','CSV too large (maximum 8 MiB / 50,000 records).'),csvFormat:tr('Ungültige CSV. Exportiere die Passwörter direkt aus Firefox oder Chrome (UTF-8).','Invalid CSV. Export passwords directly from Firefox or Chrome (UTF-8).'),unavailable:tr('Passwortimport nicht möglich. Prüfe die Datei.','Password import unavailable. Check the file.')};
            feedback(errors[r.error]||note(r.error==='locked'?'lockedError':r.error));return;
          }
          if(r.value?.canceled)return;
          const v=r.value;
          await render();
          if(section==='passwords')feedback(tr('Importiert: ','Imported: ')+v.imported+tr(' · Duplikate: ',' · Duplicates: ')+v.duplicates+tr(' · Konflikte: ',' · Conflicts: ')+v.conflicts+tr(' · Ungültig/nicht HTTPS: ',' · Invalid/non-HTTPS: ')+v.invalid+tr(' · Kapazität: ',' · Capacity: ')+v.capacity);
        }finally{importer.disabled=false;}
      });
      actions.append(importer);
      box.append(el('p',tr('Firefox- und Chrome-Passwortexporte als CSV importieren. Bestehende Passwörter bleiben erhalten. Die Exportdatei enthält Klartextpasswörter. Lösche sie nach erfolgreichem Import sicher.','Import Firefox and Chrome password exports as CSV. Existing passwords are preserved. The export contains plaintext passwords; securely remove it after a successful import.')));
      let origin='';try{const u=new URL(s.url);if(u.protocol==='https:')origin=u.origin;}catch{}
      for(const [key,label] of [['autoFill',lang==='de'?'Passwörter automatisch ausfüllen':'Autofill passwords'],['savePrompts',lang==='de'?'Speichern von Anmeldungen anbieten':'Offer to save logins']]){
        const control=el('label'),check=el('input');check.type='checkbox';check.checked=v[key];
        check.onchange=()=>act('passwordOption',{key,value:check.checked});control.append(check,document.createTextNode(' '+label));actions.append(control);
      }
      if(v.pending)box.append(addRow(v.pending.update?(lang==='de'?'Passwort aktualisieren?':'Update password?'):w.saveLogin+'?',v.pending.origin+' · '+v.pending.username,
        [button(w.save,()=>act('confirmLogin',v.pending.token)),button(w.cancel,()=>act('dismissLogin',v.pending.token))]));
      if(origin){
        actions.append(button(lang==='de'?'Anmeldung aus Seite übernehmen':'Capture sign-in from page',()=>act('capture')),button(lang==='de'?'Login-Diagnose':'Login diagnostics',async()=>{
          const r=await api.run('tool.loginDiagnostics');if(!r.ok){feedback(note(r.error));return;}
          if(section!=='passwords')return;
          const old=$('loginDiagnosticReport');if(old)old.remove();
          const report=el('textarea');report.id='loginDiagnosticReport';report.readOnly=true;report.rows=12;report.style.width='100%';report.value=JSON.stringify(r.value,null,2);
          box.append(report);report.focus();report.select();feedback(lang==='de'?'Nur Formularmerkmale, keine Anmeldedaten. Markierten Bericht bei Bedarf kopieren.':'Form metadata only, no credentials. Copy the selected report if needed.');
        }));
        box.append(el('p',lang==='de'?'Falls keine automatische Abfrage erscheint: Übernimm die ausgefüllte Anmeldung vor dem Absenden oder trage sie unten manuell ein.':'If no automatic prompt appears, capture the filled form before submitting or enter the login manually below.'));
        const form=el('form',undefined,'loginForm'),user=el('input'),pass=el('input');
        user.placeholder=w.username;user.setAttribute('aria-label',w.username);pass.placeholder=w.password;pass.setAttribute('aria-label',w.password);
        user.maxLength=512;pass.maxLength=4096;pass.id='manualPass';pass.type='password';pass.required=true;form.autocomplete='off';
        form.append(user,pass,el('button',w.saveLogin));form.onsubmit=async e=>{e.preventDefault();const result=await act('saveLogin',{origin,username:user.value,password:pass.value});if(result)pass.value='';};
        box.append(el('p',origin),form);
      }else box.append(el('p',note('https')));
      for(const l of v.logins){
        const controls=[button(w.remove,()=>{if(confirm(w.remove+'?'))void act('removeLogin',l.id);})];
        if(l.origin===origin)controls.unshift(button(w.fill,()=>act('fill',l.id,false)));
        box.append(addRow(l.username||w.username,l.origin,controls));
      }
    }else if(name==='downloads'){
      actions.append(markedButton(tr('Abgeschlossene Einträge leeren','Clear finished entries'),'trash',()=>act('clearFiles')),markedButton(tr('Video-Downloads','Video downloads'),'videos',()=>act('open','videos',false)));
      fileRows(v);
    }else if(name==='videos'){
      actions.append(button(w.rescan,()=>render()));
      videoEntries(v.items);
      jobs(v.jobs);
    }
  }
  function videoEntries(items){
    const box=$('toolContent');box.replaceChildren();waitingVideo=!items.length;
      if(!items.length)box.append(el('p',note('video')));
      for(const m of items)box.append(addRow(m.name,m.host+' · '+(m.kind==='record'?'WebM · '+(m.whole?(lang==='de'?'gesamter Clip in Echtzeit':'full clip in real time'):(lang==='de'?'ab aktueller Position':'from playback position')):m.kind==='meta'?'MP4':m.kind==='file'?w.videos:m.kind.toUpperCase()),
        m.protected?[el('small',w.protected)]:[button(m.kind==='record'?(lang==='de'?'Wiedergabe speichern':'Save playback'):w.download,()=>act('download',m.id))]));
  }
  function init(code){
    lang=code.split('_')[0];w=window.pbWords(code);w.whois='WHOIS / IP';w.search=code.startsWith('de')?'Suche':'Search';
    for(const n of document.querySelectorAll('[data-word]'))n.textContent=w[n.dataset.word];
    for(const n of document.querySelectorAll('[data-page]')){n.replaceChildren(symbol(n.dataset.page),document.createTextNode(w[n.dataset.page]));n.onclick=()=>act('open',n.dataset.page,false);}
    $('return').replaceChildren(symbol('external'),document.createTextNode(w.back));
    $('filterTools').placeholder=w.search;$('filterTools').setAttribute('aria-label',w.search);$('filterTools').oninput=entries;
    $('star').title=w.bookmark+' (Ctrl/Cmd+D)';$('star').setAttribute('aria-label',w.bookmark);
    $('importBookmarks').onclick=async()=>{
      if(state.tools.profile!=='open'){pendingImport=true;await act('open','bookmarks',false);return;}
      await act('open','bookmarks',false);await act('importBookmarks');
    };
    api.bookmarkImport(()=>$('importBookmarks').click());api.bookmarkAction(()=>$('star').click());
    $('star').onclick=async()=>{pendingBookmark=state.tools.profile!=='open';await act('bookmark');};
    $('collection').onclick=()=>act('open','history',false);$('clips').onclick=()=>act('open','downloads',false);
    $('loginPromptSave').onclick=()=>act('confirmLogin',state.tools.prompt?.token);$('loginPromptDismiss').onclick=()=>act('dismissLogin',state.tools.prompt?.token);
    $('candidate').onclick=()=>act('open','passwords',false);$('return').onclick=()=>act('close',null,false);
    $('unlockForm').onsubmit=async e=>{
      e.preventDefault();const creating=state.tools.profile==='none';
      const phrase=$('phrase').value;
      if(creating&&phrase!==$('repeatPhrase').value){feedback(note('phrase'));return;}
      $('unlockButton').disabled=true;
      try{if(await act(creating?'create':'unlock',phrase)){secretClear();if(pendingBookmark&&section==='bookmarks')await act('bookmark');if(pendingImport&&section==='bookmarks')await act('importBookmarks');pendingBookmark=false;pendingImport=false;}}
      finally{$('unlockButton').disabled=false;}
    };
    let filePolling=false;
    setInterval(async()=>{
      if(section==='videos'){const r=await api.run('tool.jobs');if(section==='videos'&&r.ok)jobs(r.value);}
      if(section==='downloads'&&!filePolling){
        if($('toolContent').contains(document.activeElement)||$('jobList').contains(document.activeElement))return;
        filePolling=true;const rev=version;
        try{const r=await api.run('tool.fileJobs');if(section==='downloads'&&version===rev&&r.ok)fileRows(r.value);}
        finally{filePolling=false;}
      }
    },650);
    // Late GraphQL responses and lazy-loaded players can arrive after the download panel opens.
    setInterval(async()=>{
      if(section!=='videos'||!waitingVideo||videoPolling)return;
      videoPolling=true;const rev=version;
      try{const r=await api.run('tool.list','videos');if(section==='videos'&&rev===version&&waitingVideo&&r.ok&&r.value.items.length)videoEntries(r.value.items);}
      finally{videoPolling=false;}
    },2500);
  }
  return {init,draw};
})();
