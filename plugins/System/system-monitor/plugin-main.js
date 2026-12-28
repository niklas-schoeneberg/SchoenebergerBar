const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

function readCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const t of Object.values(cpu.times)) total += t;
    idle += cpu.times.idle;
  }
  return { idle, total, cores: cpus.length };
}

function querySlowWindowsInfo() {
  return new Promise((resolve) => {
    const ps = `
$disks = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null -and $_.Free -ne $null } | ForEach-Object {
  $tot = $_.Used + $_.Free
  if ($tot -gt 0) {
    [PSCustomObject]@{ name = $_.Name + ":"; usedGb = [math]::Round($_.Used / 1GB, 1); totalGb = [math]::Round($tot / 1GB, 1); pct = [math]::Round(($_.Used / $tot) * 100) }
  }
}
$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus
[PSCustomObject]@{ disks = @($disks); battery = $bat } | ConvertTo-Json -Compress -Depth 3
`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) {
        resolve({ disks: [], battery: null });
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve({
          disks: Array.isArray(parsed.disks) ? parsed.disks : [],
          battery: parsed.battery || null
        });
      } catch {
        resolve({ disks: [], battery: null });
      }
    });
  });
}

async function activate(ctx) {
  await fs.mkdir(ctx.dataDir, { recursive: true });
  const statePath = path.join(ctx.dataDir, 'monitor-widgets.json');

  let designerWin = null;
  const widgetWindows = new Map();
  let prevCpu = readCpuTimes();
  let cachedSlow = { disks: [], battery: null };
  let lastSlowAt = 0;

  let widgetConfigs = {
    'cpu-ram': { id: 'cpu-ram', variant: 'cpu-ram', color: '#006666', style: 'glass', x: null, y: null, visible: false },
    'disk-net': { id: 'disk-net', variant: 'disk-net', color: '#006666', style: 'glass', x: null, y: null, visible: false },
    battery: { id: 'battery', variant: 'battery', color: '#006666', style: 'glass', x: null, y: null, visible: false },
    dashboard: { id: 'dashboard', variant: 'dashboard', color: '#006666', style: 'glass', x: null, y: null, visible: false }
  };

  async function loadConfigs() {
    try {
      const raw = await fs.readFile(statePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        widgetConfigs = { ...widgetConfigs, ...parsed };
      }
    } catch {
    }
  }

  async function saveConfigs() {
    await fs.mkdir(ctx.dataDir, { recursive: true });
    await fs.writeFile(statePath, JSON.stringify(widgetConfigs, null, 2), 'utf8');
  }

  async function collectMetrics() {
    const curCpu = readCpuTimes();
    const idleDiff = curCpu.idle - prevCpu.idle;
    const totalDiff = curCpu.total - prevCpu.total;
    prevCpu = curCpu;
    const cpuPct = totalDiff > 0 ? Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100))) : 0;

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const ramPct = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;

    const nets = os.networkInterfaces();
    let localIp = 'Offline';
    for (const entries of Object.values(nets)) {
      for (const n of entries || []) {
        if (n.family === 'IPv4' && !n.internal) {
          localIp = n.address;
          break;
        }
      }
      if (localIp !== 'Offline') break;
    }

    if (Date.now() - lastSlowAt > 10000) {
      lastSlowAt = Date.now();
      cachedSlow = await querySlowWindowsInfo();
    }

    return {
      cpuPct,
      cores: curCpu.cores,
      ramPct,
      ramUsedGb: (usedMem / 1073741824).toFixed(1),
      ramTotalGb: (totalMem / 1073741824).toFixed(1),
      uptimeHours: Math.floor(os.uptime() / 3600),
      localIp,
      disks: cachedSlow.disks,
      battery: cachedSlow.battery
    };
  }

  async function openDesigner() {
    if (designerWin && !designerWin.isDestroyed()) {
      designerWin.focus();
      return;
    }
    designerWin = new ctx.BrowserWindow({
      width: 480,
      height: 460,
      center: true,
      frame: false,
      transparent: false,
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      alwaysOnTop: true,
      resizable: false,
      hasShadow: true,
      title: 'System-Monitor · Design',
      webPreferences: {
        preload: path.join(ctx.pluginDir, 'plugin-preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    designerWin.on('closed', () => {
      designerWin = null;
    });
    await designerWin.loadFile(path.join(ctx.pluginDir, 'designer.html'));
  }

  async function openWidget(cfg) {
    const existing = widgetWindows.get(cfg.id);
    if (existing && !existing.isDestroyed()) {
      existing.webContents.send('monitor:config', cfg);
      existing.showInactive();
      return;
    }

    const settings = await ctx.getSettings();
    const dims = cfg.variant === 'dashboard' ? { w: 260, h: 190 } : { w: 240, h: 118 };

    const win = new ctx.BrowserWindow({
      width: dims.w,
      height: dims.h,
      ...(Number.isFinite(cfg.x) && Number.isFinite(cfg.y) ? { x: cfg.x, y: cfg.y } : { center: true }),
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: settings.alwaysOnTop !== false,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      webPreferences: {
        preload: path.join(ctx.pluginDir, 'plugin-preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    win.on('moved', async () => {
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      if (widgetConfigs[cfg.id]) {
        widgetConfigs[cfg.id].x = x;
        widgetConfigs[cfg.id].y = y;
        await saveConfigs();
      }
    });

    win.on('closed', () => {
      widgetWindows.delete(cfg.id);
    });

    widgetWindows.set(cfg.id, win);
    await win.loadFile(path.join(ctx.pluginDir, 'widget.html'));
    win.webContents.send('monitor:config', cfg);
  }

  function closeWidget(id) {
    const win = widgetWindows.get(id);
    if (win && !win.isDestroyed()) {
      win.close();
    }
    widgetWindows.delete(id);
  }

  await loadConfigs();
  for (const cfg of Object.values(widgetConfigs)) {
    if (cfg.visible) {
      await openWidget(cfg);
    }
  }

  ctx.setStatus({ badge: 'Aktiv', text: 'System-Monitor bereit', ok: true });

  ctx.registerIpc('get-metrics', async () => collectMetrics());

  ctx.registerIpc('get-designer-state', async () => ({
    configs: widgetConfigs
  }));

  ctx.registerIpc('apply-design', async (_e, payload) => {
    const id = payload?.variant || 'cpu-ram';
    const cur = widgetConfigs[id] || { id, variant: id, x: null, y: null };
    cur.variant = id;
    cur.color = payload?.color || '#006666';
    cur.style = payload?.style || 'glass';
    cur.visible = true;
    widgetConfigs[id] = cur;
    await saveConfigs();
    await openWidget(cur);
    if (designerWin && !designerWin.isDestroyed()) {
      designerWin.close();
    }
    return { ok: true, config: cur };
  });

  ctx.registerIpc('close-designer', () => {
    if (designerWin && !designerWin.isDestroyed()) {
      designerWin.close();
    }
  });

  ctx.registerIpc('close-widget', async (_e, id) => {
    if (widgetConfigs[id]) {
      widgetConfigs[id].visible = false;
      await saveConfigs();
    }
    closeWidget(id);
    return true;
  });

  ctx.registerIpc('run-element', async (_e, elementId) => {
    if (elementId === 'system-designer') {
      await openDesigner();
      return { ok: true };
    }
    if (widgetConfigs[elementId]) {
      const cfg = widgetConfigs[elementId];
      if (widgetWindows.has(cfg.id)) {
        cfg.visible = false;
        await saveConfigs();
        closeWidget(cfg.id);
      } else {
        cfg.visible = true;
        await saveConfigs();
        await openWidget(cfg);
      }
      return { ok: true };
    }
    return { ok: false };
  });

  return {
    onSettingsChanged: async (next) => {
      for (const win of widgetWindows.values()) {
        if (!win.isDestroyed()) {
          win.setAlwaysOnTop(next.alwaysOnTop !== false);
        }
      }
    },
    deactivate: async () => {
      if (designerWin && !designerWin.isDestroyed()) designerWin.close();
      for (const win of widgetWindows.values()) {
        if (!win.isDestroyed()) win.close();
      }
      widgetWindows.clear();
    }
  };
}

module.exports = { activate };
