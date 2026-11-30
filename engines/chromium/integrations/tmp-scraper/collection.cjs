'use strict';
const {webURL}=require('../../network.cjs');
const MAX_AGE=20*60*1000,MAX_IMAGES=2048,MAX_BYTES=2*1024*1024,MAX_POSTS=2048;
const PRIVATE=/(?:passw(?:or)?d|token|secret|session|authorization|signature|authcode|^code$|^state$|^key$|api.?key|^sig$|^auth$|^jwt$|^credentials?$|^policy$|^key-pair-id$|^x-amz-|^x-goog-)/i;
const postPath=/^\/(?:[A-Za-z0-9_.]{1,30}\/)?p\/[A-Za-z0-9_-]{1,64}$/;
const instagram=u=>u.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(u.hostname)&&!u.port;
const pathKey=u=>u.pathname.replace(/\/$/,'')||'/';
const profilePath=u=>instagram(u)&&/^\/[A-Za-z0-9_.]{1,30}$/.test(pathKey(u))&&!/^\/(?:accounts|explore|direct|reels|reel|p|stories|about|legal|challenge|privacy|settings|developer|developers|api|oauth|graphql|web|directory|create|notifications|help|terms|login|signup)$/i.test(pathKey(u));
function urlKey(u){return instagram(u)?u.origin+pathKey(u):u.origin+u.pathname+u.search;}
function imageURL(raw){
  if(typeof raw!=='string'||raw.length>8192)return '';
  const u=webURL(raw);
  if(!u||[...u.searchParams.keys()].some(k=>PRIVATE.test(k)))return '';
  u.hash='';return u.href;
}
function add(state,raw){
  const url=imageURL(raw);
  if(!url||state.images.has(url))return;
  const bytes=Buffer.byteLength(url)+8;
  if(state.images.size>=MAX_IMAGES||state.bytes+bytes>MAX_BYTES){state.limited=true;return;}
  state.images.add(url);state.bytes+=bytes;
}
class ImageCollection {
  constructor(tab,group,raw){
    const u=webURL(String(raw));if(!u)throw Error('invalid collection origin');
    this.tab=tab;this.group=group;this.origin=u.origin;this.home=urlKey(u);this.profile=profilePath(u);this.post=instagram(u)&&postPath.test(pathKey(u));
    this.images=new Set();this.posts=new Set();this.previews=new Map();this.previewSources=new Map();this.previewBytes=0;this.previewLimited=false;this.bytes=0;this.limited=false;this.inFlight=null;this.navigating=false;this.flushing=false;
  }
  atHome(raw){const u=webURL(String(raw));return !!u&&urlKey(u)===this.home;}
  permits(raw){
    const u=webURL(String(raw));
    return !!u&&u.origin===this.origin&&![...u.searchParams.keys()].some(k=>PRIVATE.test(k))&&(this.atHome(u)||this.profile&&instagram(u)&&this.posts.has(pathKey(u)));
  }
  permitsNavigation(raw,sameDocument){return this.permits(raw)&&(sameDocument||this.profile||this.post&&this.atHome(raw));}
  sameCarousel(from,to){
    const a=webURL(String(from)),b=webURL(String(to));
    if(!a||!b||!this.permits(a)||!this.permits(b)||!instagram(a)||!postPath.test(pathKey(a))||pathKey(a)!==pathKey(b))return false;
    a.searchParams.delete('img_index');b.searchParams.delete('img_index');
    return a.search===b.search;
  }
  ingest(result,raw){
    const u=webURL(String(raw));
    if(!u||!this.permits(u)||result?.documentURL!==u.href||!Array.isArray(result.image_urls)||result.image_urls.length>MAX_IMAGES||!Array.isArray(result.post_paths)||result.post_paths.length>MAX_POSTS)return false;
    if(this.profile&&this.atHome(u))for(const p of result.post_paths){
      if(typeof p==='string'&&postPath.test(p)&&this.posts.size<MAX_POSTS)this.posts.add(p);
    }
    for(const value of result.image_urls)add(this,value);
    this.limited||=result.limited===true;
    return true;
  }
  merge(current){
    const state={images:new Set(),bytes:0,limited:this.limited};
    for(const value of this.images)add(state,value);
    if(Array.isArray(current))for(const value of current.slice(0,MAX_IMAGES))add(state,value);
    return {urls:[...state.images],limited:state.limited};
  }
}
module.exports={ImageCollection,MAX_AGE,MAX_IMAGES,MAX_BYTES,imageURL};
