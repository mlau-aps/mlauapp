const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mlau', {
  sites: () => ipcRenderer.invoke('sites'),
  show: (id) => ipcRenderer.send('show', id),
  back: () => ipcRenderer.send('back'),
  forward: () => ipcRenderer.send('forward'),
  reload: () => ipcRenderer.send('reload'),
  home: () => ipcRenderer.send('home'),
  external: () => ipcRenderer.send('external'),
  installUpdate: () => ipcRenderer.send('update-install'),
  toggleSidebar: () => ipcRenderer.send('toggle-sidebar'),
  on: (ch, fn) => ipcRenderer.on(ch, (_e, d) => fn(d)),
});
