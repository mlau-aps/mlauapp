// Ella-panelet i Desk: lader panelet flyttes, ændre størrelse og lukkes inde i Desk-vinduet.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('deskElla', {
  move: (dx, dy) => ipcRenderer.send('ella-move', dx, dy),
  resize: (dw, dh) => ipcRenderer.send('ella-resize', dw, dh),
  done: () => ipcRenderer.send('ella-done'),
  close: () => ipcRenderer.send('toggle-ella'),
});
