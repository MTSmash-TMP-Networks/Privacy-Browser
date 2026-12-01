'use strict';
// A tab is transferred, never cloned or reloaded. If attaching fails,
// restore the previous parent before reporting failure.
function moveView(view,from,to){
  if(!view||!from||!to||from===to||from.isDestroyed()||to.isDestroyed())return false;
  try{from.contentView.removeChildView(view);}catch{return false;}
  try{to.contentView.addChildView(view);return true;}
  catch{from.contentView.addChildView(view);return false;}
}
function mainEntries(group){return [...group?.tabs||[]].filter(([,t])=>!t.detached);}
module.exports={moveView,mainEntries};
