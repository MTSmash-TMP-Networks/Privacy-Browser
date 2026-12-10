'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const http=require('node:http');
const {networkInterfaces}=require('node:os');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const {writeFileSync}=require('node:fs');
const {openIndex}=require('./local-index.cjs');
const {CSP:ARCHIVE_CSP}=require('./offline-policy.cjs');
const index=openIndex(workerData.directory);
let server=null,share='',sockets=new Set(),requests=0,windowStart=Date.now(),activeArchives=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function equal(a,b){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function response(res,status,body,type='text/html; charset=utf-8'){
  res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'});
  res.end(body);
}
function acceptsGzip(header){
  let gzip=null,wildcard=null;
  for(const entry of String(header||'').toLowerCase().split(',')){
    const [encoding,...params]=entry.trim().split(';');
    if(encoding.trim()!=='gzip'&&encoding.trim()!=='*')continue;
    const q=params.find(p=>/^\s*q\s*=/.test(p));
    const weight=q===undefined?1:Number(q.split('=')[1]);
    const allowed=Number.isFinite(weight)&&weight>0&&weight<=1;
    if(encoding.trim()==='gzip')gzip=allowed;else wildcard=allowed;
  }
  return gzip??wildcard??false;
}
function serveArchive(req,res,token){
  // Bound memory use for simultaneous full-size HTML responses. Never read a
  // private archive by page ID or use the local archive export action here.
  if(activeArchives>=2)return response(res,429,'Archive busy','text/plain; charset=utf-8');
  const compressed=acceptsGzip(req.headers['accept-encoding']);
  const html=index.sharedArchive(token,compressed);
  if(html===null)return response(res,404,'Not found','text/plain; charset=utf-8');
  activeArchives++;
  let released=false;
  const release=()=>{if(!released){released=true;activeArchives--;}};
  res.once('finish',release);res.once('close',release);
  res.setTimeout(30000,()=>res.destroy());
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':ARCHIVE_CSP,
    'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'X-Robots-Tag':'noindex, nofollow, noarchive','X-Frame-Options':'DENY','X-DNS-Prefetch-Control':'off',
    'Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin',
    'Vary':'Accept-Encoding','Content-Length':html.length,...(compressed?{'Content-Encoding':'gzip'}:{})});
  res.end(html);
}
function interfaces(){
  const allowed=new Set(['127.0.0.1']);
  for(const rows of Object.values(networkInterfaces()))for(const row of rows||[]){
    if(row.family==='IPv4'&&!row.internal&&/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(row.address))allowed.add(row.address);
  }
  return [...allowed];
}
function address(){return server?.listening?'http://'+server.address().address+':'+server.address().port+'/'+share+'/':'';}
function page(q,results){
  const base='/'+share+'/';
  const next=results.hasNext?'<a href="'+base+'?q='+encodeURIComponent(q)+'&amp;page='+(results.page+1)+'">Next / Weiter</a>':'';
  const prev=results.page>1?'<a href="'+base+'?q='+encodeURIComponent(q)+'&amp;page='+(results.page-1)+'">Previous / Zurück</a>':'';
  return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TMP Networks Search</title><style>:root{color-scheme:light dark;font:16px/1.5 system-ui;color:#14263a;background:#f3f7fc}body{margin:0}header{background:#101c2b;color:white;padding:22px max(20px,calc((100vw - 900px)/2));font-weight:750}main{max-width:900px;margin:32px auto;padding:0 18px}form{display:flex;gap:8px}input{flex:1;min-width:0}input,button{font:inherit;padding:12px;border:1px solid #b9cce0;border-radius:8px}button{background:#0870a6;color:#fff}a.offline{display:inline-block;padding:8px 12px;border:1px solid #0870a6;border-radius:7px;text-decoration:none;font-weight:650}article{padding:18px;margin:12px 0;border:1px solid #b9cce0;border-radius:12px;background:white;overflow-wrap:anywhere}a{color:#0870a6}small{display:block;color:#52677f}nav{display:flex;gap:20px}@media(prefers-color-scheme:dark){:root{color:#f1f5fc;background:#0b111c}article{background:#151f2e;border-color:#354961}a{color:#43b7eb}small{color:#b1bfd2}}</style></head><body><header>TMP Networks · Search</header><main><h1>Freigegebene Suche / Shared search</h1><form action="'+base+'" method="get"><input name="q" maxlength="512" value="'+esc(q)+'" aria-label="Search"><button>Search / Suchen</button></form><p>Only explicitly published entries / Nur ausdrücklich freigegebene Einträge</p>'+results.rows.map(r=>'<article><a rel="noopener noreferrer" href="'+esc(r.url)+'">'+esc(r.title)+'</a><small>'+esc(r.url)+'</small><p>'+esc(r.summary)+'</p>'+(r.offline?'<a class="offline" href="'+base+'offline/'+esc(r.offline)+'" target="_blank" rel="noopener noreferrer">Offline-Webseite öffnen / Open offline page</a>':'')+'</article>').join('')+(results.rows.length?'':'<p>Keine Treffer / No results</p>')+'<nav>'+prev+next+'</nav></main></body></html>';
}
function start({port=8766,host='127.0.0.1'}={}){
  if(server?.listening)return Promise.resolve(address());
  if(server)throw Error('starting');
  if(!Number.isInteger(port)||port<0||port>65535||port!==0&&port<1024||!interfaces().includes(host))throw Error('port');
  share=randomBytes(24).toString('hex');
  const current=http.createServer({maxHeaderSize:8192,requestTimeout:5000,headersTimeout:5000},(req,res)=>{
    try{
      if(req.method!=='GET'||req.headers.host!==host+':'+current.address().port||req.url.length>4096)return response(res,403,'Forbidden','text/plain; charset=utf-8');
      if(Date.now()-windowStart>=10000){requests=0;windowStart=Date.now();}
      if(++requests>100)return response(res,429,'Rate limit','text/plain; charset=utf-8');
      const u=new URL(req.url,'http://127.0.0.1');
      const offline=u.pathname.match(/^\/([a-f0-9]{48})\/offline\/([a-f0-9]{48})$/);
      if(offline&&equal(offline[1],share)&&!u.search)return serveArchive(req,res,offline[2]);
      if(!equal(u.pathname,'/'+share+'/')&&!equal(u.pathname,'/'+share+'/api/search'))return response(res,404,'Not found','text/plain; charset=utf-8');
      const q=(u.searchParams.get('q')||'').slice(0,512),p=Number(u.searchParams.get('page')||1);
      const results=index.search({query:q,page:p},true);
      if(u.pathname.endsWith('/api/search'))return response(res,200,JSON.stringify(results),'application/json; charset=utf-8');
      return response(res,200,page(q,results));
    }catch{return response(res,500,'Search unavailable','text/plain; charset=utf-8');}
  });
  current.maxConnections=16;current.keepAliveTimeout=2000;
  current.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));});
  server=current;
  return new Promise((resolve,reject)=>{
    current.once('error',e=>{if(server===current){server=null;share='';}reject(e);});
    current.listen(port,host,()=>resolve(address()));
  });
}
function stop(){const old=server;server=null;share='';for(const s of sockets)s.destroy();sockets.clear();if(old)old.close();return true;}
const actions={
  ingest:a=>index.ingest(a.payload,a.title),
  search:a=>index.search(a),
  detail:a=>index.detail(a),
  stats:()=>({...index.stats(),share:address(),interfaces:interfaces()}),
  publish:a=>index.publish(a.id,a.updated),
  publishArchive:a=>index.publishArchive(a.id,a.updated),
  unpublishArchive:a=>index.unpublishArchive(a),
  unpublish:a=>index.unpublish(a),
  remove:a=>index.remove(a),
  archiveHTML:id=>{if(!Number.isSafeInteger(id)||id<1)throw Error('invalid');const html=index.archive(id);if(html===null)throw Error('missing');return html;},
  archive:a=>{
    let html=index.archive(a.id);if(html===null)throw Error('missing');
    // Compact captures may contain original image URLs. Enforce an offline
    // policy even in a file opened in another browser, not just visual copies.
    const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:; object-src \'none\'; base-uri \'none\'; form-action \'none\'">';
    if(/<head(?:\s[^>]*)?>/i.test(html))html=html.replace(/<head(?:\s[^>]*)?>/i,m=>m+csp);
    else html='<!doctype html><head>'+csp+'</head>'+html;
    writeFileSync(a.file,html,{encoding:'utf8',mode:0o600});return true;
  },
  start:a=>start(a),
  stop,
};
let queue=Promise.resolve();
parentPort.on('message',m=>{queue=queue.then(async()=>{
  try{if(!Object.hasOwn(actions,m.action))throw Error('invalid');const value=await actions[m.action](m.arg);parentPort.postMessage({id:m.id,ok:true,value});}
  catch(e){parentPort.postMessage({id:m.id,ok:false,error:['archive-quota','capture','publication','missing','port','invalid'].includes(e.message)?e.message:'storage'});}
});});
