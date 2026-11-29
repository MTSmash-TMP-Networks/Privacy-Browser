'use strict';
// Opt-in, counts only. No field values, field names, raw URLs, tokens, markup,
// cookies, storage contents, or network data enter the report.
function loginDiagnostics(expected){
  if(location.protocol!=='https:'||location.origin!==expected||window!==top)return null;
  const data={forms:0,frames:0,openShadowRoots:0,passwords:{visible:0,hidden:0,formless:0,current:0,newPassword:0,oneTimeCode:0},identifiers:{text:0,email:0,tel:0,number:0,explicitUsername:0},formActions:{sameOrigin:0,otherHttps:0,other:0},truncated:false};
  const roots=[document];let visited=0;
  for(let i=0;i<roots.length;i++){
    const root=roots[i];
    for(const e of root.querySelectorAll('*')){
      if(++visited>30000){data.truncated=true;return data;}
      if(e.shadowRoot){roots.push(e.shadowRoot);data.openShadowRoots++;}
      if(e.tagName==='IFRAME'||e.tagName==='FRAME')data.frames++;
      if(e.tagName==='FORM'){
        data.forms++;let k='other';try{const u=new URL(e.action||location.href,location.href);k=u.origin===expected?'sameOrigin':u.protocol==='https:'?'otherHttps':'other';}catch{}
        data.formActions[k]++;
      }
      if(e.tagName!=='INPUT')continue;
      const hints=(e.autocomplete||'').toLowerCase().split(/\s+/);
      if(e.type==='password'){
        const visible=e.getClientRects().length>0&&!e.disabled&&!e.readOnly&&getComputedStyle(e).visibility==='visible'&&(!e.checkVisibility||e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}));
        data.passwords[visible?'visible':'hidden']++;
        if(!e.form)data.passwords.formless++;
        for(const [hint,key] of [['current-password','current'],['new-password','newPassword'],['one-time-code','oneTimeCode']])if(hints.includes(hint))data.passwords[key]++;
      }else if(['text','email','tel','number'].includes(e.type))data.identifiers[e.type]++;
      if(hints.includes('username'))data.identifiers.explicitUsername++;
    }
  }
  return data;
}
module.exports={loginDiagnostics};
