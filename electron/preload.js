const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aimdemo', {
  isElectron: true,
  quit: () => ipcRenderer.send('aimdemo:quit'),
});
