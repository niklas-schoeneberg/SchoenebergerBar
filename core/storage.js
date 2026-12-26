const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const VALID_MODES = ['Privat', 'Arbeit'];
const VALID_EFFECTS = ['solid', 'transparent', 'acrylic', 'glass'];

class SidebarStorage {
  constructor(appRootDir) {
    this.appRootDir = appRootDir;
    this.dataDir = path.join(appRootDir, 'data');
    this.configPath = path.join(this.dataDir, 'config.json');
    this.bookmarksPath = path.join(this.dataDir, 'bookmarks.json');
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    for (const mode of VALID_MODES) {
      await fs.mkdir(path.join(this.dataDir, mode), { recursive: true });
    }
    try {
      await fs.access(this.configPath);
    } catch {
      await this.saveConfig({
        mode: 'Arbeit',
        dockSide: 'right',
        alwaysOnTop: true,
        autoReveal: true,
        pinnedOpen: false,
        commentModuleEnabled: false,
        commentTrigger: 'maximized-browser',
        autostart: false,
        startMinimized: true,
        firstRunDone: false,
        material: 'acrylic',
        accentColor: '#006666',
        saturation: 165,
        glassOpacity: 0.18,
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

  normalizeMode(mode) {
    return VALID_MODES.includes(mode) ? mode : 'Arbeit';
  }

  sanitizeSiteFolder(urlOrHost) {
    if (!urlOrHost) return 'unknown-site';
    let host = urlOrHost;
    try {
      if (urlOrHost.includes('://')) {
        const parsed = new URL(urlOrHost);
        host = parsed.host || parsed.pathname || 'local-file';
      }
    } catch {
    }
    const cleaned = host
      .toLowerCase()
      .replace(/:/g, '_')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 100);
    return cleaned || 'unknown-site';
  }

  async getConfig() {
    try {
      const raw = await fs.readFile(this.configPath, 'utf8');
      const parsed = JSON.parse(raw);
      const rawWidth = Number.isFinite(parsed.width) ? parsed.width : 52;
      const width = Math.min(110, Math.max(48, rawWidth));
      const rawOpacity = Number.isFinite(parsed.glassOpacity) ? parsed.glassOpacity : 0.18;
      const glassOpacity = Math.min(0.85, Math.max(0.05, rawOpacity));
      const rawSettingsOpacity = Number.isFinite(parsed.settingsOpacity) ? parsed.settingsOpacity : 0.88;
      const settingsOpacity = Math.min(0.98, Math.max(0.2, rawSettingsOpacity));
      const saturation = Number.isFinite(parsed.saturation)
        ? Math.min(200, Math.max(0, parsed.saturation))
        : 140;
      const revealDelayMs = Number.isFinite(parsed.revealDelayMs)
        ? Math.min(500, Math.max(0, parsed.revealDelayMs))
        : 60;
      const hideDelayMs = Number.isFinite(parsed.hideDelayMs)
        ? Math.min(800, Math.max(80, parsed.hideDelayMs))
        : 220;
      const material = VALID_EFFECTS.includes(parsed.material) ? parsed.material : 'acrylic';
      const accentColor = /^#[0-9a-f]{6}$/i.test(parsed.accentColor || '') ? parsed.accentColor : '#006666';

      return {
        mode: this.normalizeMode(parsed.mode),
        dockSide: parsed.dockSide === 'left' ? 'left' : 'right',
        alwaysOnTop: parsed.alwaysOnTop !== false,
        autoReveal: parsed.autoReveal !== false,
        pinnedOpen: Boolean(parsed.pinnedOpen),
        commentModuleEnabled: Boolean(parsed.commentModuleEnabled),
        commentTrigger: parsed.commentTrigger === 'any-browser' ? 'any-browser' : 'maximized-browser',
        autostart: Boolean(parsed.autostart),
        startMinimized: parsed.startMinimized !== false,
        firstRunDone: Boolean(parsed.firstRunDone),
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
        mode: 'Arbeit',
        dockSide: 'right',
        alwaysOnTop: true,
        autoReveal: true,
        pinnedOpen: false,
        commentModuleEnabled: false,
        commentTrigger: 'maximized-browser',
        autostart: false,
        startMinimized: true,
        firstRunDone: false,
        material: 'acrylic',
        accentColor: '#006666',
        saturation: 165,
        glassOpacity: 0.18,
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
    next.mode = this.normalizeMode(next.mode);
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(this.configPath, JSON.stringify(next, null, 2), 'utf8');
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

  getSiteDir(mode, siteFolder) {
    const safeMode = this.normalizeMode(mode);
    const safeSite = this.sanitizeSiteFolder(siteFolder);
    return path.join(this.dataDir, safeMode, safeSite);
  }

  getCommentsFilePath(mode, siteFolder) {
    return path.join(this.getSiteDir(mode, siteFolder), 'comments.json');
  }

  async listSites(mode) {
    const safeMode = this.normalizeMode(mode);
    const modeDir = path.join(this.dataDir, safeMode);
    await fs.mkdir(modeDir, { recursive: true });
    const entries = await fs.readdir(modeDir, { withFileTypes: true });
    const sites = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const filePath = path.join(modeDir, entry.name, 'comments.json');
      try {
        const raw = await fs.readFile(filePath, 'utf8');
        const data = JSON.parse(raw);
        const comments = Array.isArray(data.comments) ? data.comments : [];
        sites.push({
          folder: entry.name,
          site: data.site || entry.name,
          origin: data.origin || '',
          count: comments.length,
          openCount: comments.filter((c) => !c.resolved).length,
          updatedAt: data.updatedAt || null
        });
      } catch {
        sites.push({
          folder: entry.name,
          site: entry.name,
          origin: '',
          count: 0,
          openCount: 0,
          updatedAt: null
        });
      }
    }

    return sites.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  async loadSiteData(mode, siteOrUrl) {
    const safeMode = this.normalizeMode(mode);
    const siteFolder = this.sanitizeSiteFolder(siteOrUrl);
    const filePath = this.getCommentsFilePath(safeMode, siteFolder);

    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        mode: safeMode,
        siteFolder,
        site: parsed.site || siteFolder,
        origin: parsed.origin || '',
        updatedAt: parsed.updatedAt || null,
        comments: Array.isArray(parsed.comments) ? parsed.comments : []
      };
    } catch {
      return {
        mode: safeMode,
        siteFolder,
        site: siteFolder,
        origin: '',
        updatedAt: null,
        comments: []
      };
    }
  }

  async saveSiteData(mode, siteFolder, data) {
    const safeMode = this.normalizeMode(mode);
    const siteDir = this.getSiteDir(safeMode, siteFolder);
    await fs.mkdir(siteDir, { recursive: true });
    const filePath = path.join(siteDir, 'comments.json');
    const payload = {
      mode: safeMode,
      site: data.site || siteFolder,
      origin: data.origin || '',
      updatedAt: new Date().toISOString(),
      comments: data.comments || []
    };
    await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { ...payload, siteFolder };
  }

  async addComment(mode, url, commentInput) {
    const safeMode = this.normalizeMode(mode);
    const siteFolder = this.sanitizeSiteFolder(url);
    const existing = await this.loadSiteData(safeMode, siteFolder);

    let origin = existing.origin;
    let pathname = '/';
    try {
      const parsed = new URL(url);
      origin = parsed.origin;
      pathname = parsed.pathname + parsed.search;
    } catch {
    }

    const now = new Date().toISOString();
    const comment = {
      id: commentInput.id || crypto.randomUUID(),
      url: url || '',
      pathname,
      text: String(commentInput.text || '').trim(),
      resolved: false,
      createdAt: now,
      updatedAt: now,
      viewportAtCreation: commentInput.viewportAtCreation || { preset: 'desktop', width: 0, height: 0 },
      element: commentInput.element || {}
    };

    existing.origin = origin;
    existing.site = siteFolder;
    existing.comments.unshift(comment);

    const saved = await this.saveSiteData(safeMode, siteFolder, existing);
    return { comment, siteData: saved };
  }

  async updateComment(mode, siteOrUrl, commentId, patch) {
    const safeMode = this.normalizeMode(mode);
    const siteFolder = this.sanitizeSiteFolder(siteOrUrl);
    const existing = await this.loadSiteData(safeMode, siteFolder);
    const idx = existing.comments.findIndex((c) => c.id === commentId);
    if (idx === -1) return null;

    const current = existing.comments[idx];
    existing.comments[idx] = {
      ...current,
      ...(typeof patch.text === 'string' ? { text: patch.text.trim() } : {}),
      ...(typeof patch.resolved === 'boolean' ? { resolved: patch.resolved } : {}),
      updatedAt: new Date().toISOString()
    };

    return this.saveSiteData(safeMode, siteFolder, existing);
  }

  async deleteComment(mode, siteOrUrl, commentId) {
    const safeMode = this.normalizeMode(mode);
    const siteFolder = this.sanitizeSiteFolder(siteOrUrl);
    const existing = await this.loadSiteData(safeMode, siteFolder);
    const nextComments = existing.comments.filter((c) => c.id !== commentId);
    existing.comments = nextComments;
    return this.saveSiteData(safeMode, siteFolder, existing);
  }
}

module.exports = { SidebarStorage, VALID_MODES };
