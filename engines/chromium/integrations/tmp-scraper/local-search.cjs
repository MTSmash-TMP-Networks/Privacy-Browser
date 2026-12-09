'use strict';
const {Worker}=require('node:worker_threads');
const path=require('node:path');
class LocalSearch{
  constructor(directory){this.directory=directory;this.worker=null;this.pending=new Map();this.seq=0;}
  request(action,arg){
    if(this.pending.size>=8)return Promise.reject(Error('busy'));
    if(!this.worker){
      const worker=new Worker(path.join(__dirname,'local-worker.cjs'),{workerData:{directory:this.directory}});
      this.worker=worker;
      const fail=()=>{
        if(this.worker!==worker)return;
        this.worker=null;
        for(const p of this.pending.values())p.reject(Error('storage'));
        this.pending.clear();
      };
      worker.on('error',fail);worker.on('exit',fail);
      worker.on('message',m=>{const p=this.pending.get(m.id);if(!p)return;this.pending.delete(m.id);m.ok?p.resolve(m.value):p.reject(Error(m.error));if(!this.pending.size)worker.unref();});
    }
    const worker=this.worker,id=++this.seq;worker.ref();
    return new Promise((resolve,reject)=>{
      this.pending.set(id,{resolve,reject});
      try{worker.postMessage({id,action,arg});}catch(e){this.pending.delete(id);if(!this.pending.size)worker.unref();reject(e);}
    });
  }
  async close(){const w=this.worker;if(!w)return;try{await this.request('stop');}catch{}if(this.worker===w){await w.terminate();}}
}
module.exports={LocalSearch};
