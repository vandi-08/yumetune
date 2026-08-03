const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yume', {
  // window controls
  minimize: () => ipcRenderer.send('win:minimize'),
  maximize: () => ipcRenderer.send('win:maximize'),
  close: () => ipcRenderer.send('win:close'),

  // file dialogs
  openFiles: () => ipcRenderer.invoke('dialog:openFiles'),
  openFolder: () => ipcRenderer.invoke('dialog:openFolder'),

  // metadata
  readMeta: (filePath) => ipcRenderer.invoke('meta:read', filePath),
  readMetaBatch: (filePaths) => ipcRenderer.invoke('meta:readBatch', filePaths),

  // local file -> streamable url
  toFileURL: (filePath) => ipcRenderer.invoke('file:toURL', filePath),

  // persistence
  loadLibrary: () => ipcRenderer.invoke('store:loadLibrary'),
  saveLibrary: (data) => ipcRenderer.invoke('store:saveLibrary', data),
  loadSettings: () => ipcRenderer.invoke('store:loadSettings'),
  saveSettings: (data) => ipcRenderer.invoke('store:saveSettings', data)
});
