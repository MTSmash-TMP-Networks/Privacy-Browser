'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {localAddress,macLocalNetworkHint}=require('../engines/chromium/local-network.cjs');
test('recognize private and link-local IP addresses without classifying public hosts or loopback',()=>{
  for(const host of ['192.168.1.1','10.0.0.1','172.16.0.1','172.31.255.1','169.254.1.1','[fd12::1]','[fc12::1]','[fe80::1]','[febf::1]'])assert.equal(localAddress('https://'+host+':8443/'),true,host);
  for(const host of ['172.15.1.1','172.32.0.1','8.8.8.8','127.0.0.1','localhost','[::1]','[2001:4860::1]','192.168.1.1.example.test'])assert.equal(localAddress('https://'+host+'/'),false,host);
});
test('macOS diagnostic never claims a TLS error or changes another platform',()=>{
  for(const code of [-7,-10,-101,-102,-106,-109,-118,-138])assert.equal(macLocalNetworkHint('darwin','https://192.168.1.1/',code),true);
  for(const code of [-3,-200,-201,-202,-206])assert.equal(macLocalNetworkHint('darwin','https://192.168.1.1/',code),false);
  for(const platform of ['win32','linux'])assert.equal(macLocalNetworkHint(platform,'https://192.168.1.1/',-109),false);
  assert.equal(macLocalNetworkHint('darwin','https://example.test/',-109),false);
});
