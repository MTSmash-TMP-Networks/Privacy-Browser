'use strict';
const {execFile}=require('node:child_process'),fs=require('node:fs');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const DESKTOP='privacy-browser.desktop',SCHEMES=['x-scheme-handler/http','x-scheme-handler/https'];
const windowsSettings='ms-settings:defaultapps?registeredAppUser=Privacy%20Browser';
const macSettings='x-apple.systempreferences:com.apple.Desktop-Settings.extension';
async function linuxDefault(run=exec){
  const call=(cmd,args)=>run(cmd,args,{timeout:10000,maxBuffer:8192,windowsHide:true});
  // Set the desktop's default browser and its two web URI associations.
  await call('xdg-settings',['set','default-web-browser',DESKTOP]);
  await call('xdg-mime',['default',DESKTOP,...SCHEMES]);
  const {stdout}=await call('xdg-settings',['get','default-web-browser']);
  if(stdout.trim()!==DESKTOP)return false;
  for(const scheme of SCHEMES){
    const r=await call('xdg-mime',['query','default',scheme]);if(r.stdout.trim()!==DESKTOP)return false;
  }
  return true;
}
async function chooseDefault({platform=process.platform,dialog,shell,win,de,installed=()=>fs.existsSync('/usr/share/applications/'+DESKTOP),run=exec}){
  if(!['win32','darwin','linux'].includes(platform))return false;
  const confirmation=await dialog.showMessageBox(win,{type:'question',title:'Privacy Browser',
    message:de?'Privacy Browser als Standardbrowser verwenden?':'Use Privacy Browser as your default browser?',
    detail:platform==='linux'?(de?'HTTP- und HTTPS-Links werden künftig mit Privacy Browser geöffnet.':'HTTP and HTTPS links will open with Privacy Browser.'):(de?'Wähle Privacy Browser in den Systemeinstellungen als Standard-Webbrowser aus.':'Select Privacy Browser as your default web browser in System Settings.'),
    buttons:de?['Abbrechen',platform==='linux'?'Als Standard setzen':'Systemeinstellungen öffnen']:['Cancel',platform==='linux'?'Set as default':'Open System Settings'],defaultId:0,cancelId:0});
  if(confirmation.response!==1)return false;
  try{
    if(platform==='win32'){
      try{await shell.openExternal(windowsSettings);}catch{await shell.openExternal('ms-settings:defaultapps');}
      return true;
    }
    if(platform==='darwin'){await shell.openExternal(macSettings);return true;}
    if(!installed()||!await linuxDefault(run))throw Error('default association');
    await dialog.showMessageBox(win,{type:'info',title:'Privacy Browser',message:de?'Privacy Browser ist jetzt als Standardbrowser eingestellt.':'Privacy Browser is now set as the default browser.'});return true;
  }catch{
    await dialog.showMessageBox(win,{type:'warning',title:'Privacy Browser',message:de?'Standardbrowser konnte nicht automatisch eingestellt werden.':'Could not set the default browser automatically.',detail:de?'Wähle Privacy Browser in den Standard-Anwendungen deines Systems aus. Die installierte Desktop-Version ist erforderlich.':'Select Privacy Browser in your system default applications. The installed desktop version is required.'});return false;
  }
}
function externalLinks(args){
  return [...new Set((Array.isArray(args)?args:[]).slice(0,128).map(raw=>require('./network.cjs').webURL(raw)?.href).filter(Boolean))].slice(0,16);
}
module.exports={chooseDefault,linuxDefault,externalLinks,DESKTOP};
