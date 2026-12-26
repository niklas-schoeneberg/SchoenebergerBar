const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const VALID_MODES = ['Privat', 'Arbeit'];

class CommentStorage {
  constructor(baseDir) {
    this.dataDir = baseDir;
  }

  async init() {
    for (const mode of VALID_MODES) {
      await fs.mkdir(path.join(this.dataDir, mode), { recursive: true });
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

  getSiteDir(mode, siteFolder) {
    return path.join(this.dataDir, this.normalizeMode(mode), this.sanitizeSiteFolder(siteFolder));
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
        sites.push({ folder: entry.name, site: entry.name, origin: '', count: 0, openCount: 0, updatedAt: null });
      }
    }

    return sites.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  async loadSiteData(mode, siteOrUrl) {
    const safeMode = this.normalizeMode(mode);
    const siteFolder = this.sanitizeSiteFolder(siteOrUrl);
    const filePath = path.join(this.getSiteDir(safeMode, siteFolder), 'comments.json');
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
      return { mode: safeMode, siteFolder, site: siteFolder, origin: '', updatedAt: null, comments: [] };
    }
  }

  async saveSiteData(mode, siteFolder, data) {
    const safeMode = this.normalizeMode(mode);
    const siteDir = this.getSiteDir(safeMode, siteFolder);
    await fs.mkdir(siteDir, { recursive: true });
    const payload = {
      mode: safeMode,
      site: data.site || siteFolder,
      origin: data.origin || '',
      updatedAt: new Date().toISOString(),
      comments: data.comments || []
    };
    await fs.writeFile(path.join(siteDir, 'comments.json'), JSON.stringify(payload, null, 2), 'utf8');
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
    existing.comments[idx] = {
      ...existing.comments[idx],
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
    existing.comments = existing.comments.filter((c) => c.id !== commentId);
    return this.saveSiteData(safeMode, siteFolder, existing);
  }
}

module.exports = { CommentStorage };
