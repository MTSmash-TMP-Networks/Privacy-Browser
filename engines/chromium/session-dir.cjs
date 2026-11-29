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
const windows=[
  "$ErrorActionPreference='Stop'",
  '$owner=Get-Process -Id ([int]$env:PB_PID)',
  "[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()",
  '$null=[Console]::In.ReadToEnd(); $owner.WaitForExit()',
  "$marker=[IO.Path]::Combine($env:PB_DIR,'owner')",
  'if([IO.File]::ReadAllText($marker) -cne $env:PB_TOKEN){exit 1}',
  'for($i=0;$i -lt 30;$i++){Start-Sleep -Milliseconds 300;try{[IO.Directory]::Delete($env:PB_DIR,$true);exit 0}catch{}}','exit 1'
].join('\n');
function startCleaner({dir,token}) {
  return new Promise((resolve,reject)=>{
    const win=process.platform==='win32';
    const command=win?path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'/bin/sh';
    const args=win?['-NoProfile','-NoLogo','-NonInteractive','-EncodedCommand',Buffer.from(windows,'utf16le').toString('base64')]:['-c',posix];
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
