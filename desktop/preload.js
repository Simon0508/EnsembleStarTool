const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  get: () => ipcRenderer.invoke('noti:get'),
  set: v => ipcRenderer.invoke('noti:set', v),
  test: () => ipcRenderer.invoke('noti:test'),
  load: () => ipcRenderer.sendSync('data:load'),
  save: s => ipcRenderer.invoke('data:save', s),
  folder: () => ipcRenderer.invoke('data:folder'),
  choose: s => ipcRenderer.invoke('data:choose', s),
  reset: s => ipcRenderer.invoke('data:reset', s),
  check: () => ipcRenderer.invoke('update:check'),
  ready: () => ipcRenderer.send('ready'),
  onUpdate: f => { ipcRenderer.on('update', () => f()) },
});
