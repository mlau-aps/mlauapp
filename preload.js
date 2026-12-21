const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mlau', {
  sites: () => ipcRenderer.invoke('sites'),
  show: (id) => ipcRenderer.send('show', id),
  openUpdate: (id, url) => ipcRenderer.send('open-update', id, url),
  back: () => ipcRenderer.send('back'),
  forward: () => ipcRenderer.send('forward'),
  reload: () => ipcRenderer.send('reload'),
  home: () => ipcRenderer.send('home'),
  external: () => ipcRenderer.send('external'),
  installUpdate: () => ipcRenderer.send('update-install'),
  toggleSidebar: () => ipcRenderer.send('toggle-sidebar'),
  toggleElla: () => ipcRenderer.send('toggle-ella'),
  subClick: (id, sel) => ipcRenderer.send('sub-click', id, sel),
  hover: (on) => ipcRenderer.send('sidebar-hover', !!on),
  on: (ch, fn) => ipcRenderer.on(ch, (_e, d) => fn(d)),
});
