'use strict';
const {DatabaseSync}=require('node:sqlite');
const {createHash,randomBytes}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {mkdirSync,chmodSync}=require('node:fs');
const path=require('node:path');
const MAX_TEXT=2*1024*1024,MAX_HTML=128*1024*1024,MAX_ARCHIVE=2*1024*1024*1024,MAX_PAGES=100000;
function text(v,n){return typeof v==='string'?v.replace(/\u0000/g,'').slice(0,n):'';}
function url(v){
  if(typeof v!=='string'||v.length>8192||/[\x00-\x20\\]/.test(v))return '';
  try{const u=new URL(v);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';
    if([...u.searchParams.keys()].some(k=>/passw|token|secret|session|signature|authorization|^code$|^state$|^key$|api.?key|^sig$|^auth$|^jwt$|^credential|^policy$|^x-amz-|^x-goog-/i.test(k)))return '';
    u.hash='';return u.href;
  }catch{return '';}
}
function tokens(q){return [...new Set(text(q,512).normalize('NFKC').match(/[\p{L}\p{N}]+/gu)||[])].slice(0,16).map(t=>'"'+t+'"'+(t.length>=3?'*':'')).join(' AND ');}
function publishURL(raw){
  const v=url(raw);if(!v)return '';
  const u=new URL(v);
  // Do not publish internal names, literal addresses or signed/query links.
  if(u.protocol!=='https:'||u.port||u.search||!u.hostname.includes('.')||/^[\d.]+$|:|(?:^|\.)(?:localhost|local|lan|internal|home|test|invalid|onion|example)$/i.test(u.hostname))return '';
  return v;
}
function openIndex(directory){
  mkdirSync(directory,{recursive:true,mode:0o700});
  const file=path.join(directory,'search.sqlite');
  const db=new DatabaseSync(file);
  if(process.platform!=='win32')chmodSync(file,0o600);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA cache_size=-16384; PRAGMA temp_store=MEMORY;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS pages(id INTEGER PRIMARY KEY,url TEXT NOT NULL UNIQUE,title TEXT NOT NULL,body TEXT NOT NULL,summary TEXT NOT NULL,updated INTEGER NOT NULL,archive TEXT);
    CREATE INDEX IF NOT EXISTS pages_updated ON pages(updated DESC,id DESC);
    CREATE INDEX IF NOT EXISTS pages_archive ON pages(archive);
    CREATE TABLE IF NOT EXISTS archives(hash TEXT PRIMARY KEY,bytes INTEGER NOT NULL,data BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS refs(id INTEGER PRIMARY KEY,page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,kind TEXT NOT NULL,url TEXT NOT NULL,label TEXT NOT NULL,UNIQUE(page_id,kind,url));
    CREATE INDEX IF NOT EXISTS refs_kind ON refs(kind,page_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(title,url,body,content='pages',content_rowid='id',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS pages_ai AFTER INSERT ON pages BEGIN INSERT INTO pages_fts(rowid,title,url,body) VALUES(new.id,new.title,new.url,new.body); END;
    CREATE TRIGGER IF NOT EXISTS pages_ad AFTER DELETE ON pages BEGIN INSERT INTO pages_fts(pages_fts,rowid,title,url,body) VALUES('delete',old.id,old.title,old.url,old.body); END;
    CREATE TRIGGER IF NOT EXISTS pages_au AFTER UPDATE OF title,url,body ON pages BEGIN INSERT INTO pages_fts(pages_fts,rowid,title,url,body) VALUES('delete',old.id,old.title,old.url,old.body); INSERT INTO pages_fts(rowid,title,url,body) VALUES(new.id,new.title,new.url,new.body); END;
    CREATE VIRTUAL TABLE IF NOT EXISTS refs_fts USING fts5(url,label,content='refs',content_rowid='id',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS refs_ai AFTER INSERT ON refs BEGIN INSERT INTO refs_fts(rowid,url,label) VALUES(new.id,new.url,new.label); END;
    CREATE TRIGGER IF NOT EXISTS refs_ad AFTER DELETE ON refs BEGIN INSERT INTO refs_fts(refs_fts,rowid,url,label) VALUES('delete',old.id,old.url,old.label); END;
    CREATE TABLE IF NOT EXISTS published(id INTEGER PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,url TEXT NOT NULL,title TEXT NOT NULL,summary TEXT NOT NULL,updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS published_archives(id INTEGER PRIMARY KEY REFERENCES published(id) ON DELETE CASCADE,hash TEXT NOT NULL,token TEXT NOT NULL UNIQUE);
    CREATE VIRTUAL TABLE IF NOT EXISTS published_fts USING fts5(title,url,summary,content='published',content_rowid='id',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS pub_ai AFTER INSERT ON published BEGIN INSERT INTO published_fts(rowid,title,url,summary) VALUES(new.id,new.title,new.url,new.summary); END;
    CREATE TRIGGER IF NOT EXISTS pub_ad AFTER DELETE ON published BEGIN INSERT INTO published_fts(published_fts,rowid,title,url,summary) VALUES('delete',old.id,old.title,old.url,old.summary); END;
  `);
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  function gc(hash){if(hash)db.prepare('DELETE FROM archives WHERE hash=? AND NOT EXISTS(SELECT 1 FROM pages WHERE archive=?)').run(hash,hash);}
  function ingest(p,title){
    const u=url(p?.url),body=text(p?.text_content,MAX_TEXT),html=p?.html_content;
    if(!u||typeof html!=='string'||Buffer.byteLength(html)>MAX_HTML||!body&&!html)throw Error('capture');
    title=text(title,512).trim()||u;
    const hash=html?createHash('sha256').update(html).digest('hex'):null;
    return tx(()=>{
      const old=db.prepare('SELECT id,archive,updated FROM pages WHERE url=?').get(u);
      if(!old&&db.prepare('SELECT COUNT(*) AS n FROM pages').get().n>=MAX_PAGES)throw Error('archive-quota');
      const exists=hash&&db.prepare('SELECT 1 AS yes FROM archives WHERE hash=?').get(hash);
      const compressed=hash&&!exists?gzipSync(html,{level:3}):null;
      if(compressed){
        const used=db.prepare('SELECT COALESCE(SUM(bytes),0) AS n FROM archives').get().n;
        if(used+compressed.length>MAX_ARCHIVE)throw Error('archive-quota');
        db.prepare('INSERT OR IGNORE INTO archives(hash,bytes,data) VALUES(?,?,?)').run(hash,compressed.length,compressed);
      }
      const result=db.prepare('INSERT INTO pages(url,title,body,summary,updated,archive) VALUES(?,?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET title=excluded.title,body=excluded.body,summary=excluded.summary,updated=excluded.updated,archive=excluded.archive RETURNING id').get(u,title,body,body.slice(0,420),Math.max(Date.now(),(old?.updated||0)+1),hash);
      // A recapture must never silently change the published snapshot.
      db.prepare('DELETE FROM published WHERE id=?').run(result.id);
      db.prepare('DELETE FROM refs WHERE page_id=?').run(result.id);
      const imageLabels=new Map((Array.isArray(p.image_labels)?p.image_labels.slice(0,4096):[]).filter(x=>x&&typeof x.url==='string').map(x=>[x.url,text(x.text,512)]));
      for(const [kind,values] of [['image',p.image_urls],['video',p.video_urls],['link',p.page_links]]){
        if(!Array.isArray(values))continue;
        const add=db.prepare('INSERT OR IGNORE INTO refs(page_id,kind,url,label) VALUES(?,?,?,?)');
        for(const x of values.slice(0,4096)){
          const ref=url(typeof x==='string'?x:x?.url);
          if(ref)add.run(result.id,kind,ref,text(typeof x==='object'?x?.text:kind==='image'?imageLabels.get(ref):'',512)||title);
        }
      }
      gc(old?.archive);return {id:result.id};
    });
  }
  function search({query='',kind='web',page=1,sort='relevance'}={},published=false){
    const q=tokens(query),limit=25;
    page=Number.isSafeInteger(page)?Math.max(1,Math.min(400,page)):1;
    if(typeof query==='string'&&query.trim()&&!q)return {rows:[],hasNext:false,page};
    const offset=(page-1)*limit;
    const order=sort==='newest'?'updated DESC,id DESC':q?'rank ASC,id DESC':'updated DESC,id DESC';
    let rows;
    if(published){
      const cols='p.id,p.url,p.title,p.summary,p.updated,(SELECT a.token FROM published_archives a JOIN pages x ON x.id=a.id WHERE a.id=p.id AND a.hash=x.archive AND x.updated=p.updated) AS offline';
      rows=q?db.prepare('SELECT '+cols+',bm25(published_fts,5,3,1) AS rank FROM published_fts JOIN published p ON p.id=published_fts.rowid WHERE published_fts MATCH ? ORDER BY '+order+' LIMIT ? OFFSET ?').all(q,limit+1,offset):db.prepare('SELECT '+cols+' FROM published p ORDER BY updated DESC,id DESC LIMIT ? OFFSET ?').all(limit+1,offset);
    }else if(['image','video','link'].includes(kind)){
      const cols='r.id,r.page_id,p.url AS source,r.url,r.label AS title,p.updated';
      const ord=sort==='newest'||!q?'p.updated DESC,r.id DESC':'rank ASC,r.id DESC';
      rows=q?db.prepare('SELECT '+cols+',bm25(refs_fts,2,4) AS rank FROM refs_fts JOIN refs r ON r.id=refs_fts.rowid JOIN pages p ON p.id=r.page_id WHERE refs_fts MATCH ? AND r.kind=? ORDER BY '+ord+' LIMIT ? OFFSET ?').all(q,kind,limit+1,offset):db.prepare('SELECT '+cols+' FROM refs r JOIN pages p ON p.id=r.page_id WHERE r.kind=? ORDER BY '+ord+' LIMIT ? OFFSET ?').all(kind,limit+1,offset);
    }else{
      const cols='p.id,p.url,p.title,p.summary,p.updated,p.archive IS NOT NULL AS archived,EXISTS(SELECT 1 FROM published s WHERE s.id=p.id) AS published,EXISTS(SELECT 1 FROM published_archives a JOIN published s ON s.id=a.id WHERE a.id=p.id AND a.hash=p.archive AND s.updated=p.updated) AS archivePublished';
      const ord=sort==='newest'||!q?'p.updated DESC,p.id DESC':'rank ASC,p.id DESC';
      rows=q?db.prepare('SELECT '+cols+',bm25(pages_fts,5,3,1) AS rank FROM pages_fts JOIN pages p ON p.id=pages_fts.rowid WHERE pages_fts MATCH ? ORDER BY '+ord+' LIMIT ? OFFSET ?').all(q,limit+1,offset):db.prepare('SELECT '+cols+' FROM pages p ORDER BY '+ord+' LIMIT ? OFFSET ?').all(limit+1,offset);
    }
    return {rows:rows.slice(0,limit),hasNext:rows.length>limit,page};
  }
  function detail(id){if(!Number.isSafeInteger(id)||id<1)throw Error('invalid');return db.prepare('SELECT id,url,title,body,summary,updated,archive IS NOT NULL AS archived FROM pages WHERE id=?').get(id)||null;}
  function archive(id){const r=db.prepare('SELECT a.data FROM pages p JOIN archives a ON a.hash=p.archive WHERE p.id=?').get(id);return r?gunzipSync(r.data,{maxOutputLength:MAX_HTML}).toString('utf8'):null;}
  function publish(id,expected){
    return tx(()=>{const row=detail(id);if(!row||row.updated!==expected||!publishURL(row.url))throw Error('publication');
      db.prepare('DELETE FROM published WHERE id=?').run(id);
      db.prepare('INSERT INTO published(id,url,title,summary,updated) VALUES(?,?,?,?,?)').run(id,row.url,row.title,row.summary,row.updated);
      return true;
    });
  }
  // A separate grant pins the exact reviewed revision and archive hash.
  // Existing published metadata never grants access to the full snapshot.
  function publishArchive(id,expected){
    return tx(()=>{
      const row=db.prepare('SELECT p.id,p.url,p.updated,p.archive FROM pages p JOIN published s ON s.id=p.id AND s.updated=p.updated JOIN archives a ON a.hash=p.archive WHERE p.id=?').get(id);
      if(!row||row.updated!==expected||!publishURL(row.url))throw Error('publication');
      db.prepare('DELETE FROM published_archives WHERE id=?').run(id);
      db.prepare('INSERT INTO published_archives(id,hash,token) VALUES(?,?,?)').run(id,row.archive,randomBytes(24).toString('hex'));
      return true;
    });
  }
  function sharedArchive(token,compressed=false){
    if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return null;
    const r=db.prepare('SELECT a.data FROM published_archives g JOIN published s ON s.id=g.id JOIN pages p ON p.id=s.id AND p.updated=s.updated AND p.archive=g.hash JOIN archives a ON a.hash=g.hash WHERE g.token=?').get(token);
    return r?(compressed===true?Buffer.from(r.data):gunzipSync(r.data,{maxOutputLength:MAX_HTML})):null;
  }
  function remove(id){return tx(()=>{const r=db.prepare('SELECT archive FROM pages WHERE id=?').get(id);db.prepare('DELETE FROM pages WHERE id=?').run(id);gc(r?.archive);return true;});}
  function stats(){return {pages:db.prepare('SELECT COUNT(*) AS n FROM pages').get().n,images:db.prepare("SELECT COUNT(*) AS n FROM refs WHERE kind='image'").get().n,videos:db.prepare("SELECT COUNT(*) AS n FROM refs WHERE kind='video'").get().n,published:db.prepare('SELECT COUNT(*) AS n FROM published').get().n,publishedArchives:db.prepare('SELECT COUNT(*) AS n FROM published_archives').get().n,archiveBytes:db.prepare('SELECT COALESCE(SUM(bytes),0) AS n FROM archives').get().n};}
  return {ingest,search,detail,archive,publish,publishArchive,sharedArchive,unpublishArchive:id=>db.prepare('DELETE FROM published_archives WHERE id=?').run(id).changes>0,remove,stats,unpublish:id=>db.prepare('DELETE FROM published WHERE id=?').run(id).changes>0,close:()=>db.close()};
}
module.exports={openIndex,tokens,publishURL};
