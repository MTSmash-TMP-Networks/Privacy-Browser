// SPDX-License-Identifier: MIT
'use strict';
const path=require('node:path');
const meta=require('./package.json');
const ICON=path.join(__dirname,'ui','privacy-browser.png');
const ABOUT_ROUTES=Object.freeze(['about-de.html','about-en.html']);
function escape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);}
function renderAbout({de=true,version=meta.version,chrome='',electron=''}={}){
  const t=(d,e)=>de?d:e, esc=escape;
  return '<!doctype html>\n<html lang="'+(de?'de':'en')+'" class="tmp-about"><head><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\'; style-src \'self\'; script-src \'self\'; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>'+t('Über Privacy Browser','About Privacy Browser')+'</title>'+
    '<link rel="stylesheet" href="about.css"><link rel="stylesheet" href="tmp-theme.css"><script src="about.js" defer></script></head><body>'+
    '<header class="hero"><img id="brand-icon" src="privacy-browser.png" width="160" height="160" alt="">'+
    '<div class="hero-copy"><img class="tmp-about-logo" src="tmp-networks-logo.png" alt="TMP Networks" width="1024" height="98"><h1>PRIVACY <span>BROWSER</span></h1>'+
    '<p>'+t('Dein Browser für mehr Privatsphäre','Your privacy-focused web browser')+'</p><div class="version">Version '+esc(version)+'</div></div></header>'+
    '<main><dl class="credits"><div><dt>'+t('Hersteller','Manufacturer')+'</dt><dd>'+esc(meta.companyName)+'</dd></div>'+
    '<div><dt>'+t('Programmierer','Programmer')+'</dt><dd>'+esc(meta.author)+'</dd></div></dl>'+
    '<div class="runtime">Chromium '+esc(chrome)+' <span aria-hidden="true">·</span> Electron '+esc(electron)+'</div>'+
    '<footer><span>Privacy Browser</span><button id="close-about" type="button" autofocus>OK</button></footer></main></body></html>';
}
module.exports={ICON,ABOUT_ROUTES,renderAbout};
