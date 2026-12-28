const fs = require('fs/promises');
const path = require('path');

const DEFAULT_REPO = 'niklas-schoeneberg/SchoenebergerBar';
const DEFAULT_BRANCH = 'main';

class PluginManager {
  constructor(dataRootDir, repo = DEFAULT_REPO, branch = DEFAULT_BRANCH) {
    this.dataRootDir = dataRootDir;
    this.pluginsDir = path.join(dataRootDir, 'plugins');
    this.cachePath = path.join(dataRootDir, 'plugins-cache.json');
    this.repo = repo;
    this.branch = branch;
  }

  async init() {
    await fs.mkdir(path.join(this.pluginsDir, 'Browser'), { recursive: true });
  }

  getRawBaseUrl() {
    return `https://raw.githubusercontent.com/${this.repo}/${this.branch}`;
  }

  async fetchGitHubCatalog() {
    const apiUrl = `https://api.github.com/repos/${this.repo}/contents/registry/plugins.json?ref=${encodeURIComponent(this.branch)}`;
    const rawUrl = `${this.getRawBaseUrl()}/registry/plugins.json?t=${Date.now()}`;
    try {
      let res = await fetch(apiUrl, {
        headers: {
          'User-Agent': 'SchoenebergerBar-App',
          Accept: 'application/vnd.github.raw+json',
          'Cache-Control': 'no-cache'
        },
        cache: 'no-store'
      });
      if (!res.ok) {
        res = await fetch(rawUrl, {
          headers: { 'User-Agent': 'SchoenebergerBar-App', 'Cache-Control': 'no-cache' },
          cache: 'no-store'
        });
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const catalog = await res.json();
      await fs.writeFile(this.cachePath, JSON.stringify(catalog, null, 2), 'utf8');
      return {
        source: 'github',
        categories: Array.isArray(catalog.categories) ? catalog.categories : ['Browser'],
        plugins: Array.isArray(catalog.plugins) ? catalog.plugins : [],
        error: null
      };
    } catch (err) {
      try {
        const cachedRaw = await fs.readFile(this.cachePath, 'utf8');
        const cached = JSON.parse(cachedRaw);
        return {
          source: 'cache',
          categories: Array.isArray(cached.categories) ? cached.categories : ['Browser'],
          plugins: Array.isArray(cached.plugins) ? cached.plugins : [],
          error: err.message
        };
      } catch {
        return { source: 'offline', categories: ['Browser'], plugins: [], error: err.message };
      }
    }
  }

  async listInstalledPlugins() {
    await fs.mkdir(this.pluginsDir, { recursive: true });
    const installed = [];
    const catEntries = await fs.readdir(this.pluginsDir, { withFileTypes: true });

    for (const catEntry of catEntries) {
      if (!catEntry.isDirectory()) continue;
      const catDir = path.join(this.pluginsDir, catEntry.name);
      const plugEntries = await fs.readdir(catDir, { withFileTypes: true });
      for (const plugEntry of plugEntries) {
        if (!plugEntry.isDirectory()) continue;
        const manifestPath = path.join(catDir, plugEntry.name, 'plugin.json');
        try {
          const raw = await fs.readFile(manifestPath, 'utf8');
          const manifest = JSON.parse(raw);
          installed.push({
            ...manifest,
            id: manifest.id || plugEntry.name,
            category: manifest.category || catEntry.name,
            installPath: path.join(catDir, plugEntry.name),
            extensionPath: manifest.extensionDir
              ? path.join(catDir, plugEntry.name, manifest.extensionDir)
              : null
          });
        } catch {
        }
      }
    }

    return installed;
  }

  async installPluginFromGitHub(pluginId) {
    const { plugins } = await this.fetchGitHubCatalog();
    const plug = plugins.find((p) => p.id === pluginId);
    if (!plug) throw new Error(`Plugin "${pluginId}" nicht im GitHub-Katalog gefunden.`);

    const category = String(plug.category || 'Browser').replace(/[^a-z0-9-_]/gi, '');
    const targetDir = path.join(this.pluginsDir, category, plug.id);
    await fs.mkdir(targetDir, { recursive: true });

    const files = Array.isArray(plug.files) ? plug.files : ['plugin.json'];
    const rawBase = `${this.getRawBaseUrl()}/${plug.githubPath}`;

    for (const relPath of files) {
      const apiFileUrl = `https://api.github.com/repos/${this.repo}/contents/${plug.githubPath}/${relPath}?ref=${encodeURIComponent(this.branch)}`;
      const fileUrl = `${rawBase}/${relPath}?t=${Date.now()}`;
      let res = await fetch(fileUrl, {
        headers: { 'User-Agent': 'SchoenebergerBar-App', 'Cache-Control': 'no-cache' },
        cache: 'no-store'
      });
      if (!res.ok) {
        res = await fetch(apiFileUrl, {
          headers: {
            'User-Agent': 'SchoenebergerBar-App',
            Accept: 'application/vnd.github.raw+json',
            'Cache-Control': 'no-cache'
          },
          cache: 'no-store'
        });
      }
      if (!res.ok) {
        throw new Error(`Fehler beim Laden von ${relPath}: HTTP ${res.status}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const destPath = path.join(targetDir, relPath);
      await fs.mkdir(path.dirname(destPath), { recursive: true });
      await fs.writeFile(destPath, buf);
    }

    return {
      ...plug,
      category,
      installPath: targetDir,
      extensionPath: plug.hasBrowserExtension ? path.join(targetDir, 'chrome-extension') : null
    };
  }

  async uninstallPlugin(pluginId, category = 'Browser') {
    const safeId = String(pluginId || '').replace(/[^a-z0-9-_]/gi, '');
    const safeCat = String(category || 'Browser').replace(/[^a-z0-9-_]/gi, '');
    if (!safeId) return false;
    const targetDir = path.join(this.pluginsDir, safeCat, safeId);
    await fs.rm(targetDir, { recursive: true, force: true });
    return true;
  }

  async getPluginOverview() {
    const [catalog, installed] = await Promise.all([
      this.fetchGitHubCatalog(),
      this.listInstalledPlugins()
    ]);

    const installedMap = new Map(installed.map((p) => [p.id, p]));
    const isNewer = (latest, current) => {
      const a = String(latest || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
      const b = String(current || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
      for (let i = 0; i < 3; i++) {
        if ((a[i] || 0) > (b[i] || 0)) return true;
        if ((a[i] || 0) < (b[i] || 0)) return false;
      }
      return false;
    };
    const installedList = installed.map((inst) => {
      const remote = catalog.plugins.find((c) => c.id === inst.id);
      return {
        ...inst,
        latestVersion: remote?.version || inst.version,
        releaseNotes: remote?.releaseNotes || '',
        updateAvailable: Boolean(remote && isNewer(remote.version, inst.version))
      };
    });

    const installableList = catalog.plugins.filter((p) => !installedMap.has(p.id));

    return {
      source: catalog.source,
      error: catalog.error,
      categories: catalog.categories,
      installed: installedList,
      installable: installableList
    };
  }
}

module.exports = { PluginManager, DEFAULT_REPO };
