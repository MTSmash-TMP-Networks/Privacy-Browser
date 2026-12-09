'use strict';
const MAX=128*1024*1024;
const SCHEME='privacy-archive';
const CSP="sandbox; default-src 'none'; script-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function allowedRequest(d,record){
  if(!record||!record.live||d.method!=='GET')return false;
  if(d.webContentsId!=null&&d.webContentsId!==record.id||d.webContents?.id!=null&&d.webContents.id!==record.id)return false;
  if(d.resourceType==='mainFrame')return d.url===record.url;
  if(d.resourceType==='image')return d.url.length<=MAX&&/^data:(?:,|image\/(?:png|jpeg|gif|webp|avif|bmp);base64,)/i.test(d.url);
  if(d.resourceType==='font')return d.url.length<=MAX&&/^data:font\/(?:woff2?|ttf|otf);base64,/i.test(d.url);
  return false;
}
module.exports={MAX,SCHEME,CSP,allowedRequest};
