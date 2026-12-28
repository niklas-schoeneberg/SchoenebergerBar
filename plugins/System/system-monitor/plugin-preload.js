const { contextBridge, ipcRenderer } = require('electron');

const PLUGIN_ID = 'system-monitor';

contextBridge.exposeInMainWorld('monitorPluginAPI', {
  getMetrics: () => ipcRenderer.invoke(`plugin:${PLUGIN_ID}:get-metrics`),
  getDesignerState: () => ipcRenderer.invoke(`plugin:${PLUGIN_ID}:get-designer-state`),
  applyDesign: (payload) => ipcRenderer.invoke(`plugin:${PLUGIN_ID}:apply-design`, payload),
  closeDesigner: () => ipcRenderer.invoke(`plugin:${PLUGIN_ID}:close-designer`),
  closeWidget: (id) => ipcRenderer.invoke(`plugin:${PLUGIN_ID}:close-widget`, id),
  onConfig: (cb) => {
    const handler = (_e, cfg) => cb(cfg);
    ipcRenderer.on('monitor:config', handler);
    return () => ipcRenderer.removeListener('monitor:config', handler);
  }
});
