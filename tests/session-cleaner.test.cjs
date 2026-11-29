'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {setTimeout:sleep}=require('node:timers/promises');

test('session cleanup helper starts, preserves live session and removes it after exit',{timeout:50000},async()=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'pb-cleaner-test-'));
  const staged=process.platform==='win32'?process.env.PB_TEST_CHROMIUM_APP:null;
  if(process.platform==='win32')assert.ok(staged,'Use tools/build.py --test to build the native Windows cleaner');
  const modulePath=staged?path.join(staged,'session-dir.cjs'):path.resolve(__dirname,'../engines/chromium/session-dir.cjs');
  const script="const fs=require('node:fs'),path=require('node:path'); const c=require(process.argv[1]); const s=c.createSession(process.argv[2]); process.on('message',()=>process.exit(0)); c.startCleaner(s).then(()=>{fs.writeFileSync(path.join(s.dir,'fixture'),'test');process.send(s.dir);}).catch(e=>{console.error(e);process.exit(1)});";
  const child=spawn(process.execPath,['-e',script,modulePath,base],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
  let errors='';child.stderr.on('data',b=>{errors=(errors+b.toString()).slice(-4000);});
  const exited=once(child,'exit');
  try{
    const dir=await Promise.race([
      once(child,'message',{signal:AbortSignal.timeout(25000)}).then(([value])=>value),
      exited.then(([code,signal])=>{throw Error('Owner exited before ready: '+(signal||code)+' '+errors)})
    ]);
    assert.equal(path.dirname(dir),base);
    await sleep(400);
    assert.equal(child.exitCode,null,'Session owner exited unexpectedly');
    assert.equal(fs.readFileSync(path.join(dir,'fixture'),'utf8'),'test');
    child.send('exit');
    const [code,signal]=await exited;
    assert.equal(signal,null);assert.equal(code,0,errors);
    for(let i=0;i<200&&fs.existsSync(dir);i++)await sleep(100);
    assert.ok(!fs.existsSync(dir),'Helper did not remove the closed session');
  }finally{
    if(child.exitCode===null&&child.signalCode===null){child.kill();await exited.catch(()=>{});}
    fs.rmSync(base,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
});
