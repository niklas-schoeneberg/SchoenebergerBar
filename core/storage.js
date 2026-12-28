const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const VALID_EFFECTS = ['solid', 'transparent', 'acrylic', 'glass'];

class SidebarStorage {
  constructor(appRootDir) {
    this.appRootDir = appRootDir;
    this.dataDir = path.join(appRootDir, 'data');
    this.configPath = path.join(this.dataDir, 'config.json');
    this.bookmarksPath = path.join(this.dataDir, 'bookmarks.json');
    this.pluginSettingsDir = path.join(this.dataDir, 'plugin-settings');
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.mkdir(this.pluginSettingsDir, { recursive: true });
    try {
      await fs.access(this.configPath);
    } catch {
      await this.saveConfig({
        dockSide: 'right',
        alwaysOnTop: true,
        autoReveal: true,
        pinnedOpen: false,
        enabledPlugins: {},
        autostart: false,
        startMinimized: true,
        firstRunDone: false,
        justUpdatedVersion: '',
        justUpdatedNotes: '',
        material: 'acrylic',
        accentColor: '#006666',
        saturation: 22,
        glassOpacity: 0.78,
        settingsOpacity: 0.88,
        revealDelayMs: 60,
        hideDelayMs: 220,
        width: 52
      });
    }
    try {
      await fs.access(this.bookmarksPath);
    } catch {
      await this.saveBookmarks([]);
    }
  }

  async getConfig() {
    try {
      const raw = await fs.readFile(this.configPath, 'utf8');
      const parsed = JSON.parse(raw);
      const rawWidth = Number.isFinite(parsed.width) ? parsed.width : 52;
      const width = Math.min(110, Math.max(48, rawWidth));
      const rawOpacity = Number.isFinite(parsed.glassOpacity) ? parsed.glassOpacity : 0.78;
      const glassOpacity = Math.min(1, Math.max(0, rawOpacity));
      const rawSettingsOpacity = Number.isFinite(parsed.settingsOpacity) ? parsed.settingsOpacity : 0.88;
      const settingsOpacity = Math.min(0.98, Math.max(0.2, rawSettingsOpacity));
      const saturation = Number.isFinite(parsed.saturation)
        ? Math.min(100, Math.max(0, parsed.saturation))
        : 22;
      const revealDelayMs = Number.isFinite(parsed.revealDelayMs)
        ? Math.min(500, Math.max(0, parsed.revealDelayMs))
        : 60;
      const hideDelayMs = Number.isFinite(parsed.hideDelayMs)
        ? Math.min(800, Math.max(80, parsed.hideDelayMs))
        : 220;
      const material = VALID_EFFECTS.includes(parsed.material) ? parsed.material : 'acrylic';
      const accentColor = /^#[0-9a-f]{6}$/i.test(parsed.accentColor || '') ? parsed.accentColor : '#006666';
      const enabledPlugins =
        parsed.enabledPlugins && typeof parsed.enabledPlugins === 'object' ? parsed.enabledPlugins : {};

      return {
        dockSide: parsed.dockSide === 'left' ? 'left' : 'right',
        alwaysOnTop: parsed.alwaysOnTop !== false,
        autoReveal: parsed.autoReveal !== false,
        pinnedOpen: Boolean(parsed.pinnedOpen),
        enabledPlugins,
        autostart: Boolean(parsed.autostart),
        startMinimized: parsed.startMinimized !== false,
        firstRunDone: Boolean(parsed.firstRunDone),
        justUpdatedVersion: String(parsed.justUpdatedVersion || ''),
        justUpdatedNotes: String(parsed.justUpdatedNotes || ''),
        material,
        accentColor,
        saturation,
        glassOpacity,
        settingsOpacity,
        revealDelayMs,
        hideDelayMs,
        width
      };
    } catch {
      return {
        dockSide: 'right',
        alwaysOnTop: true,
        autoReveal: true,
        pinnedOpen: false,
        enabledPlugins: {},
        autostart: false,
        startMinimized: true,
        firstRunDone: false,
        justUpdatedVersion: '',
        justUpdatedNotes: '',
        material: 'acrylic',
        accentColor: '#006666',
        saturation: 22,
        glassOpacity: 0.78,
        settingsOpacity: 0.88,
        revealDelayMs: 60,
        hideDelayMs: 220,
        width: 52
      };
    }
  }

  async saveConfig(partial) {
    const current = await this.getConfig();
    const next = { ...current, ...partial };
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(this.configPath, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  async getPluginSettings(pluginId, schema = []) {
    const safeId = String(pluginId || '').replace(/[^a-z0-9-_]/gi, '');
    const filePath = path.join(this.pluginSettingsDir, `${safeId}.json`);
    const defaults = {};
    for (const field of schema) {
      if (field && field.key) defaults[field.key] = field.default;
    }
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  }

  async savePluginSettings(pluginId, patch, schema = []) {
    const safeId = String(pluginId || '').replace(/[^a-z0-9-_]/gi, '');
    const filePath = path.join(this.pluginSettingsDir, `${safeId}.json`);
    const current = await this.getPluginSettings(safeId, schema);
    const next = { ...current, ...(patch || {}) };
    await fs.mkdir(this.pluginSettingsDir, { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  async getBookmarks() {
    try {
      const raw = await fs.readFile(this.bookmarksPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async saveBookmarks(items) {
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(this.bookmarksPath, JSON.stringify(items || [], null, 2), 'utf8');
    return items || [];
  }

  async addBookmark(itemInput) {
    const list = await this.getBookmarks();
    const item = {
      id: crypto.randomUUID(),
      type: itemInput.type || 'link',
      label: String(itemInput.label || '').trim(),
      target: String(itemInput.target || '').trim(),
      icon: String(itemInput.icon || ''),
      iconKey: String(itemInput.iconKey || ''),
      parentId: itemInput.parentId || null,
      collapsed: false
    };
    list.push(item);
    await this.saveBookmarks(list);
    return list;
  }

  async updateBookmark(id, patch) {
    const list = await this.getBookmarks();
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) return list;
    list[idx] = { ...list[idx], ...patch };
    await this.saveBookmarks(list);
    return list;
  }

  async deleteBookmark(id) {
    const list = await this.getBookmarks();
    const filtered = list.filter((x) => x.id !== id && x.parentId !== id);
    await this.saveBookmarks(filtered);
    return filtered;
  }
}

module.exports = { SidebarStorage };
