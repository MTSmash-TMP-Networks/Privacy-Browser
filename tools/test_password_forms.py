#!/usr/bin/env python3
"""Real DOM fixture test in Chromium, using only a local throwaway HTTPS server."""
import os, pathlib, subprocess, tempfile, ssl, threading, http.server, shutil
ROOT=pathlib.Path(__file__).resolve().parents[1]
JS=r'''
const origin=location.origin, secret={username:'alice',password:'dummy-local-only'}, result=[];
function check(name,html,fn){document.body.innerHTML=html;try{if(!fn())throw Error('assertion');result.push('PASS '+name);}catch(e){result.push('FAIL '+name+': '+e.message);}}
const normal='<form action="/account"><input name="email" autocomplete="username"><input name="pass" type="password" autocomplete="current-password"><button>Sign in</button></form>';
const input=()=>document.querySelector('input[type=password]'),user=()=>document.querySelector('input[name=email]');
check('classic form and events',normal,()=>{let events=0;input().addEventListener('input',()=>events++);return loginForm(origin,secret,{auto:true})===true && user().value==='alice' && input().value===secret.password && events===1;});
check('typed password stays',normal,()=>{input().value='manual';return !loginForm(origin,secret,{auto:true})&&input().value==='manual';});
check('different username stays',normal,()=>{user().value='bob';return !loginForm(origin,secret,{auto:true})&&!input().value;});
check('no repeated fill after clearing',normal,()=>{loginForm(origin,secret,{auto:true});input().value='';return !loginForm(origin,secret,{auto:true})&&!input().value;});
check('different origin rejected',normal,()=>!loginForm('https://foreign.invalid',secret,{auto:true})&&!input().value);
check('cross-origin action rejected',normal.replace('/account','https://foreign.invalid/'),()=>!loginForm(origin,secret,{auto:true})&&!input().value);
check('cross-origin formaction rejected',normal.replace('<button>','<button formaction="https://foreign.invalid/">'),()=>!loginForm(origin,secret,{auto:true}));
check('registration excluded',normal.replace('Sign in','Sign up'),()=>!loginForm(origin,secret,{auto:true}));
check('new password excluded',normal.replace('current-password','new-password'),()=>!loginForm(origin,secret,{auto:true}));
check('multiple passwords excluded',normal.replace('<button>','<input type="password" name="confirm_password"><button>'),()=>!loginForm(origin,secret,{auto:true}));
check('hidden inputs excluded','<div style="opacity:0">'+normal+'</div>',()=>!loginForm(origin,secret,{auto:true}));
check('javascript-only login','<input name="email" type="text"><input type="password" name="pass"><button type="button">Anmelden</button>',()=>{user().value='alice';input().value=secret.password;const b=document.querySelector('button');return loginForm(origin,null,{kind:'click',target:b,submitter:b})?.username==='alice';});
check('unrelated JS button ignored','<input name="email"><input type="password"><button type="button">Help</button>',()=>{input().value='dummy';return !loginForm(origin,null,{kind:'click',target:document.querySelector('button')});});
check('late login fields detected','<div></div>',()=>{if(loginForm(origin,{}, {probe:true}))return false;document.body.insertAdjacentHTML('beforeend',normal);return loginForm(origin,{}, {probe:true})===true;});
check('manual fill can choose a different account',normal,()=>{user().value='bob';return loginForm(origin,secret)===true&&user().value==='alice';});
check('reactive username clears password',normal,()=>{user().addEventListener('input',()=>{input().value='';});return loginForm(origin,secret,{auto:true})===true&&input().value===secret.password;});
check('reactive username remounts password',normal,()=>{const previous=input();user().addEventListener('input',()=>{previous.replaceWith(previous.cloneNode(true));});return loginForm(origin,secret,{auto:true})===true&&input()!==previous&&input().value===secret.password;});
check('form destination changes during username event',normal,()=>{user().addEventListener('input',()=>{user().form.action='https://foreign.invalid/';});return !loginForm(origin,secret,{auto:true})&&!input().value;});
check('deferred password reset and one recovery',normal,()=>{const prepared=loginForm(origin,{username:secret.username,password:''},{auto:true,prepare:true,deferPassword:true});if(prepared!=='username-ready'||input().value)return false;const write={auto:true,passwordPhase:true,deferCommit:true};if(loginForm(origin,secret,write)!=='password-written')return false;input().value='';if(loginForm(origin,secret,{auto:true,verify:true})!=='password-rejected')return false;if(loginForm(origin,secret,{...write,retry:true})!=='password-written')return false;return loginForm(origin,secret,{auto:true,verify:true})===true&&input().value===secret.password;});
check('intervening password survives recovery',normal,()=>{user().value='alice';input().value='typed';return !loginForm(origin,secret,{auto:true,passwordPhase:true,deferCommit:true,retry:true})&&input().value==='typed';});
check('capture label and customer ID', '<form action="/account"><label for="num">Kundennummer</label><input id="num" type="number" value="12345"><input type="password" value="dummy"><button>Weiter</button></form>',()=>captureLogin(origin,{kind:'click',target:document.querySelector('button')})?.username==='12345');
check('capture nested JS login button and readonly username','<section><div><input aria-label="Benutzerkennung" readonly value="alice"></div><div><input type="password" value="dummy"></div><div role="button" aria-label="Anmelden"><span>Go</span></div></section>',()=>captureLogin(origin,{kind:'click',target:document.querySelector('[role=button]')})?.username==='alice');
check('capture does not mix unrelated forms','<form id="other"><input autocomplete="username" value="bob"></form><form id="login"><input name="email" value="alice"><input type="password" value="dummy"><button>Login</button></form>',()=>captureLogin(origin,{kind:'click',target:document.querySelector('button')})?.username==='alice');
check('capture username-only step','<form action="/login"><input autocomplete="username" value="alice"><button>Weiter</button></form>',()=>captureLogin(origin,{kind:'click',target:document.querySelector('button')})?.stage==='username');
check('capture opaque second step requires prior account','<form action="/step"><input type="password" value="dummy"><button>Continue</button></form>',()=>captureLogin(origin,{kind:'click',target:document.querySelector('button')})?.needsUsername===true);
check('capture closed registration and OTP remain excluded','<form><input type="text" value="alice"><input type="password" autocomplete="one-time-code" value="123456"><button>Login</button></form>',()=>!captureLogin(origin,{kind:'click',target:document.querySelector('button')}));
check('capture open shadow login component','<div id="host"></div>',()=>{const root=document.querySelector('#host').attachShadow({mode:'open'});root.innerHTML='<form id="login"><input autocomplete="username" value="alice"><input type="password" value="dummy"><button>Login</button></form>';return captureLogin(origin,{kind:'click',target:root.querySelector('button')})?.username==='alice';});
check('hidden honeypot and labelled customer number','<form action="/login"><label for="u">Kundennummer</label><input id="u" type="number"><input type="password" name="trap" style="display:none"><input name="pass" type="password"><button>Anmelden</button></form>',()=>loginForm(origin,{username:'123456',password:'dummy'},{auto:true})===true&&document.querySelector('#u').value==='123456'&&document.querySelector('[name=pass]').value==='dummy'&&!document.querySelector('[name=trap]').value);
check('readonly account matched','<form action="/login"><input name="email" readonly value="alice"><input name="pass" type="password"><button>Login</button></form>',()=>loginForm(origin,secret,{auto:true})===true&&input().value===secret.password);
check('hidden explicit username mismatch','<form action="/login"><input type="hidden" autocomplete="username" value="bob"><input type="password" autocomplete="current-password"><button>Login</button></form>',()=>!loginForm(origin,secret,{auto:true})&&!input().value);
check('username first stage','<form action="/login"><input autocomplete="username"><button>Weiter</button></form>',()=>loginForm(origin,secret,{auto:true})==='identifier-filled'&&document.querySelector('input').value==='alice');
check('open shadow root fill','<div id="host"></div>',()=>{const root=document.querySelector('#host').attachShadow({mode:'open'});root.innerHTML='<form action="/login"><input autocomplete="username"><input type="password"><button>Login</button></form>';return loginForm(origin,secret,{auto:true})===true&&root.querySelector('input[type=password]').value===secret.password;});
check('multiple account exact prefilled match',normal,()=>{user().value='alice';return loginForm(origin,{}, {accountProbe:true})==='alice'&&loginForm(origin,{username:'bob',password:'dummy'},{auto:true,requireAccount:true})===null&&!input().value;});
check('focus distinguishes separate forms','<form action="/login"><input autocomplete="username"><input type="password"><button>Login</button></form><form action="/login"><input autocomplete="username"><input type="password"><button>Login</button></form>',()=>{const fields=document.querySelectorAll('input[type=password]');fields[1].focus();return loginForm(origin,secret,{auto:true})===true&&!fields[0].value&&fields[1].value===secret.password;});
document.body.textContent=result.join('\n');document.body.dataset.result=result.every(x=>x.startsWith('PASS'))?'PASS':'FAIL';
'''
def main():
    chromium=shutil.which('chromium') or shutil.which('google-chrome')
    if not chromium: raise SystemExit('Chromium not installed')
    helper=subprocess.check_output(['node','-e',"const f=require('./engines/chromium/forms.cjs');process.stdout.write(f.loginForm.toString()+'\\n'+f.captureLogin.toString())"],cwd=ROOT,text=True)
    html=('<!doctype html><html><body><script>'+helper+'\n'+JS+'</script></body></html>').encode()
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(html)
        def log_message(self,*args):pass
    with tempfile.TemporaryDirectory() as td:
        p=pathlib.Path(td);subprocess.run(['openssl','req','-x509','-nodes','-newkey','rsa:2048','-keyout',str(p/'key'),'-out',str(p/'cert'),'-days','1','-subj','/CN=localhost'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(p/'cert',p/'key');server.socket=context.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            cmd=[chromium,'--headless','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server','--disable-background-networking','--no-first-run','--ignore-certificate-errors','--user-data-dir='+str(p/'profile'),'--dump-dom',f'https://127.0.0.1:{server.server_port}/']
            if os.geteuid()==0:cmd.insert(1,'--no-sandbox') # root-only local fixture, never the product
            res=subprocess.run(cmd,capture_output=True,text=True,timeout=20,check=True)
            print(res.stdout);assert 'data-result="PASS"' in res.stdout, res.stdout
        finally:server.shutdown();server.server_close()
if __name__=='__main__':main()
