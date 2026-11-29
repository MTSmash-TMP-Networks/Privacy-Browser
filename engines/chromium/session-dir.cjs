'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{randomBytes}=require('node:crypto');
const leaf=/^privacy-shell-(\d+)-[A-Za-z0-9]{6}$/;
function cleanup(dir) {
  try {fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:60});}catch{/* Retry on the next launch. */}
}
function createSession(base) {
  // Linux containers can share /dev/shm while identical PID numbers refer to different processes.
  let scope=process.platform;
  if(process.platform==='linux'){
    try {scope=fs.readlinkSync('/proc/self/ns/pid');}
    catch {scope='unknown-'+randomBytes(12).toString('hex');}
  }
  for(const entry of fs.readdirSync(base,{withFileTypes:true})) {
    const match=entry.name.match(leaf);
    if(!entry.isDirectory()||!match)continue;
    const dir=path.join(base,entry.name);
    try {
      const st=fs.lstatSync(dir);
      if(process.getuid&&(st.uid!==process.getuid()||(st.mode&0o077)!==0))continue;
      const pid=Number(match[1]);
      const mark=fs.readFileSync(path.join(dir,'owner'),'utf8');
      const parts=mark.split(' ');
      if(parts.length!==4||parts[0]!=='PB02'||parts[1]!==String(pid)||parts[2]!==scope||!/^[0-9a-f]{64}$/.test(parts[3]))continue;
      // A live helper is responsible for recent sessions, including orderly shutdown.
      if(Date.now()-st.mtimeMs<60000)continue;
      try {process.kill(pid,0);continue;} catch(e){if(e.code!=='ESRCH')continue;}
      cleanup(dir);
    }catch{/* Another instance may have completed the cleanup. */}
  }
  const dir=fs.mkdtempSync(path.join(base,'privacy-shell-'+process.pid+'-'));
  const token='PB02 '+process.pid+' '+scope+' '+randomBytes(32).toString('hex');
  fs.writeFileSync(path.join(dir,'owner'),token,{mode:0o600,flag:'wx'});
  return {dir,token};
}
// The helper inherits a private pipe. Its fixed program accepts no website data.
// Chromium can perform final writes after Node's exit handlers have returned.
const posix=[
  'set -eu','/usr/bin/printf "ready\\n"','/bin/cat >/dev/null',
  'while kill -0 "$PB_PID" 2>/dev/null; do /bin/sleep 1; done',
  'test -d "$PB_DIR" && test ! -L "$PB_DIR"',
  'test "$(/bin/cat "$PB_DIR/owner")" = "$PB_TOKEN"',
  '/bin/sleep 1','/bin/rm -rf -- "$PB_DIR"'
].join('\n');
// The native Windows cleaner is built from reviewed source and bundled separately.
// Its SHA-256 is pinned in app.asar for installed builds.
function startWindowsCleaner({dir,token}){
  return new Promise((resolve,reject)=>{
    const packaged=/(?:^|[\\/])app\.asar(?:[\\/]|$)/i.test(__dirname);
    const command=path.join(packaged?process.resourcesPath:__dirname,'session-cleaner.exe');
    const expected=fs.readFileSync(path.join(__dirname,'session-cleaner.sha256'),'ascii').trim();
    const st=fs.lstatSync(command);
    if(!st.isFile()||st.isSymbolicLink()||!/^[0-9a-f]{64}$/.test(expected)||
      require('node:crypto').createHash('sha256').update(fs.readFileSync(command)).digest('hex')!==expected)
      throw Error('Native session cleanup helper integrity check failed');
    const env={...process.env,PB_DIR:dir,PB_PID:String(process.pid),PB_TOKEN:token};
    const ready=path.join(dir,'cleaner-ready');
    const child=spawn(command,[],{env,stdio:'ignore',detached:true,windowsHide:true});
    let settled=false,poll,timer;
    const stop=()=>{clearInterval(poll);clearTimeout(timer);};
    const fail=err=>{if(settled)return;settled=true;stop();try{child.kill();}catch{}reject(err);};
    child.once('error',fail);
    child.once('exit',(code,signal)=>fail(Error('Native session cleanup helper exited ('+(signal||code)+')')));
    poll=setInterval(()=>{
      if(settled)return;
      try{
        if(fs.readFileSync(ready,'utf8')!==token)return;
        if(child.exitCode!==null||child.signalCode!==null){fail(Error('Native session cleanup helper stopped before startup'));return;}
        settled=true;stop();child.unref();resolve();
      }catch{/* Helper has not written the complete readiness file yet. */}
    },50);
    timer=setTimeout(()=>fail(Error('Native session cleanup helper did not start')),20000);
  });
}
function startCleaner({dir,token}) {
  if(process.platform==='win32')return startWindowsCleaner({dir,token});
  return new Promise((resolve,reject)=>{
    const command='/bin/sh',args=['-c',posix];
    const env={...process.env,PB_DIR:dir,PB_PID:String(process.pid),PB_TOKEN:token};
    const child=spawn(command,args,{env,stdio:['pipe','pipe','pipe'],detached:true,windowsHide:true});
    let started=false,buf='',errors='';
    child.stderr.on('data',chunk=>{if(!started)errors=(errors+chunk.toString('utf8')).slice(-2000);});
    const detail=()=>errors.trim()?': '+errors.trim():'';
    const timer=setTimeout(()=>{if(!started){child.kill();reject(Error('Session cleanup helper did not start'+detail()));}},15000);
    child.on('error',err=>{clearTimeout(timer);reject(err);});
    child.on('close',(code,signal)=>{if(!started){clearTimeout(timer);reject(Error('Session cleanup helper exited ('+(signal||code)+')'+detail()));}});
    child.stdout.on('data',chunk=>{
      buf+=chunk.toString('utf8');
      if(!started&&buf.trim()==='ready'){
        started=true;clearTimeout(timer);child.stdout.destroy();child.stderr.destroy();child.unref();child.stdin.unref?.();
        child.stdin.on('error',()=>{});process.once('exit',()=>child.stdin.destroy());resolve();
      }
    });
  });
}
module.exports={createSession,startCleaner,cleanup};
