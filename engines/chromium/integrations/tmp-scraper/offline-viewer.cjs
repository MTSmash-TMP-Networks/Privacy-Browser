'use strict';
const {BrowserWindow,session}=require('electron');
const {randomUUID}=require('node:crypto');
const {partition,seal}=require('../../network.cjs');
const MAX=128*1024*1024;
const SCHEME='privacy-archive';
const CSP="sandbox; default-src 'none'; script-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function allowedRequest(d,record){
  if(!record||!record.live||d.method!=='GET')return false;
  if(d.webContentsId!=null&&d.webContentsId!==record.id||d.webContents?.id!=null&&d.webContents.id!==record.id)return false;
  if(d.resourceType==='mainFrame')return d.url===record.url;
  if(d.resourceType==='image')return d.url.length<=MAX&&/^data:(?:,|image\/(?:png|jpeg|gif|webp|avif|bmp);base64,)/i.test(d.url);
  if(d.resourceType==='font')return d.url.length<=MAX&&/^data:font\/(?:woff2?|ttf|otf);base64,/i.test(d.url);
  return false;
}
class OfflineViewer{
  constructor(){this.ses=null;this.record=null;}
  init(){
    if(this.ses)return this.ses;
    const ses=session.fromPartition(partition(),{cache:false});seal(ses);
    ses.webRequest.onBeforeRequest({urls:['<all_urls>']},(d,cb)=>cb({cancel:!allowedRequest(d,this.record)}));
    ses.protocol.handle(SCHEME,req=>{
      const r=this.record;
      if(!r?.live||req.method!=='GET'||req.url!==r.url)return new Response(null,{status:404});
      return new Response(r.html,{headers:{
        'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':CSP,
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
      }});
    });
    this.ses=ses;return ses;
  }
  close(){
    const r=this.record;this.record=null;
    if(r){r.live=false;r.html='';if(!r.window.isDestroyed())r.window.destroy();}
  }
  async open(html,{parent,icon,de=true}={}){
    if(typeof html!=='string'||!html||Buffer.byteLength(html)>MAX||!parent||parent.isDestroyed())return false;
    this.close();
    const ses=this.init(),title=de?'TMP Networks · Offline-Webseite':'TMP Networks · Offline page';
    const window=new BrowserWindow({parent,show:false,width:1100,height:800,minWidth:450,minHeight:320,title,icon,backgroundColor:'#ffffff',autoHideMenuBar:true,
      webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,
        javascript:false,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,plugins:false,webgl:false,devTools:false,spellcheck:false,navigateOnDragDrop:false,safeDialogs:true}});
    if(process.platform!=='darwin')window.setMenu(null);
    const wc=window.webContents;
    const r={window,id:wc.id,live:true,html,url:SCHEME+'://snapshot/'+randomUUID()+'/index.html'};
    this.record=r;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    for(const name of ['will-navigate','will-frame-navigate','will-redirect','will-attach-webview'])wc.on(name,e=>e.preventDefault());
    window.on('page-title-updated',e=>e.preventDefault());
    wc.on('before-input-event',(e,input)=>{if(input.type==='keyDown'&&input.key==='Escape'){e.preventDefault();window.close();}});
    window.once('closed',()=>{r.live=false;r.html='';if(this.record===r)this.record=null;});
    try{
      await window.loadURL(r.url);
      if(this.record!==r||!r.live||window.isDestroyed())return false;
      window.show();return true;
    }catch{if(this.record===r)this.close();return false;}
  }
}
module.exports={OfflineViewer,allowedRequest,CSP,SCHEME};
