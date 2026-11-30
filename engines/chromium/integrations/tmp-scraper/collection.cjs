'use strict';
const {webURL}=require('../../network.cjs');
const MAX_AGE=20*60*1000,MAX_IMAGES=4096,MAX_BYTES=8*1024*1024,MAX_POSTS=4096;
const PRIVATE=/(?:passw(?:or)?d|token|secret|session|authorization|signature|authcode|^code$|^state$|^key$|api.?key|^sig$|^auth$|^jwt$|^credentials?$|^policy$|^key-pair-id$|^x-amz-|^x-goog-)/i;
const postPath=/^\/(?:[A-Za-z0-9_.]{1,30}\/)?(?:p|reel)\/[A-Za-z0-9_-]{1,64}$/;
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
    this.images=new Set();this.posts=new Set();this.profileTiles=new Map();this.profileGeometry=null;this.profileTemplate=null;this.previews=new Map();this.previewSources=new Map();this.previewBytes=0;this.previewLimited=false;this.bytes=0;this.limited=false;this.inFlight=null;this.navigating=false;this.flushing=false;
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
    if(this.profile&&this.atHome(u)){
      const tiles=result.profile_tiles;
      if(Array.isArray(tiles)&&tiles.length<=MAX_IMAGES){
        const order=[...this.profileTiles.keys()],observed=[];
        for(const tile of tiles){
          if(!tile||typeof tile.path!=='string'||!postPath.test(tile.path)||!this.posts.has(tile.path))continue;
          const key=tile.path.split('/').slice(-2).join('/'),image=imageURL(tile.image),source=imageURL(tile.source);
          if(!image||!this.images.has(image)||!Number.isFinite(tile.ratio)||tile.ratio<0.2||tile.ratio>5)continue;
          const old=this.profileTiles.get(key);
          if(!old&&this.profileTiles.size>=MAX_POSTS){this.limited=true;continue;}
          if(!old||!this.previews.has(old.image)&&source){
            this.profileTiles.set(key,{key,image,source,alt:typeof tile.alt==='string'?tile.alt.slice(0,512):'',ratio:tile.ratio,fit:['cover','contain','fill','none','scale-down'].includes(tile.fit)?tile.fit:'cover',radius:Number.isFinite(tile.radius)?Math.max(0,Math.min(100,tile.radius)):0});
          }
          if(!observed.includes(key))observed.push(key);
        }
        let previous='';
        for(let i=0;i<observed.length;i++){
          const key=observed[i];
          if(!order.includes(key)){
            const next=observed.slice(i+1).find(k=>order.includes(k));
            const at=previous&&order.includes(previous)?order.indexOf(previous)+1:next?order.indexOf(next):order.length;
            order.splice(at,0,key);
          }
          previous=key;
        }
        this.profileTiles=new Map(order.map(key=>[key,this.profileTiles.get(key)]));
      }
      const g=result.profile_geometry;
      if(g&&Number.isInteger(g.columns)&&g.columns>=1&&g.columns<=8&&Number.isInteger(g.width)&&g.width>=48&&g.width<=32768&&[g.gapX,g.gapY].every(x=>Number.isInteger(x)&&x>=0&&x<=64)&&(!this.profileGeometry||g.columns>this.profileGeometry.columns))this.profileGeometry={columns:g.columns,width:g.width,gapX:g.gapX,gapY:g.gapY};
    }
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
