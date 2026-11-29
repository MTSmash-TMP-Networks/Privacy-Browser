'use strict';
const collect = require('./collect.cjs');
const {embedAssets}=require('./snapshot.cjs');
const {webURL, partition, seal} = require('../../network.cjs');
const ENDPOINT = 'http://tmp-search.de:7001/api/index_full';
const SCRIPT = '(' + collect.toString() + ')()';
const VISUAL_SCRIPT = '(' + collect.toString() + ')(true)';
const MAX = 8 * 1024 * 1024;
// The target is compiled into the trusted process. The page supplies neither the endpoint nor a command.
function makeTransport(session) {
  let state;
  return {
    async post(body, group, signal) {
      if (!state || state.group !== group) {
        const ses = session.fromPartition(partition(),{cache:false});
        seal(ses);
        ses.webRequest.onBeforeRequest({urls:['<all_urls>']},(d,done)=>done({cancel:d.method!=='POST'||d.url!==ENDPOINT}));
        const ready = ses.setProxy(group.route ? {mode:'fixed_servers',proxyRules:group.route,proxyBypassRules:'<-loopback>'} : {mode:'system'});
        state={group,ses,ready};
      }
      const selected=state; await selected.ready;
      if (signal.aborted || selected!==state || !group.live) throw Error('cancelled');
      const response = await selected.ses.fetch(ENDPOINT,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body,signal});
      const code=response.status;
      if (response.body) await response.body.cancel().catch(()=>{});
      return code;
    },
    reset(){const previous=state;state=null;if(previous)void previous.ses.closeAllConnections().catch(()=>{});}
  };
}
class Scraper {
  constructor(host,transport) {this.host=host;this.transport=transport;this.origins=new Set();this.generation=0;this.last=new WeakMap();this.job=null;this.timer=null;this.message='';this.http=0;this.images=0;this.visual=false;this.embedded=0;this.missing=0;}
  active(tab) {return !!tab && this.host.current()===tab && !tab.contents.isDestroyed() && this.host.group()?.live;}
  context(tab=this.host.current()) {if(!this.active(tab))return null;return webURL(tab.contents.getURL());}
  summary() {const url=this.context();return {available:!!url,origin:url?.origin||'',auto:!!url&&this.origins.has(url.origin),busy:!!this.job,message:this.message,http:this.http,images:this.images,visual:this.visual,embedded:this.embedded,missing:this.missing};}
  notice(message,http=0){this.message=message;this.http=http;this.host.send();}
  cancel(){this.generation++;clearTimeout(this.timer);this.timer=null;if(this.job)this.job.abort();this.job=null;this.message='';this.http=0;this.images=0;this.visual=false;this.embedded=0;this.missing=0;}
  reset(){this.cancel();this.origins.clear();this.last=new WeakMap();this.transport.reset();}
  schedule(tab){
    if (!this.active(tab)) return;
    clearTimeout(this.timer);this.timer=null;
    const url=this.context(tab),epoch=tab?.scrapeEpoch;
    if(!url || !this.origins.has(url.origin) || tab.busy || this.last.get(tab)===epoch)return;
    this.timer=setTimeout(()=>{if(this.active(tab)&&tab.scrapeEpoch===epoch&&this.origins.has(url.origin))void this.send(tab,true);},1200);
  }
  auto(tab,origin,on){const url=this.context(tab);if(!url||url.origin!==origin)return false;
    if(on)this.origins.add(origin);else {this.origins.delete(origin);this.cancel();}
    this.schedule(tab);this.host.send();return true;
  }
  async send(tab,automatic=false,visual=false){
    const url=this.context(tab),group=this.host.group(),epoch=tab?.scrapeEpoch;
    if(!url||this.job||tab.busy||(automatic&&visual)||automatic&&(!this.origins.has(url.origin)||this.last.get(tab)===epoch))return false;
    const generation=this.generation, controller=new AbortController();this.job=controller;this.last.set(tab,epoch);this.images=0;this.visual=false;this.embedded=0;this.missing=0;this.visual=visual;this.notice('sending');
    const current=()=>this.active(tab)&&this.host.group()===group&&this.generation===generation&&tab.scrapeEpoch===epoch&&this.context(tab)?.href===url.href&&!controller.signal.aborted;
    const timeout=setTimeout(()=>controller.abort(),20000);
    try{
      const result=await tab.contents.executeJavaScriptInIsolatedWorld(1624,[{code:visual?VISUAL_SCRIPT:SCRIPT}]);
      if(!current())return false;
      if(result?.error==='sensitive'||result?.error==='size'||result?.error==='page'){this.notice(result.error);return false;}
      const p=result?.payload;
      if(result?.documentURL!==url.href||!p||webURL(p.url)?.origin!==url.origin||typeof p.html_content!=='string'||typeof p.text_content!=='string'||!Array.isArray(p.image_urls)||!Array.isArray(p.video_urls)){this.notice('page');return false;}
      if(visual){
        const snapshot=await embedAssets(tab.contents,p.html_content,result.snapshot,current);
        if(!current())return false;
        p.html_content=snapshot.html;this.embedded=snapshot.embedded;this.missing=snapshot.missing;
      }
      const body=JSON.stringify(p);if(Buffer.byteLength(body)>MAX){this.notice('size');return false;}
      const status=await this.transport.post(body,group,controller.signal);
      if(!current())return false;
      this.images=p.image_urls.length;this.notice(status>=200&&status<300?'sent':'failed',status);return status>=200&&status<300;
    }catch{if(this.generation===generation)this.notice('failed');return false;}
    finally{clearTimeout(timeout);if(this.job===controller){this.job=null;this.host.send();}}
  }
}
module.exports={Scraper,makeTransport,ENDPOINT};
