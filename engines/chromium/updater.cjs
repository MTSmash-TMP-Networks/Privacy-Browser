// SPDX-License-Identifier: MIT
'use strict';
// Only the main process uses this module. No guest cookies, URL, credentials or IPC.
const fs=require('node:fs');
const fsp=fs.promises;
const path=require('node:path');
const https=require('node:https');
const crypto=require('node:crypto');
const {Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const {spawn}=require('node:child_process');
const REPO='MTSmash-TMP-Networks/Privacy-Browser';
const BASE=`https://github.com/${REPO}/releases`;
const MANIFEST='Privacy-Browser-update.json';
const LABELS={'darwin-arm64':'macOS-Apple-Silicon.pkg','darwin-x64':'macOS-Intel.pkg','win32-x64':'Windows-x64-Setup.exe','linux-x64':'Linux-amd64.deb'};
const MAX=512*1024*1024, META=128*1024;
const fail=message=>{throw Error(message);};
function version(s){if(typeof s!=='string'||! /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(s))fail('Invalid version');return s.split('.').map(Number);}
function newer(a,b){const x=version(a),y=version(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
function publicKey(pem){if(typeof pem!=='string'||pem.length>8192||!/^-----BEGIN PUBLIC KEY-----\r?\n/.test(pem))fail('Invalid public key');const k=crypto.createPublicKey(pem);if(k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails.modulusLength<3072||k.asymmetricKeyDetails.modulusLength>4096)fail('RSA 3072/4096 required');return k;}
function fingerprint(k){return crypto.createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex').match(/.{2}/g).join(':');}
function b64(s){if(typeof s!=='string'||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))fail('Invalid base64');return Buffer.from(s,'base64');}
function verifyManifest(bytes,key,current,target){
  if(!Buffer.isBuffer(bytes)||bytes.length>META)fail('Manifest too large');
  const envelope=JSON.parse(bytes.toString('utf8'));
  const body=b64(envelope.payload),sig=b64(envelope.signature);
  if(!crypto.verify('sha256',body,key,sig))fail('Invalid release signature');
  const m=JSON.parse(body.toString('utf8'));version(m.version);version(current);
  if(m.schema!==1||m.repository!==REPO||!m.assets||Array.isArray(m.assets)||typeof m.assets!=='object')fail('Invalid release manifest');
  const keys=Object.keys(m.assets);if(!keys.length||keys.some(k=>!Object.hasOwn(LABELS,k)))fail('Unknown target');
  for(const k of keys){const a=m.assets[k];if(!a||a.name!==`Privacy-Browser-${m.version}-${LABELS[k]}`||!Number.isSafeInteger(a.size)||a.size<1||a.size>MAX||typeof a.sha256!=='string'||! /^[a-f0-9]{64}$/.test(a.sha256))fail('Invalid release asset');}
  if(!newer(m.version,current))return null;
  if(!Object.hasOwn(LABELS,target)||!Object.hasOwn(m.assets,target))fail('No installer for this platform');
  const {name,size,sha256}=m.assets[target];return {version:m.version,name,size,sha256};
}
function allowedURL(raw){
  const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)fail('Unsafe update URL');
  if(u.hostname==='github.com'&&u.pathname.startsWith(`/${REPO}/releases/`))return u;
  if(['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname))return u;
  fail('Unsafe update redirect');
}
async function get(raw,signal,redirects=0){
  const u=allowedURL(raw);if(redirects>5)fail('Too many update redirects');
  const res=await new Promise((resolve,reject)=>{
    const req=https.get(u,{agent:false,signal,rejectUnauthorized:true,headers:{'User-Agent':'Privacy-Browser-Updater/1','Accept':'application/octet-stream','Accept-Encoding':'identity'}},resolve);
    req.setTimeout(30000,()=>req.destroy(Error('Update timeout')));req.on('error',reject);
  });
  if([301,302,303,307,308].includes(res.statusCode)){
    const location=res.headers.location;res.destroy();if(!location)fail('Invalid redirect');return get(new URL(location,u).href,signal,redirects+1);
  }
  if(res.statusCode!==200){res.destroy();fail('GitHub HTTP '+res.statusCode);}
  if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();fail('Unexpected encoding');}
  return res;
}
async function readLimited(stream,limit){const chunks=[];let size=0;for await(const c of stream){size+=c.length;if(size>limit){stream.destroy();fail('Response too large');}chunks.push(c);}return Buffer.concat(chunks);}
async function writeVerified(stream,destination,asset,signal,progress=()=>{}){
  let n=0;const hash=crypto.createHash('sha256');
  const meter=new Transform({transform(chunk,_enc,done){n+=chunk.length;if(n>asset.size){done(Error('Installer too large'));return;}hash.update(chunk);progress(n/asset.size);done(null,chunk);}});
  // wx + private staging directory: no arbitrary file overwrite.
  let handle;try{
    handle=await fsp.open(destination,'wx',0o600);
    await pipeline(stream,meter,handle.createWriteStream(),{signal});
    if(n!==asset.size||hash.digest('hex')!==asset.sha256)fail('Installer integrity check failed');
  }catch(e){if(handle){await handle.close().catch(()=>{});await fsp.unlink(destination).catch(()=>{});}stream.destroy();throw e;}
}
async function verifyFile(file,asset){const hash=crypto.createHash('sha256');let n=0;for await(const c of fs.createReadStream(file)){n+=c.length;if(n>asset.size)fail('Installer too large');hash.update(c);}if(n!==asset.size||hash.digest('hex')!==asset.sha256)fail('Installer integrity check failed');}
async function download(asset,dir,signal,progress,transport=get){
  const stage=await fsp.mkdtemp(path.join(dir,'release-'));const dest=path.join(stage,asset.name);
  try{const stream=await transport(`${BASE}/download/v${asset.version}/${asset.name}`,signal);await writeVerified(stream,dest,asset,signal,progress);return dest;}catch(e){await fsp.rm(stage,{recursive:true,force:true});throw e;}
}
function launchWindows(file,sha){
  // Static command; file and PID are data, not interpolated into PowerShell code.
  const program=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const script="try { $p=Get-Process -Id ([int]$env:PB_PARENT_PID) -ErrorAction SilentlyContinue; if($p){$p.WaitForExit()}; if((Get-FileHash -LiteralPath $env:PB_INSTALLER -Algorithm SHA256).Hash -ne $env:PB_INSTALLER_SHA){throw 'Hash mismatch'}; Start-Process -FilePath $env:PB_INSTALLER -ErrorAction Stop } catch { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('Privacy Browser update could not be started. Open the verified installer manually.','Privacy Browser') | Out-Null }";
  return new Promise((resolve,reject)=>{const p=spawn(program,['-NoProfile','-NonInteractive','-Command',script],{detached:true,windowsHide:true,stdio:'ignore',env:{...process.env,PB_PARENT_PID:String(process.pid),PB_INSTALLER:file,PB_INSTALLER_SHA:sha}});p.once('error',reject);p.once('spawn',()=>{p.unref();resolve();});});
}
class Updater{
  constructor({app,dialog,shell,window,dir,de=()=>true,transport=get}){Object.assign(this,{app,dialog,shell,window,dir,de,transport});this.busy=false;this.pending=null;this.controller=null;this.timer=null;}
  t(de,en){return this.de()?de:en;}
  keyPath(){return path.join(this.dir,'publisher-public.pem');}
  autoPath(){return path.join(this.dir,'auto-check');}
  key(){return publicKey(fs.readFileSync(this.keyPath(),'utf8'));}
  hasKey(){try{this.key();return true;}catch{return false;}}
  auto(){return this.hasKey()&&fs.existsSync(this.autoPath());}
  async message(message,detail='',buttons=['OK'],type='info'){const w=this.window();if(!w||w.isDestroyed())return 1;return (await this.dialog.showMessageBox(w,{title:'Privacy Browser Update',message,detail,buttons,type,defaultId:type==='warning'&&buttons.length>1?buttons.length-1:0,cancelId:buttons.length-1,noLink:true})).response;}
  async configure(){
    if(this.busy)return;this.busy=true;
    try{
      if(this.hasKey()){await this.message(this.t('Update-Schlüssel bereits eingerichtet','Update key already configured'),fingerprint(this.key()));return;}
      const w=this.window();if(!w||w.isDestroyed())return;
      const result=await this.dialog.showOpenDialog(w,{title:this.t('Vertrauenswürdigen Herausgeberschlüssel auswählen','Select trusted publisher key'),properties:['openFile'],filters:[{name:'PEM public key',extensions:['pem']}]});if(result.canceled)return;
      if((await fsp.stat(result.filePaths[0])).size>8192)fail('Invalid public key');
      const pem=await fsp.readFile(result.filePaths[0],'utf8'),key=publicKey(pem);
      const yes=await this.message(this.t('Diesem Update-Schlüssel vertrauen?','Trust this update key?'),this.t('Nur den selbst erzeugten oder unabhängig verifizierten öffentlichen Schlüssel verwenden. Fingerabdruck (SHA-256):\n','Use only your own or independently verified public key. SHA-256 fingerprint:\n')+fingerprint(key),[this.t('Vertrauen','Trust'),this.t('Abbrechen','Cancel')],'warning');
      if(yes!==0)return;await fsp.mkdir(this.dir,{recursive:true,mode:0o700});await fsp.writeFile(this.keyPath(),key.export({type:'spki',format:'pem'}),{flag:'wx',mode:0o600});
      await this.message(this.t('Update-Schlüssel eingerichtet','Update key configured'),this.t('Im Hilfe-Menü kannst du jetzt nach Updates suchen.','You can now check for updates in Help.'));
    }catch(e){await this.message(this.t('Schlüssel konnte nicht eingerichtet werden','Could not configure key'),String(e.message).slice(0,250),['OK'],'error');}finally{this.busy=false;}
  }
  async toggleAuto(){
    if(this.busy)return;
    if(!this.hasKey()){await this.configure();return;}
    if(this.auto()){await fsp.unlink(this.autoPath());this.stopTimer();return;}
    if(await this.message(this.t('Automatische Updateprüfung aktivieren?','Enable automatic update checks?'),this.t('Der Browser verbindet sich beim Start und alle 12 Stunden direkt mit GitHub (nicht über den Surf-Proxy). GitHub sieht deine IP-Adresse. Keine Profildaten oder Cookies. Installation nur nach Bestätigung.','Direct GitHub connection at startup and every 12 hours (not through the browsing proxy). GitHub sees your IP address. No profile data or cookies. Installation requires approval.'),[this.t('Aktivieren','Enable'),this.t('Abbrechen','Cancel')])!==0)return;
    await fsp.writeFile(this.autoPath(),'1',{mode:0o600});this.arm();
  }
  stopTimer(){clearTimeout(this.timer);this.timer=null;}
  arm(){this.stopTimer();if(this.auto())this.timer=setTimeout(()=>{void this.check(true).finally(()=>{if(this.auto()){this.stopTimer();this.timer=setTimeout(()=>this.periodic(),12*3600000);this.timer.unref?.();}});},5000);this.timer?.unref?.();}
  periodic(){if(this.auto())void this.check(true).finally(()=>{if(this.auto()){this.timer=setTimeout(()=>this.periodic(),12*3600000);this.timer.unref?.();}});}
  cancel(){this.stopTimer();this.controller?.abort();}
  async check(automatic=false){
    if(this.busy||this.pending)return;
    if(!this.hasKey()){if(!automatic)await this.configure();return;}
    this.busy=true;const ctl=new AbortController();this.controller=ctl;
    const timeout=setTimeout(()=>ctl.abort(),15*60*1000);timeout.unref?.();
    const w=this.window();try{
      if(!automatic&&await this.message(this.t('Nach Updates auf GitHub suchen?','Check GitHub for updates?'),this.t('Direkte HTTPS-Verbindung zu GitHub, ohne Surf-Proxy oder Profildaten.','Direct HTTPS connection to GitHub, without browsing proxy or profile data.'),[this.t('Suchen','Check'),this.t('Abbrechen','Cancel')])!==0)return;
      const bytes=await readLimited(await this.transport(`${BASE}/latest/download/${MANIFEST}`,ctl.signal),META);
      const asset=verifyManifest(bytes,this.key(),this.app.getVersion(),`${process.platform}-${process.arch}`);
      if(!asset){if(!automatic)await this.message(this.t('Der Browser ist aktuell','The browser is up to date'),this.app.getVersion());return;}
      if(await this.message(this.t('Update verfügbar: ','Update available: ')+asset.version,this.t('Signiertes Release-Paket: ','Signed release package: ')+(asset.size/1048576).toFixed(1)+' MiB',[this.t('Herunterladen','Download'),this.t('Später','Later')])!==0)return;
      await fsp.mkdir(this.dir,{recursive:true,mode:0o700});const file=await download(asset,this.dir,ctl.signal,f=>{if(w&&!w.isDestroyed())w.setProgressBar(f);},this.transport);
      if(w&&!w.isDestroyed())w.setProgressBar(-1);
      if(await this.message(this.t('Update geprüft und bereit','Update verified and ready'),this.t('Der Browser wird geschlossen. Der Systeminstaller aktualisiert die vorhandene Installation. Das persönliche Profil bleibt erhalten. Je nach Betriebssystem ist eine Bestätigung nötig.','The browser will close. The system installer upgrades the existing installation. Your profile is retained. OS confirmation may be required.'),[this.t('Browser schließen & installieren','Close & install'),this.t('Später','Later')])===0&&w&&!w.isDestroyed()){
        this.pending={file,asset};w.close();
      }else await this.message(this.t('Installationsdatei gespeichert','Installer saved'),file);
    }catch(e){if(!automatic&&!ctl.signal.aborted)await this.message(this.t('Update nicht durchgeführt','Update not applied'),String(e.message).slice(0,250),['OK'],'warning');}finally{clearTimeout(timeout);this.controller=null;this.busy=false;if(w&&!w.isDestroyed())w.setProgressBar(-1);}
  }
  async launchPending(){
    const item=this.pending;this.pending=null;if(!item)return;
    try{await verifyFile(item.file,item.asset);if(process.platform==='win32')await launchWindows(item.file,item.asset.sha256);else{const error=await this.shell.openPath(item.file);if(error)fail(error);}}
    catch(e){await this.message(this.t('Installer konnte nicht geöffnet werden','Could not open installer'),item.file+'\n'+String(e.message).slice(0,250),['OK'],'error');}
  }
}
module.exports={Updater,REPO,BASE,MANIFEST,LABELS,MAX,META,newer,publicKey,fingerprint,verifyManifest,allowedURL,get,readLimited,writeVerified,verifyFile,download};
