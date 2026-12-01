'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('detachedUI',{
  run:(action,arg)=>ipcRenderer.invoke('detached-command',action,arg),
  state:fn=>ipcRenderer.on('detached-state',(_e,value)=>fn(value)),
  address:fn=>ipcRenderer.on('detached-address',()=>fn()),
  find:fn=>ipcRenderer.on('detached-find',()=>fn())
});
