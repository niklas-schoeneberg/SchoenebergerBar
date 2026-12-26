const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sidebarAPI', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  setMode: (mode) => ipcRenderer.invoke('app:set-mode', mode),
  selectSite: (siteFolder) => ipcRenderer.invoke('app:select-site', siteFolder),
  togglePicker: (active) => ipcRenderer.invoke('ext:toggle-picker', active),
  setViewport: (preset) => ipcRenderer.invoke('ext:set-viewport', preset),
  updateComment: (siteFolder, commentId, patch) =>
    ipcRenderer.invoke('comments:update', { siteFolder, commentId, patch }),
  deleteComment: (siteFolder, commentId) =>
    ipcRenderer.invoke('comments:delete', { siteFolder, commentId }),
  scrollToComment: (comment) => ipcRenderer.invoke('ext:scroll-to-comment', comment),
  openExplorerPopup: () => ipcRenderer.invoke('app:open-explorer-popup'),
  getExplorerData: (mode) => ipcRenderer.invoke('explorer:get-data', mode),
  getSiteComments: (mode, siteFolder) =>
    ipcRenderer.invoke('explorer:get-site-comments', { mode, siteFolder }),
  openPhysicalFolder: (mode, siteFolder) =>
    ipcRenderer.invoke('app:open-data-folder', { mode, siteFolder }),
  closeExplorer: () => ipcRenderer.invoke('explorer:close'),
  openSettingsPopup: () => ipcRenderer.invoke('app:open-settings-popup'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  closeSettings: () => ipcRenderer.invoke('settings:close'),
  getPluginsOverview: () => ipcRenderer.invoke('plugins:get-overview'),
  installPlugin: (pluginId) => ipcRenderer.invoke('plugins:install', pluginId),
  uninstallPlugin: (pluginId, category) =>
    ipcRenderer.invoke('plugins:uninstall', { pluginId, category }),
  togglePluginEnabled: (pluginId, enabled) =>
    ipcRenderer.invoke('plugins:toggle-enabled', { pluginId, enabled }),
  copyText: (text) => ipcRenderer.invoke('app:copy-text', text),
  openPath: (targetPath) => ipcRenderer.invoke('app:open-path', targetPath),
  pickFile: () => ipcRenderer.invoke('bookmarks:pick-file'),
  pickFolder: () => ipcRenderer.invoke('bookmarks:pick-folder'),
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
  onUpdateProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('update:progress', handler);
    return () => ipcRenderer.removeListener('update:progress', handler);
  }
});
