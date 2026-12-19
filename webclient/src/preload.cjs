// Sandboxed preload: CommonJS, only `electron` may be required.
const { contextBridge, ipcRenderer } = require('electron');

// The bridge exists only on the bundled start page, never on Zoom's pages.
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('zoomUa', {
    joinLink: (link) => ipcRenderer.invoke('join-link', String(link)),
  });
}
