'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const meta=require('../engines/chromium/meta-media.cjs');
const ig='https://www.instagram.com/reel/B_/',fb='https://www.facebook.com/watch/?v=11223344';
const cdn='https://scontent.cdninstagram.com/v/t50/movie.mp4',fcdn='https://video.xx.fbcdn.net/v/t42/';
const manifest='<MPD><Period/></MPD>';
test('Instagram JSON, numeric media ID, quality, carousel and feed boundaries',()=>{
  const data={items:[{pk:'127',shortcode:'B_',has_audio:true,video_versions:[{url:cdn+'?q=1',height:240},{url:cdn+'?q=2',height:1080}]},{pk:'999',code:'Foreign',video_url:cdn+'?x'}]};
  const rows=meta.extract(meta.jsonRoots('for (;;);'+JSON.stringify(data)),ig);
  assert.deepEqual(meta.select(rows,ig).map(v=>v.key),['127']);
  assert.equal(meta.select(rows,ig)[0].sources[0].rank,1080);
  assert.equal(meta.select(meta.extract([{pk:'127',video_url:cdn}],ig),ig).length,1);
  assert.equal(meta.select(meta.extract([{code:'B_',carousel_media:[{pk:'1',video_url:cdn+'?1'},{pk:'2',video_url:cdn+'?2'}]}],ig),ig).length,2);
  assert.equal(meta.select(rows,'https://www.instagram.com/').length,2);
});
test('Facebook delivery response ties DASH and progressive alternatives to one video',()=>{
  const video={id:'11223344',videoDeliveryResponseFragment:{videoDeliveryResponseResult:{dash_manifests:[{manifest_xml:manifest}],progressive_urls:[{progressive_url:fcdn+'p.mp4',metadata:{quality:'HD'}}]}}};
  const row=meta.select(meta.extract([video],fb),fb)[0];
  assert.deepEqual(row.sources.map(s=>s.kind),['dash','file']);
  assert.equal(meta.permalink('https://m.facebook.com/public/videos/some-title/11223344/'),'11223344');
  assert.equal(meta.select(meta.extract([video],fb),'https://www.facebook.com/reel/77/').length,0);
});
test('DRM remains attached to a video across representations; URL and parser limits',()=>{
  const mpd='<MPD><ContentProtection/></MPD>';
  const r=meta.select(meta.extract([{id:'11223344',dash_manifest:mpd,browser_native_hd_url:fcdn+'p.mp4'}],fb),fb);
  assert.equal(r[0].protected,true);
  assert.equal(meta.allowed('https://fbcdn.net.evil.test/v.mp4','Facebook'),false);
  assert.equal(meta.allowed('https://u:p@video.xx.fbcdn.net/v.mp4','Facebook'),false);
  assert.equal(meta.service('https://instagram.com.attacker.test'), '');
  assert.equal(meta.metadataURL('https://graph.facebook.com/api/graphql/', 'Instagram','application/json'),false);
  assert.equal(meta.metadataURL('https://www.facebook.com/settings/?v=1','Facebook','application/json'),false);
  assert.deepEqual(meta.jsonRoots('x'.repeat(meta.MAX_JSON+1)),[]);
  assert.equal(meta.completeURL(fcdn+'a.mp4?x=A%2fb+q&bytestart=1&k=%2B&byteend=2'),fcdn+'a.mp4?x=A%2fb+q&k=%2B');
  assert.equal(meta.completeURL(fcdn+'a.mp4?byterange=0-1'),fcdn+'a.mp4?byterange=0-1');
});
test('oversized numeric PK, guarded multiline GraphQL, percent-encoded XML and identity boundaries',()=>{
  const raw='{"pk":6555555555555555123,"video_versions":[{"url":"'+cdn+'"}]}';
  const source=meta.extract(meta.jsonRoots(raw),ig)[0];
  assert.equal(source.key,'6555555555555555123');
  const boundary='--fixture\r\nContent-Type: application/json\r\n\r\n'+raw+'\r\n--fixture--';
  assert.equal(meta.extract(meta.jsonRoots(boundary),ig)[0].key,source.key);
  assert.equal(meta.metadataURL('https://www.facebook.com/api/graphql/','Facebook','multipart/mixed'),true);
  const xml='<MPD xmlns="urn:mpeg:dash:schema:mpd:2011"><Period/></MPD>';
  const data={id:'11223344',video_dash_manifest:encodeURIComponent(xml).replace(/%20/g,'+')};
  assert.equal(meta.extract([data],fb)[0].sources[0].manifest,xml);
});

test('Facebook Reel associates nested delivery payload with enclosing video, not wrapper ID',()=>{
  const reel='https://www.facebook.com/reel/2454558938681514';
  const payload={data:{video:{__typename:'Video',id:'2454558938681514',title:{text:'Reel fixture'},has_audio:true,playable_duration_in_ms:3200,
    videoDeliveryResponseFragment:{videoDeliveryResponseResult:{id:'opaque-delivery',videoDeliveryLegacyFields:{browser_native_hd_url:fcdn+'movie.mp4'},dash_manifests:[{manifest_xml:manifest}]}},
    recommended_videos:[{id:'987',browser_native_hd_url:fcdn+'other.mp4'},{video_url:fcdn+'unknown.mp4'}]}}};
  const [row,...rest]=meta.select(meta.extract(meta.jsonRoots(JSON.stringify(payload)),reel),reel);
  assert.equal(rest.length,0);assert.equal(row.key,'2454558938681514');assert.equal(row.title,'Reel fixture');
  assert.equal(row.duration,3.2);assert.equal(row.hasAudio,true);
  assert.deepEqual(row.sources.map(s=>s.kind),['dash','file']);assert.equal(row.sources[1].url,fcdn+'movie.mp4');
});
test('Facebook multipart JSON, nested encoded Relay payload and DRM scope',()=>{
  const row={id:'11223344',__typename:'Video',videoDeliveryResponseFragment:{videoDeliveryResponseResult:{progressive_urls:[{url:fcdn+'ok.mp4',quality:'HD'}],is_drm_protected:true}}};
  const body='--relay\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify({payload:JSON.stringify(row)},null,2)+'\r\n--relay--\r\n';
  const result=meta.select(meta.extract(meta.jsonRoots(body),fb),fb);
  assert.equal(result.length,1);assert.equal(result[0].protected,true);assert.equal(result[0].sources[0].url,fcdn+'ok.mp4');
  assert.equal(meta.metadataURL('https://www.facebook.com/ajax/relay/stream','Facebook','multipart/mixed'),true);
  assert.equal(meta.metadataURL('https://evil.test/ajax/relay/stream','Facebook','application/json'),false);
});
