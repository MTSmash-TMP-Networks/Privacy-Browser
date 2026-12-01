'use strict';
// A single local search session belongs to the active native tab, never to
// a hidden renderer or a different navigation. Search text stays in RAM.
class PageFind{
  constructor(){this.session=null;}
  valid(tab){return !!this.session&&this.session.tab===tab&&!tab.contents.isDestroyed()&&this.session.epoch===tab.scrapeEpoch;}
  open(tab){
    if(!tab?.url||tab.contents.isDestroyed())return false;
    if(!this.valid(tab)){this.close();this.session={tab,epoch:tab.scrapeEpoch,query:'',matchCase:false,id:null,matches:0,ordinal:0,pending:false};}
    return true;
  }
  state(tab){
    const s=this.session;
    return this.valid(tab)?{open:true,matches:s.matches,ordinal:s.ordinal,pending:s.pending}: {open:false,matches:0,ordinal:0,pending:false};
  }
  close(){
    const s=this.session;this.session=null;
    try{if(s&&!s.tab.contents.isDestroyed())s.tab.contents.stopFindInPage('clearSelection');}catch{}
  }
  async search(tab,query,matchCase=false,direction=1){
    if(!this.valid(tab)||typeof query!=='string'||query.length>512||typeof matchCase!=='boolean'||![1,-1].includes(direction))return false;
    const s=this.session,wc=tab.contents;
    if(!query.trim()){
      s.query='';s.id=null;s.early=null;s.matches=0;s.ordinal=0;s.pending=false;
      wc.stopFindInPage('clearSelection');return true;
    }
    const fresh=s.query!==query||s.matchCase!==matchCase||s.id===null;
    s.query=query;s.matchCase=matchCase;s.pending=true;s.id=null;s.early=null;
    if(fresh){s.matches=0;s.ordinal=0;}
    try{
      // Electron maps findNext to Blink new_session (true for a new search).
      const id=await wc.findInPage(query,{forward:direction===1,findNext:fresh,matchCase});
      if(!this.valid(tab)||this.session!==s)return false;
      s.id=id;if(s.early?.requestId===id)this.result(tab,s.early);s.early=null;return true;
    }catch{if(this.session===s){s.pending=false;s.id=null;}return false;}
  }
  step(tab,direction){
    if(!this.valid(tab)||!this.session.query)return false;
    return this.search(tab,this.session.query,this.session.matchCase,direction);
  }
  result(tab,value){
    const s=this.session;
    if(!this.valid(tab)||!value?.finalUpdate)return false;
    if(s.id===null&&s.pending){s.early=value;return false;}
    if(value.requestId!==s.id)return false;
    s.matches=Math.max(0,Number.isInteger(value.matches)?value.matches:0);
    s.ordinal=Math.max(0,Math.min(s.matches,Number.isInteger(value.activeMatchOrdinal)?value.activeMatchOrdinal:0));
    s.pending=false;return true;
  }
}
module.exports={PageFind};
