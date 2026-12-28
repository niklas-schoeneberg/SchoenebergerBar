const fs = require('fs/promises');
const path = require('path');

function getIsoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

async function activate(ctx) {
  await fs.mkdir(ctx.dataDir, { recursive: true });
  const statePath = path.join(ctx.dataDir, 'clock-widgets.json');

  let designerWin = null;
  const widgetWindows = new Map();
  let sidebarShowSeconds = true;
  let sidebarShowWeek = false;
  let tickTimer = null;

  let widgetConfigs = [
    {
      id: 'default-clock',
      variant: 'time-seconds',
      color: '#006666',
      style: 'glass',
      x: null,
      y: null,
      visible: false
    }
  ];

  async function loadConfigs() {
    try {
      const raw = await fs.readFile(statePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        widgetConfigs = parsed;
      }
    } catch {
    }
  }

  async function saveConfigs() {
    await fs.mkdir(ctx.dataDir, { recursive: true });
    await fs.writeFile(statePath, JSON.stringify(widgetConfigs, null, 2), 'utf8');
  }

  function pushSidebarDisplays() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const weekday = now.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');

    ctx.setElementDisplay('sidebar-time', {
      text: `${hh}:${mm}`,
      subText: sidebarShowSeconds ? ss : '',
      title: `Uhrzeit: ${hh}:${mm}:${ss} (Klick: Sekunden ein/aus)`
    });

    ctx.setElementDisplay('sidebar-date', {
      text: `${dd}.${mo}.`,
      subText: sidebarShowWeek ? `KW ${getIsoWeek(now)}` : weekday,
      title: `${now.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} · KW ${getIsoWeek(now)}`
    });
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
      title: 'Uhrzeit (Widget) · Design',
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
      existing.webContents.send('clock:config', cfg);
      existing.showInactive();
      return;
    }

    const settings = await ctx.getSettings();
    const dims = cfg.style === 'minimal' ? { w: 200, h: 78 } : cfg.style === 'compact' ? { w: 190, h: 70 } : { w: 230, h: 96 };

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
      const target = widgetConfigs.find((c) => c.id === cfg.id);
      if (target) {
        target.x = x;
        target.y = y;
        await saveConfigs();
      }
    });

    win.on('closed', () => {
      widgetWindows.delete(cfg.id);
    });

    widgetWindows.set(cfg.id, win);
    await win.loadFile(path.join(ctx.pluginDir, 'widget.html'));
    win.webContents.send('clock:config', cfg);
  }

  function closeWidget(id) {
    const win = widgetWindows.get(id);
    if (win && !win.isDestroyed()) {
      win.close();
    }
    widgetWindows.delete(id);
  }

  await loadConfigs();
  for (const cfg of widgetConfigs) {
    if (cfg.visible) {
      await openWidget(cfg);
    }
  }

  pushSidebarDisplays();
  tickTimer = setInterval(pushSidebarDisplays, 1000);

  ctx.setStatus({ badge: 'Aktiv', text: 'Uhrzeit & Datum bereit', ok: true });

  ctx.registerIpc('get-designer-state', async () => ({
    configs: widgetConfigs
  }));

  ctx.registerIpc('apply-design', async (_e, payload) => {
    const cfg = widgetConfigs[0] || { id: 'default-clock' };
    cfg.variant = payload?.variant || 'time-seconds';
    cfg.color = payload?.color || '#006666';
    cfg.style = payload?.style || 'glass';
    cfg.visible = true;
    widgetConfigs[0] = cfg;
    await saveConfigs();
    await openWidget(cfg);
    if (designerWin && !designerWin.isDestroyed()) {
      designerWin.close();
    }
    return { ok: true, config: cfg };
  });

  ctx.registerIpc('close-designer', () => {
    if (designerWin && !designerWin.isDestroyed()) {
      designerWin.close();
    }
  });

  ctx.registerIpc('close-widget', async (_e, id) => {
    const target = widgetConfigs.find((c) => c.id === (id || 'default-clock'));
    if (target) {
      target.visible = false;
      await saveConfigs();
    }
    closeWidget(id || 'default-clock');
    return true;
  });

  ctx.registerIpc('run-element', async (_e, elementId) => {
    if (elementId === 'sidebar-time') {
      sidebarShowSeconds = !sidebarShowSeconds;
      pushSidebarDisplays();
      return { ok: true };
    }
    if (elementId === 'sidebar-date') {
      sidebarShowWeek = !sidebarShowWeek;
      pushSidebarDisplays();
      return { ok: true };
    }
    if (elementId === 'clock-designer') {
      await openDesigner();
      return { ok: true };
    }
    if (elementId === 'clock-widget') {
      const cfg = widgetConfigs[0];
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
      if (tickTimer) clearInterval(tickTimer);
      if (designerWin && !designerWin.isDestroyed()) designerWin.close();
      for (const win of widgetWindows.values()) {
        if (!win.isDestroyed()) win.close();
      }
      widgetWindows.clear();
    }
  };
}

module.exports = { activate };
