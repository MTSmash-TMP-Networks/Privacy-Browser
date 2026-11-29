'use strict';
function normalizeHome(input){
  if(!input||typeof input.url!=='string'||typeof input.auto!=='boolean'||input.url.length>4096)throw Error('invalid');
  const raw=input.url.trim();
  if(!raw)return {url:'',auto:false};
  if(/[\u0000-\u0020\\]/.test(raw))throw Error('invalid');
  let u;try{u=new URL(raw);}catch{throw Error('invalid');}
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.href.length>4096)throw Error('invalid');
  return {url:u.href,auto:input.auto};
}
function readHome(data){try{return normalizeHome(data?.homepage);}catch{return {url:'',auto:false};}}
module.exports={normalizeHome,readHome};
