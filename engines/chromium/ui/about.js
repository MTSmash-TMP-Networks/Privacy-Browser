'use strict';
document.getElementById('close-about').addEventListener('click',()=>window.close());
window.addEventListener('keydown',e=>{if(e.key==='Escape')window.close();});
