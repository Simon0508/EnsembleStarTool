const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  get: () => ipcRenderer.invoke('noti:get'),
  set: v => ipcRenderer.invoke('noti:set', v),
  test: () => ipcRenderer.invoke('noti:test'),
  ready: () => ipcRenderer.send('ready'),
  onUpdate: f => { ipcRenderer.on('update', () => f()) },
});
