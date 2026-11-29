'use strict';
const path = require('node:path'), fs = require('node:fs');
const target = path.resolve(__dirname,'../../engines/chromium/vendor');
fs.mkdirSync(target,{recursive:true});
const {buildSync} = require('esbuild');
buildSync({stdin:{contents:"exports.hls=require('m3u8-parser').Parser;exports.dash=require('mpd-parser').parse;",resolveDir:__dirname},outfile:path.join(target,'playlists.cjs'),platform:'node',target:'node24',bundle:true,minify:true,legalComments:'inline'});
const mb=path.join(__dirname,'node_modules/mediabunny');
fs.copyFileSync(path.join(mb,'dist/bundles/mediabunny.node.cjs'),path.join(target,'mediabunny.cjs'));
let licenses = '';
for (const name of ['mediabunny','mpd-parser','m3u8-parser','@xmldom/xmldom','@videojs/vhs-utils','global','min-document','dom-walk','process','@babel/runtime']) {
  const base=path.join(__dirname,'node_modules',name);
  if (!fs.existsSync(base)) continue;
  const files=fs.readdirSync(base).filter(n=>/^(license|licence|copying|notice)([.-]|$)/i.test(n));
  if (!files.length) throw Error('License missing: '+name);
  for(const f of files) licenses += name+' · '+f+'\n'+fs.readFileSync(path.join(base,f),'utf8')+'\n\n';
}
fs.writeFileSync(path.join(target,'LICENSES.txt'),licenses);
