'use strict';
const {isIP}=require('node:net');
const {webURL}=require('./network.cjs');
function localAddress(raw){
  const u=webURL(raw);
  if(!u)return false;
  const host=u.hostname.replace(/^\[|\]$/g,'').toLowerCase();
  if(isIP(host)===4){
    const [a,b]=host.split('.').map(Number);
    return a===10||a===172&&b>=16&&b<=31||a===192&&b===168||a===169&&b===254;
  }
  if(isIP(host)===6)return /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host);
  return false;
}
// Only a diagnostic hint. These errors have other causes, too. Never
// change the configured proxy, certificate validation or network policy.
function macLocalNetworkHint(platform,raw,code){
  return platform==='darwin'&&localAddress(raw)&&[-7,-10,-101,-102,-106,-109,-118,-138].includes(code);
}
module.exports={localAddress,macLocalNetworkHint};
