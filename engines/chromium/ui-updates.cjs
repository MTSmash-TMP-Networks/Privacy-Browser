'use strict';
// A single trailing publication per short frame window. State is read only
// when publishing, so a burst never serializes stale intermediate snapshots.
// The fixed window cannot be postponed indefinitely by new events.
function coalesceState(publish,schedule=fn=>setTimeout(fn,16)){
  let pending=false;
  return function request(){
    if(pending)return;
    pending=true;
    schedule(()=>{pending=false;publish();});
  };
}
module.exports={coalesceState};
