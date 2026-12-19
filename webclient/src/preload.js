import { contextBridge, ipcRenderer } from 'electron';

// The bridge exists only on the bundled start page, never on Zoom's pages.
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('zoomUa', {
    joinLink: (link) => ipcRenderer.invoke('join-link', String(link)),
  });
}
