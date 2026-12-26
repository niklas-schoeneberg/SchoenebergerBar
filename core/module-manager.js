const fs = require('fs/promises');
const path = require('path');

const DEFAULT_REPO = 'niklas-schoeneberg/SchoeneBar';
const DEFAULT_BRANCH = 'main';

class ModuleManager {
  constructor(dataRootDir, repo = DEFAULT_REPO, branch = DEFAULT_BRANCH) {
    this.dataRootDir = dataRootDir;
    this.modulesDir = path.join(dataRootDir, 'modules');
    this.cachePath = path.join(dataRootDir, 'registry-cache.json');
    this.repo = repo;
    this.branch = branch;
  }

  async init() {
    await fs.mkdir(this.modulesDir, { recursive: true });
  }

  getRawBaseUrl() {
    return `https://raw.githubusercontent.com/${this.repo}/${this.branch}`;
  }

  async fetchGitHubCatalog() {
    const url = `${this.getRawBaseUrl()}/registry/modules.json?t=${Date.now()}`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'SchoeneBar-App' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const catalog = await res.json();
      await fs.writeFile(this.cachePath, JSON.stringify(catalog, null, 2), 'utf8');
      return { source: 'github', modules: Array.isArray(catalog.modules) ? catalog.modules : [], error: null };
    } catch (err) {
      try {
        const cachedRaw = await fs.readFile(this.cachePath, 'utf8');
        const cached = JSON.parse(cachedRaw);
        return {
          source: 'cache',
          modules: Array.isArray(cached.modules) ? cached.modules : [],
          error: err.message
        };
      } catch {
        return { source: 'offline', modules: [], error: err.message };
      }
    }
  }

  async listInstalledModules() {
    await fs.mkdir(this.modulesDir, { recursive: true });
    const entries = await fs.readdir(this.modulesDir, { withFileTypes: true });
    const installed = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(this.modulesDir, entry.name, 'module.json');
      try {
        const raw = await fs.readFile(manifestPath, 'utf8');
        const manifest = JSON.parse(raw);
        installed.push({
          ...manifest,
          id: manifest.id || entry.name,
          installPath: path.join(this.modulesDir, entry.name),
          extensionPath: manifest.extensionDir
            ? path.join(this.modulesDir, entry.name, manifest.extensionDir)
            : null
        });
      } catch {
        // Ignore incomplete folder
      }
    }

    return installed;
  }

  async installModuleFromGitHub(moduleId) {
    const { modules } = await this.fetchGitHubCatalog();
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) throw new Error(`Modul "${moduleId}" nicht im GitHub-Katalog gefunden.`);

    const targetDir = path.join(this.modulesDir, mod.id);
    await fs.mkdir(targetDir, { recursive: true });

    const files = Array.isArray(mod.files) ? mod.files : ['module.json'];
    const rawBase = `${this.getRawBaseUrl()}/${mod.githubPath}`;

    for (const relPath of files) {
      const fileUrl = `${rawBase}/${relPath}`;
      const res = await fetch(fileUrl, { headers: { 'User-Agent': 'SchoeneBar-App' } });
      if (!res.ok) {
        throw new Error(`Fehler beim Laden von ${relPath}: HTTP ${res.status}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const destPath = path.join(targetDir, relPath);
      await fs.mkdir(path.dirname(destPath), { recursive: true });
      await fs.writeFile(destPath, buf);
    }

    return {
      ...mod,
      installPath: targetDir,
      extensionPath: mod.hasBrowserExtension ? path.join(targetDir, 'chrome-extension') : null
    };
  }

  async uninstallModule(moduleId) {
    const safeId = String(moduleId || '').replace(/[^a-z0-9-_]/gi, '');
    if (!safeId) return false;
    const targetDir = path.join(this.modulesDir, safeId);
    await fs.rm(targetDir, { recursive: true, force: true });
    return true;
  }

  async getModuleOverview() {
    const [catalog, installed] = await Promise.all([
      this.fetchGitHubCatalog(),
      this.listInstalledModules()
    ]);

    const installedMap = new Map(installed.map((m) => [m.id, m]));
    const installedList = installed.map((inst) => {
      const remote = catalog.modules.find((c) => c.id === inst.id);
      return {
        ...inst,
        latestVersion: remote?.version || inst.version,
        updateAvailable: Boolean(remote && remote.version !== inst.version)
      };
    });

    const installableList = catalog.modules.filter((m) => !installedMap.has(m.id));

    return {
      source: catalog.source,
      error: catalog.error,
      installed: installedList,
      installable: installableList
    };
  }
}

module.exports = { ModuleManager, DEFAULT_REPO };
