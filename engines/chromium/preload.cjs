'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('browserUI',{
  run:(action,arg)=>ipcRenderer.invoke('command',action,arg),
  state:fn=>ipcRenderer.on('state',(_event,value)=>fn(value)),
  find:fn=>ipcRenderer.on('find-focus',()=>fn()),
  menuFocus:fn=>ipcRenderer.on('menu-focus',()=>fn()),
  bookmarkImport:fn=>ipcRenderer.on('bookmark-import',()=>fn()),
  bookmarkAction:fn=>ipcRenderer.on('bookmark-action',()=>fn()),
  rotateConfirm:fn=>ipcRenderer.on('rotate-confirm',()=>fn()),
  address:fn=>ipcRenderer.on('address-focus',()=>fn())
});
