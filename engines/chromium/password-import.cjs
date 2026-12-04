'use strict';
const fs=require('node:fs/promises');
const {TextDecoder}=require('node:util');
const {saveLogin}=require('./profile.cjs');
const MAX_BYTES=8*1024*1024, MAX_ROWS=50000, MAX_COLUMNS=64, MAX_LOGINS=1500;

// CSV exported by Firefox and Chromium: quoted fields, doubled quotes, LF,
// CRLF and embedded line breaks. Never evaluate spreadsheet formulas or HTML.
function parsePasswords(raw){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>MAX_BYTES)throw Error('csvSize');
  if(raw.charCodeAt(0)===0xfeff)raw=raw.slice(1);
  let row=[],field='',state=0,header=null,rows=0,invalid=0;
  const entries=[];
  function cell(){
    if(row.length>=MAX_COLUMNS)throw Error('csvFormat');
    row.push(field);field='';state=0;
  }
  function finish(){
    cell();
    const values=row;row=[];
    if(values.every(v=>v===''))return;
    if(!header){
      const names=values.map(v=>v.trim().toLowerCase());
      if(['url','username','password'].some(k=>names.filter(v=>v===k).length!==1))throw Error('csvFormat');
      header={url:names.indexOf('url'),username:names.indexOf('username'),password:names.indexOf('password'),realm:names.indexOf('httprealm'),length:names.length};
      return;
    }
    if(++rows>MAX_ROWS)throw Error('csvSize');
    if(values.length!==header.length||header.realm>=0&&values[header.realm]!==''){invalid++;return;}
    const rawURL=values[header.url].trim(),username=values[header.username],password=values[header.password];
    let url;
    try{
      if(!/^https:\/\//i.test(rawURL)||/[\u0000-\u0020\u007f\\]/.test(rawURL))throw Error();
      url=new URL(rawURL);
      if(url.protocol!=='https:'||url.username||url.password||!url.hostname)throw Error();
    }catch{invalid++;return;}
    if(username.length>512||!password.length||password.length>4096||username.includes('\0')||password.includes('\0')){invalid++;return;}
    entries.push({origin:url.origin,username,password});
  }
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(state===1){
      if(c==='"'){if(raw[i+1]==='"'){field+='"';i++;}else state=2;}
      else field+=c;
      continue;
    }
    if(c===','){cell();continue;}
    if(c==='\r'||c==='\n'){if(c==='\r'&&raw[i+1]==='\n')i++;finish();continue;}
    if(state===2)throw Error('csvFormat');
    if(c==='"'){if(state!==0||field.length)throw Error('csvFormat');state=1;continue;}
    field+=c;state=3;
  }
  if(state===1)throw Error('csvFormat');
  if(row.length||field.length||state!==0)finish();
  if(!header)throw Error('csvFormat');
  return {entries,invalid,rows};
}
function applyPasswords(data,parsed){
  const stats={imported:0,duplicates:0,conflicts:0,invalid:parsed.invalid,capacity:0};
  const key=(origin,username)=>JSON.stringify([origin,username]);
  const existing=new Map(data.logins.map(v=>[key(v.origin,v.username),v.password]));
  for(const entry of parsed.entries){
    const k=key(entry.origin,entry.username);
    if(existing.has(k)){stats[existing.get(k)===entry.password?'duplicates':'conflicts']++;continue;}
    if(data.logins.length>=MAX_LOGINS){stats.capacity++;continue;}
    saveLogin(data,entry.origin,entry.username,entry.password);
    existing.set(k,entry.password);stats.imported++;
  }
  return stats;
}
async function importPasswords(profile,dialog,win,{de=false}={}){
  if(!profile.unlocked)throw Error('locked');
  const key=profile.key;
  const valid=()=>profile.unlocked&&profile.key===key;
  const choice=await dialog.showOpenDialog(win,{title:de?'Passwort-CSV auswählen':'Choose password CSV',properties:['openFile'],filters:[{name:'CSV',extensions:['csv']}]});
  if(choice.canceled||choice.filePaths?.length!==1)return {canceled:true};
  if(!valid())throw Error('locked');
  let buf,raw;
  const handle=await fs.open(choice.filePaths[0],'r');
  try{
    const st=await handle.stat();
    if(!st.isFile()||st.size>MAX_BYTES)throw Error('csvSize');
    buf=Buffer.alloc(st.size+1);
    let got=0;
    while(got<buf.length){
      const r=await handle.read(buf,got,buf.length-got,got);
      if(!r.bytesRead)break;got+=r.bytesRead;
    }
    if(got!==st.size)throw Error('csvFormat');
    try{raw=new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,got));}catch{throw Error('csvFormat');}
  }finally{buf?.fill(0);await handle.close();}
  if(!valid())throw Error('locked');
  const parsed=parsePasswords(raw);raw=null;
  try{
    const preview=applyPasswords(profile.read(),parsed);
    if(!preview.imported)return preview;
    const message=de?'Passwörter in das verschlüsselte Profil importieren?':'Import passwords into the encrypted profile?';
    const detail=de
      ? 'Neue Einträge: '+preview.imported+' | Duplikate: '+preview.duplicates+' | Konflikte: '+preview.conflicts+' | Ungültig/nicht HTTPS: '+preview.invalid+' | Profil voll: '+preview.capacity+'\nBestehende Passwörter werden nicht überschrieben. Die CSV bleibt unverschlüsselt auf deinem Datenträger.'
      : 'New entries: '+preview.imported+' | Duplicates: '+preview.duplicates+' | Conflicts: '+preview.conflicts+' | Invalid/non-HTTPS: '+preview.invalid+' | Capacity: '+preview.capacity+'\nExisting passwords will not be overwritten. The CSV remains unencrypted on your disk.';
    const confirm=await dialog.showMessageBox(win,{type:'question',buttons:de?['Abbrechen','Importieren']:['Cancel','Import'],defaultId:0,cancelId:0,noLink:true,message,detail});
    if(confirm.response!==1)return {canceled:true};
    if(!valid())throw Error('locked');
    return profile.change(data=>applyPasswords(data,parsed));
  }finally{for(const entry of parsed.entries){entry.password='';entry.username='';}parsed.entries.length=0;}
}
module.exports={parsePasswords,applyPasswords,importPasswords};
