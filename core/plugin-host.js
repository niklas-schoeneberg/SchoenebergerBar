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
  constructor({ storage, pluginManager, dataRootDir, onStateChanged }) {
    this.storage = storage;
    this.pluginManager = pluginManager;
    this.dataRootDir = dataRootDir;
    this.onStateChanged = onStateChanged;
    this.activePlugins = new Map();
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
      status: null,
      shouldActivate: null
    };

    const pluginId = manifest.id;
    const pluginDir = manifest.installPath;
    const dataDir = path.join(this.dataRootDir, 'data', 'plugins', pluginId);

    const ctx = {
      pluginId,
      pluginDir,
      dataDir,
      manifest,
      BrowserWindow,
      shell,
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
      notifyState: () => {
        this.onStateChanged?.();
      }
    };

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
}

module.exports = { PluginHost };
