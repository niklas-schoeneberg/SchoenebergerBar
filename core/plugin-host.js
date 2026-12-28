const path = require('path');
const Module = require('module');
const { pathToFileURL } = require('url');
const { BrowserWindow, ipcMain, shell } = require('electron');

const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  try {
    return origResolveFilename.call(this, request, parent, isMain, options);
  } catch (err) {
    try {
      return origResolveFilename.call(this, request, module, isMain, options);
    } catch {
      throw err;
    }
  }
};

class PluginHost {
  constructor({ storage, pluginManager, dataRootDir, onStateChanged, onDisplaysChanged }) {
    this.storage = storage;
    this.pluginManager = pluginManager;
    this.dataRootDir = dataRootDir;
    this.onStateChanged = onStateChanged;
    this.onDisplaysChanged = onDisplaysChanged;
    this.activePlugins = new Map();
    this.elementDisplays = new Map();
  }

  async syncAll(enabledMap) {
    const installed = await this.pluginManager.listInstalledPlugins();
    const installedIds = new Set(installed.map((p) => p.id));

    for (const id of Array.from(this.activePlugins.keys())) {
      if (!installedIds.has(id) || enabledMap[id] === false) {
        await this.unloadPlugin(id);
      }
    }

    for (const manifest of installed) {
      const isEnabled = enabledMap[manifest.id] !== false;
      if (isEnabled && !this.activePlugins.has(manifest.id)) {
        await this.loadPlugin(manifest);
      }
    }
  }

  async loadPlugin(manifest) {
    const entry = {
      manifest,
      instance: null,
      handlers: [],
      popups: new Set(),
      status: null,
      shouldActivate: null
    };

    const pluginId = manifest.id;
    const pluginDir = manifest.installPath;
    const dataDir = path.join(this.dataRootDir, 'data', 'plugins', pluginId);

    const openPopup = async (opts = {}) => {
      const win = new BrowserWindow({
        width: Number(opts.width) || 480,
        height: Number(opts.height) || 420,
        center: true,
        frame: opts.frame !== false,
        transparent: false,
        backgroundColor: opts.backgroundColor || '#072222',
        alwaysOnTop: opts.alwaysOnTop !== false,
        resizable: opts.resizable !== false,
        hasShadow: true,
        title: opts.title || manifest.name || pluginId,
        webPreferences: {
          preload: opts.preload ? path.join(pluginDir, opts.preload) : undefined,
          contextIsolation: true,
          nodeIntegration: false
        }
      });
      entry.popups.add(win);
      win.on('closed', () => entry.popups.delete(win));
      if (opts.file) {
        await win.loadFile(path.isAbsolute(opts.file) ? opts.file : path.join(pluginDir, opts.file));
      } else if (opts.html) {
        await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(opts.html))}`);
      } else if (opts.url) {
        await win.loadURL(String(opts.url));
      }
      return win;
    };

    const ctx = {
      pluginId,
      pluginDir,
      dataDir,
      manifest,
      BrowserWindow,
      shell,
      openPopup,
      getSettings: () => this.storage.getPluginSettings(pluginId, manifest.settingsSchema || []),
      saveSettings: async (patch) => {
        const next = await this.storage.savePluginSettings(pluginId, patch, manifest.settingsSchema || []);
        if (typeof entry.instance?.onSettingsChanged === 'function') {
          await entry.instance.onSettingsChanged(next);
        }
        this.onStateChanged?.();
        return next;
      },
      registerIpc: (channel, handler) => {
        const fullChannel = `plugin:${pluginId}:${channel}`;
        ipcMain.removeHandler(fullChannel);
        ipcMain.handle(fullChannel, handler);
        entry.handlers.push(fullChannel);
      },
      setStatus: (statusObj) => {
        entry.status = statusObj;
        this.onStateChanged?.();
      },
      setElementDisplay: (elementId, displayObj) => {
        const key = `${pluginId}::${elementId}`;
        if (!displayObj) {
          this.elementDisplays.delete(key);
        } else {
          this.elementDisplays.set(key, {
            text: String(displayObj.text || ''),
            subText: String(displayObj.subText || ''),
            title: String(displayObj.title || '')
          });
        }
        this.onDisplaysChanged?.(this.getElementDisplays());
      },
      notifyState: () => {
        this.onStateChanged?.();
      }
    };

    ctx.registerIpc('open-popup', async (_e, opts) => {
      const targetFile = opts?.file || manifest.popupEntry;
      if (targetFile || opts?.html || opts?.url) {
        await openPopup({ ...(manifest.popupOptions || {}), ...(opts || {}), file: targetFile });
        return { ok: true };
      }
      return { ok: false };
    });

    if (manifest.mainEntry) {
      const mainPath = path.join(pluginDir, manifest.mainEntry);
      try {
        delete require.cache[require.resolve(mainPath)];
        const mod = require(mainPath);
        if (typeof mod.activate === 'function') {
          entry.instance = await mod.activate(ctx);
          entry.shouldActivate = entry.instance?.shouldActivate || null;
        }
      } catch (err) {
        entry.status = { badge: 'Fehler', text: err.message, ok: false };
      }
    }

    this.activePlugins.set(pluginId, entry);
  }

  async unloadPlugin(pluginId) {
    const entry = this.activePlugins.get(pluginId);
    if (!entry) return;
    for (const ch of entry.handlers) {
      ipcMain.removeHandler(ch);
    }
    for (const key of Array.from(this.elementDisplays.keys())) {
      if (key.startsWith(`${pluginId}::`)) {
        this.elementDisplays.delete(key);
      }
    }
    for (const win of entry.popups || []) {
      if (win && !win.isDestroyed()) win.close();
    }
    try {
      await entry.instance?.deactivate?.();
    } catch {
    }
    this.activePlugins.delete(pluginId);
  }

  async unloadAll() {
    for (const id of Array.from(this.activePlugins.keys())) {
      await this.unloadPlugin(id);
    }
  }

  async resolveActiveSidebarPlugin(fgInfo) {
    for (const [id, entry] of this.activePlugins.entries()) {
      if (!entry.manifest.sidebarEntry) continue;
      const settings = await this.storage.getPluginSettings(id, entry.manifest.settingsSchema || []);
      if (settings.displayMode === 'manual') continue;
      let active = false;
      if (typeof entry.shouldActivate === 'function') {
        active = Boolean(await entry.shouldActivate(fgInfo, settings));
      } else if (entry.manifest.trigger?.type === 'foreground-process') {
        const procs = new Set(entry.manifest.trigger.processes || []);
        const isProc = procs.has(fgInfo.processName);
        active = settings.triggerMode === 'any-browser' ? isProc : isProc && fgInfo.isMaximized;
      }
      if (active) {
        const sidebarPath = path.join(entry.manifest.installPath, entry.manifest.sidebarEntry);
        return {
          pluginId: id,
          sidebarUrl: pathToFileURL(sidebarPath).href
        };
      }
    }
    return null;
  }

  getPluginStatuses() {
    const out = {};
    for (const [id, entry] of this.activePlugins.entries()) {
      out[id] = entry.status || null;
    }
    return out;
  }

  getElementDisplays() {
    const out = {};
    for (const [k, v] of this.elementDisplays.entries()) {
      out[k] = v;
    }
    return out;
  }
}

module.exports = { PluginHost };
