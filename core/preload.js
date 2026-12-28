const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sidebarAPI', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  openSettingsPopup: (tab, focusPluginId) =>
    ipcRenderer.invoke('app:open-settings-popup', { tab, focusPluginId }),
  openPluginUpdateDialog: (pluginInfo) =>
    ipcRenderer.invoke('plugins:open-update-dialog', pluginInfo),
  clearJustUpdated: () => ipcRenderer.invoke('app:clear-just-updated'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  closeSettings: () => ipcRenderer.invoke('settings:close'),
  getPluginsOverview: () => ipcRenderer.invoke('plugins:get-overview'),
  installPlugin: (pluginId) => ipcRenderer.invoke('plugins:install', pluginId),
  uninstallPlugin: (pluginId, category) =>
    ipcRenderer.invoke('plugins:uninstall', { pluginId, category }),
  togglePluginEnabled: (pluginId, enabled) =>
    ipcRenderer.invoke('plugins:toggle-enabled', { pluginId, enabled }),
  savePluginSettings: (pluginId, patch) =>
    ipcRenderer.invoke('plugins:save-settings', { pluginId, patch }),
  invokePlugin: (pluginId, channel, ...args) =>
    ipcRenderer.invoke(`plugin:${pluginId}:${channel}`, ...args),
  copyText: (text) => ipcRenderer.invoke('app:copy-text', text),
  openPath: (targetPath) => ipcRenderer.invoke('app:open-path', targetPath),
  pickFile: () => ipcRenderer.invoke('bookmarks:pick-file'),
  pickFolder: () => ipcRenderer.invoke('bookmarks:pick-folder'),
  pickImage: () => ipcRenderer.invoke('bookmarks:pick-image'),
  extractIcon: (item) => ipcRenderer.invoke('bookmarks:extract-icon', item),
  listInstalledPrograms: () => ipcRenderer.invoke('programs:list-installed'),
  addBookmark: (item) => ipcRenderer.invoke('bookmarks:add', item),
  updateBookmark: (id, patch) => ipcRenderer.invoke('bookmarks:update', { id, patch }),
  deleteBookmark: (id) => ipcRenderer.invoke('bookmarks:delete', id),
  saveAllBookmarks: (items) => ipcRenderer.invoke('bookmarks:save-all', items),
  openBookmark: (item) => ipcRenderer.invoke('bookmarks:open', item),
  checkForUpdates: (showDialog) => ipcRenderer.invoke('app:check-updates', Boolean(showDialog)),
  getPendingUpdate: () => ipcRenderer.invoke('app:get-pending-update'),
  startInAppUpdate: () => ipcRenderer.invoke('app:start-in-app-update'),
  applyUpdateAndRestart: () => ipcRenderer.invoke('app:apply-update-and-restart'),
  closeUpdateDialog: () => ipcRenderer.invoke('app:close-update-dialog'),
  openFeedback: (payload) => ipcRenderer.invoke('app:open-feedback', payload),
  openIssuesPage: () => ipcRenderer.invoke('app:open-issues'),
  setPinnedOpen: (flag) => ipcRenderer.invoke('window:set-pinned-open', flag),
  hideToTray: () => ipcRenderer.invoke('window:hide'),
  onStateUpdate: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('state:update', handler);
    return () => ipcRenderer.removeListener('state:update', handler);
  },
  onPluginDisplays: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('state:plugin-displays', handler);
    return () => ipcRenderer.removeListener('state:plugin-displays', handler);
  },
  onUpdateProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('update:progress', handler);
    return () => ipcRenderer.removeListener('update:progress', handler);
  }
});
