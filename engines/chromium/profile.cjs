'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID, scrypt, createCipheriv, createDecipheriv } = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');

const derive = promisify(scrypt);
const format = Buffer.from('Privacy Browser · profile 1', 'utf8');
const limit = 12 * 1024 * 1024;
const fresh = () => ({ bookmarks: [], logins: [], history: [], saveHistory: false });
const bookmarkId = () => randomUUID();
function checkPhrase(phrase, creating) {
  if (typeof phrase !== 'string' || !phrase.length || phrase.length > 1024 ||
      (creating && [...phrase].length < 12)) throw Error('phrase');
}
function seal(data, key, salt) {
  const bytes = Buffer.from(JSON.stringify(data));
  try {
    if (bytes.length > limit) throw Error('full');
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.concat([format, salt]));
    const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  } finally { bytes.fill(0); }
}
function open(data, key, salt) {
  const blob = Buffer.from(data);
  if (blob.length < 29 || blob.length > limit + 28) throw Error('profile');
  const cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0,12));
  cipher.setAAD(Buffer.concat([format, salt]));
  cipher.setAuthTag(blob.subarray(12,28));
  const first = cipher.update(blob.subarray(28));
  try {
    const last = cipher.final();
    const plain = Buffer.concat([first, last]); last.fill(0);
    try { return JSON.parse(plain.toString('utf8')); } finally { plain.fill(0); }
  } finally { first.fill(0); }
}
class Profile {
  constructor(directory) {
    this.directory = directory;
    this.file = path.join(directory, 'profile.sqlite');
    this.key = null;
    this.db = null;
  }
  exists() { return fs.existsSync(this.file); }
  get unlocked() { return this.key !== null; }
  lock() {
    this.key?.fill(0); this.key = null;
    this.db?.close(); this.db = null;
  }
  async access(phrase, create) {
    checkPhrase(phrase, create);
    if (this.unlocked || this.exists() === create) throw Error('profile');
    let salt, db, key, temp;
    try {
      if (create) {
        fs.mkdirSync(this.directory, { mode: 0o700, recursive: true });
        temp = path.join(this.directory, '.create-' + randomUUID());
        fs.closeSync(fs.openSync(temp, 'wx', 0o600));
        salt = randomBytes(16);
      } else {
        if (!fs.lstatSync(this.file).isFile()) throw Error('profile');
        db = new DatabaseSync(this.file);
        const row = db.prepare('SELECT salt FROM profile WHERE id=1').get();
        if (!row || row.salt.length !== 16) throw Error('profile');
        salt = Buffer.from(row.salt);
      }
      key = await derive(phrase, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 192*1024*1024 });
      if (create) {
        db = new DatabaseSync(temp);
        db.exec('PRAGMA synchronous=FULL; CREATE TABLE profile(id INTEGER PRIMARY KEY CHECK(id=1),salt BLOB NOT NULL,data BLOB NOT NULL)');
        db.prepare('INSERT INTO profile VALUES(1,?,?)').run(salt, seal(fresh(), key, salt));
        db.close(); db = null;
        fs.linkSync(temp, this.file);
        db = new DatabaseSync(this.file);
      }
      db.exec('PRAGMA busy_timeout=3500; PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL');
      open(db.prepare('SELECT data FROM profile WHERE id=1').get().data, key, salt);
      this.db = db; this.key = key; this.salt = salt; db = null; key = null;
    } finally {
      key?.fill(0); db?.close();
      if (temp) fs.rmSync(temp,{force:true});
    }
  }
  forgetWebsiteSessions() {
    if (!this.exists()) return;
    // A locked profile cannot be decrypted; remember an explicit discard request
    // until the next successful unlock. The marker contains no browsing data.
    const marker=path.join(this.directory,'discard-website-sessions');
    try { fs.closeSync(fs.openSync(marker,'wx',0o600)); } catch(e) { if(e.code!=='EEXIST') throw e; }
    if (this.unlocked) this.applyWebsiteSessionDiscard();
  }
  applyWebsiteSessionDiscard() {
    const marker=path.join(this.directory,'discard-website-sessions');
    if (!fs.existsSync(marker)) return;
    this.change(d=>{delete d.websiteSessions;});
    fs.rmSync(marker,{force:true});
  }
  read() {
    if (!this.unlocked) throw Error('locked');
    return open(this.db.prepare('SELECT data FROM profile WHERE id=1').get().data, this.key, this.salt);
  }
  change(fn) {
    if (!this.unlocked) throw Error('locked');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const data = this.read(), value = fn(data);
      this.db.prepare('UPDATE profile SET data=? WHERE id=1').run(seal(data, this.key, this.salt));
      this.db.exec('COMMIT'); return value;
    } catch (err) { this.db.exec('ROLLBACK'); throw err; }
  }
}
function addVisit(rows, visit) {
  const head = rows[0];
  if (head?.url === visit.url) { Object.assign(head, visit, {id:head.id}); return; }
  rows.unshift({...visit}); if (rows.length > 1500) rows.length = 1500;
}
function saveLogin(data, origin, username, password) {
  if (new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin ||
      typeof username !== 'string' || username.length > 512 || typeof password !== 'string' ||
      !password.length || password.length > 4096) throw Error('login');
  const existing = data.logins.find(x=>x.origin === origin && x.username === username);
  if (existing) { existing.password = password; return; }
  if (data.logins.length >= 1500) throw Error('full');
  data.logins.unshift({id:bookmarkId(),origin,username,password});
}
module.exports = {Profile, addVisit, saveLogin, bookmarkId};
