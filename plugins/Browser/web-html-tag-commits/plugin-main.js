const path = require('path');
const { CommentStorage } = require('./comment-storage');
const { IpcBridgeServer } = require('./ipc-server');

function isSiteAllowedByFilter(siteFolder, settings) {
  const mode = settings?.websiteFilterMode || 'all';
  if (mode === 'all') return true;
  const rawList = String(settings?.websiteFilterList || '');
  const patterns = rawList
    .split(/[,;\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (patterns.length === 0) return mode === 'exclude';
  const target = String(siteFolder || '').toLowerCase();
  const matched = patterns.some((p) => target.includes(p));
  return mode === 'only' ? matched : !matched;
}

async function activate(ctx) {
  const commentStorage = new CommentStorage(ctx.dataDir);
  await commentStorage.init();
  const initialSettings = await ctx.getSettings();

  let explorerWindow = null;
  const state = {
    connected: false,
    mode: initialSettings.defaultMode || 'Arbeit',
    activeTab: { tabId: null, url: '', title: '', siteFolder: '' },
    selectedSiteFolder: '',
    pickerActive: false,
    viewport: { preset: 'desktop', width: 0, height: 0, mobile: false, debuggerAttached: false },
    sites: [],
    comments: []
  };

  async function refreshData(targetFolder) {
    state.sites = await commentStorage.listSites(state.mode);
    const folder =
      targetFolder ||
      state.selectedSiteFolder ||
      state.activeTab.siteFolder ||
      (state.sites[0]?.folder || '');
    state.selectedSiteFolder = folder;
    if (folder) {
      const siteData = await commentStorage.loadSiteData(state.mode, folder);
      state.comments = siteData.comments;
    } else {
      state.comments = [];
    }
  }

  function updateStatus() {
    ctx.setStatus({
      label: 'Browser-Erweiterung',
      ok: state.connected,
      text: state.connected
        ? `Verbunden (${state.activeTab?.siteFolder || 'Aktiv'})`
        : 'Aktiv (:48721) · Warte auf Erweiterung'
    });
  }

  function pushPluginState() {
    updateStatus();
    if (explorerWindow && !explorerWindow.isDestroyed()) {
      explorerWindow.webContents.send('state:update', { pluginState: { ...state } });
    }
    ctx.notifyState();
  }

  async function syncCommentsToExtension(wsTarget) {
    const folder = state.activeTab.siteFolder || state.selectedSiteFolder;
    if (!folder) return;
    const settings = await ctx.getSettings();
    const allowed = isSiteAllowedByFilter(folder, settings);
    const siteData = await commentStorage.loadSiteData(state.mode, folder);
    const payload = {
      type: 'COMMENTS_SYNC',
      mode: state.mode,
      siteFolder: siteData.siteFolder,
      comments: allowed ? siteData.comments : []
    };
    if (wsTarget) ipcBridge.sendTo(wsTarget, payload);
    else ipcBridge.broadcast(payload);
  }

  const ipcBridge = new IpcBridgeServer({
    port: 48721,
    onConnectionChange: (connected) => {
      state.connected = connected;
      pushPluginState();
    },
    onExtensionMessage: async (msg, ws) => {
      switch (msg.type) {
        case 'HELLO':
        case 'ACTIVE_TAB_CHANGED': {
          const url = msg.url || '';
          const siteFolder = url ? commentStorage.sanitizeSiteFolder(url) : '';
          state.activeTab = {
            tabId: msg.tabId ?? state.activeTab.tabId,
            url,
            title: msg.title || '',
            siteFolder
          };
          if (msg.viewport) state.viewport = { ...state.viewport, ...msg.viewport };
          if (typeof msg.pickerActive === 'boolean') state.pickerActive = msg.pickerActive;
          if (siteFolder) state.selectedSiteFolder = siteFolder;
          await refreshData(siteFolder || state.selectedSiteFolder);
          pushPluginState();
          await syncCommentsToExtension(ws);
          break;
        }
        case 'COMMENT_CREATED': {
          const url = msg.url || state.activeTab.url;
          const { siteData } = await commentStorage.addComment(state.mode, url, msg.comment || {});
          state.selectedSiteFolder = siteData.siteFolder;
          await refreshData(siteData.siteFolder);
          pushPluginState();
          await syncCommentsToExtension();
          break;
        }
        case 'REQUEST_COMMENTS': {
          const url = msg.url || state.activeTab.url;
          const folder = commentStorage.sanitizeSiteFolder(url);
          const settings = await ctx.getSettings();
          const allowed = isSiteAllowedByFilter(folder, settings);
          const siteData = await commentStorage.loadSiteData(state.mode, folder);
          ipcBridge.sendTo(ws, {
            type: 'COMMENTS_SYNC',
            mode: state.mode,
            siteFolder: siteData.siteFolder,
            comments: allowed ? siteData.comments : []
          });
          break;
        }
        case 'PICKER_STATE_CHANGED': {
          state.pickerActive = Boolean(msg.active);
          pushPluginState();
          break;
        }
        case 'VIEWPORT_CHANGED': {
          state.viewport = { ...state.viewport, ...(msg.viewport || {}) };
          pushPluginState();
          break;
        }
        default:
          break;
      }
    }
  });

  ipcBridge.start();
  await refreshData();
  updateStatus();

  ctx.registerIpc('get-state', async () => {
    await refreshData();
    return { ...state };
  });

  ctx.registerIpc('set-mode', async (_e, mode) => {
    state.mode = commentStorage.normalizeMode(mode);
    const target = state.activeTab.siteFolder || '';
    state.selectedSiteFolder = target;
    await refreshData(target);
    pushPluginState();
    await syncCommentsToExtension();
    return { ...state };
  });

  ctx.registerIpc('select-site', async (_e, siteFolder) => {
    state.selectedSiteFolder = siteFolder;
    await refreshData(siteFolder);
    pushPluginState();
    return { ...state };
  });

  ctx.registerIpc('toggle-picker', async (_e, active) => {
    const next = typeof active === 'boolean' ? active : !state.pickerActive;
    state.pickerActive = next;
    ipcBridge.broadcast({ type: 'TOGGLE_PICKER', active: next });
    pushPluginState();
    return next;
  });

  ctx.registerIpc('set-viewport', async (_e, presetConfig) => {
    ipcBridge.broadcast({ type: 'SET_VIEWPORT', tabId: state.activeTab.tabId, preset: presetConfig });
    return true;
  });

  ctx.registerIpc('scroll-to-comment', async (_e, comment) => {
    ipcBridge.broadcast({ type: 'SCROLL_TO_COMMENT', tabId: state.activeTab.tabId, comment });
    return true;
  });

  ctx.registerIpc('update-comment', async (_e, { siteFolder, commentId, patch }) => {
    const target = siteFolder || state.selectedSiteFolder;
    await commentStorage.updateComment(state.mode, target, commentId, patch);
    await refreshData(target);
    pushPluginState();
    await syncCommentsToExtension();
    return { ...state };
  });

  ctx.registerIpc('delete-comment', async (_e, { siteFolder, commentId }) => {
    const target = siteFolder || state.selectedSiteFolder;
    await commentStorage.deleteComment(state.mode, target, commentId);
    await refreshData(target);
    pushPluginState();
    await syncCommentsToExtension();
    return { ...state };
  });

  ctx.registerIpc('open-explorer', async () => {
    if (explorerWindow && !explorerWindow.isDestroyed()) {
      explorerWindow.focus();
      return true;
    }
    explorerWindow = new ctx.BrowserWindow({
      width: 680,
      height: 520,
      minWidth: 520,
      minHeight: 400,
      center: true,
      frame: false,
      transparent: false,
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      alwaysOnTop: true,
      resizable: true,
      hasShadow: true,
      title: 'Kommentar-Ordner',
      webPreferences: {
        preload: path.resolve(__dirname, '..', '..', '..', 'core', 'preload.js').includes('SchoenebergerBar')
          ? path.join(path.dirname(require.main.filename), 'preload.js')
          : path.join(process.resourcesPath, 'app.asar', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    explorerWindow.on('closed', () => {
      explorerWindow = null;
    });
    await explorerWindow.loadFile(path.join(ctx.pluginDir, 'explorer.html'));
    return true;
  });

  ctx.registerIpc('explorer-get-data', async (_e, mode) => {
    const targetMode = commentStorage.normalizeMode(mode || state.mode);
    const allSites = await commentStorage.listSites(targetMode);
    return { mode: targetMode, sites: allSites.filter((s) => s.count > 0) };
  });

  ctx.registerIpc('explorer-get-site', async (_e, { mode, siteFolder }) => {
    return commentStorage.loadSiteData(commentStorage.normalizeMode(mode || state.mode), siteFolder);
  });

  ctx.registerIpc('explorer-open-raw', async (_e, { mode, siteFolder }) => {
    const targetDir = siteFolder
      ? commentStorage.getSiteDir(mode || state.mode, siteFolder)
      : path.join(commentStorage.dataDir, commentStorage.normalizeMode(mode || state.mode));
    await ctx.shell.openPath(targetDir);
    return targetDir;
  });

  ctx.registerIpc('explorer-close', () => {
    if (explorerWindow && !explorerWindow.isDestroyed()) explorerWindow.close();
  });

  const VP_CYCLE = [
    { preset: 'desktop', width: 0, height: 0, deviceScaleFactor: 0, mobile: false },
    { preset: 'laptop', width: 1280, height: 800, deviceScaleFactor: 1, mobile: false },
    { preset: 'tablet', width: 768, height: 1024, deviceScaleFactor: 2, mobile: true },
    { preset: 'mobile', width: 390, height: 844, deviceScaleFactor: 3, mobile: true }
  ];

  ctx.registerIpc('run-element', async (_e, elementId) => {
    if (elementId === 'comment-picker') {
      const next = !state.pickerActive;
      state.pickerActive = next;
      ipcBridge.broadcast({ type: 'TOGGLE_PICKER', active: next });
      pushPluginState();
      return true;
    }
    if (elementId === 'open-explorer') {
      if (explorerWindow && !explorerWindow.isDestroyed()) {
        explorerWindow.focus();
      } else {
        explorerWindow = new ctx.BrowserWindow({
          width: 680, height: 520, minWidth: 520, minHeight: 400, center: true,
          frame: false, transparent: false, backgroundColor: '#00000000',
          backgroundMaterial: 'acrylic', alwaysOnTop: true, resizable: true,
          hasShadow: true, title: 'Kommentar-Ordner',
          webPreferences: {
            preload: path.resolve(__dirname, '..', '..', '..', 'core', 'preload.js').includes('SchoenebergerBar')
              ? path.join(path.dirname(require.main.filename), 'preload.js')
              : path.join(process.resourcesPath, 'app.asar', 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
          }
        });
        explorerWindow.on('closed', () => { explorerWindow = null; });
        await explorerWindow.loadFile(path.join(ctx.pluginDir, 'explorer.html'));
      }
      return true;
    }
    if (elementId === 'mode-switch') {
      state.mode = state.mode === 'Arbeit' ? 'Privat' : 'Arbeit';
      await refreshData(state.activeTab.siteFolder || '');
      pushPluginState();
      await syncCommentsToExtension();
      return state.mode;
    }
    if (elementId === 'viewport-cycle') {
      const curIdx = VP_CYCLE.findIndex((v) => v.preset === (state.viewport?.preset || 'desktop'));
      const nextVp = VP_CYCLE[(curIdx + 1) % VP_CYCLE.length];
      ipcBridge.broadcast({ type: 'SET_VIEWPORT', tabId: state.activeTab.tabId, preset: nextVp });
      return nextVp.preset;
    }
    return false;
  });

  return {
    shouldActivate: async (fgInfo, settings) => {
      if (settings.displayMode === 'manual') return false;
      const procs = new Set(ctx.manifest.trigger?.processes || []);
      const isBrowser = procs.has(fgInfo.processName);
      if (!isBrowser) return false;
      return settings.triggerMode === 'any-browser' ? true : fgInfo.isMaximized;
    },
    onSettingsChanged: async (nextSettings) => {
      if (nextSettings.defaultMode) {
        state.mode = commentStorage.normalizeMode(nextSettings.defaultMode);
        await refreshData();
      }
      await syncCommentsToExtension();
      pushPluginState();
    },
    deactivate: async () => {
      if (explorerWindow && !explorerWindow.isDestroyed()) explorerWindow.close();
      ipcBridge.stop();
    }
  };
}

module.exports = { activate };
