const { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, dialog, clipboard } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const Module = require('module');
const BOOT_DATA_DIR = app.isPackaged ? app.getPath('userData') : __dirname;

function ensureAppNodeModulesPath() {
  const candidates = [path.join(__dirname, 'node_modules')];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'app.asar', 'node_modules'));
    candidates.push(path.join(process.resourcesPath, 'app', 'node_modules'));
  }
  for (const p of candidates) {
    if (fs.existsSync(p) && !Module.globalPaths.includes(p)) {
      Module.globalPaths.push(p);
    }
  }
}

ensureAppNodeModulesPath();

try {
  const staleOverride = path.join(BOOT_DATA_DIR, 'core-update');
  if (fs.existsSync(staleOverride)) {
    fs.rmSync(staleOverride, { recursive: true, force: true });
  }
} catch {
}

const { SidebarStorage } = require('./storage');
const { PluginManager } = require('./plugin-manager');
const { PluginHost } = require('./plugin-host');

const APP_INSTALL_DIR = __dirname;
const DATA_ROOT_DIR = BOOT_DATA_DIR;

function getCurrentAppVersion() {
  return app.getVersion();
}

let mainWindow = null;
let settingsWindow = null;
let updateWindow = null;
let tray = null;
let storage = null;
let pluginManager = null;
let pluginHost = null;
let pendingUpdateInfo = null;
let downloadedInstallerPath = null;
let isQuitting = false;
let isAnimating = false;
let isSidebarVisible = false;
let cursorPollTimer = null;
let fgWatcher = null;
let lastHideAt = 0;

const runtimeState = {
  dockSide: 'right',
  alwaysOnTop: true,
  autoReveal: true,
  pinnedOpen: false,
  enabledPlugins: {},
  autostart: false,
  startMinimized: true,
  material: 'acrylic',
  accentColor: '#006666',
  saturation: 22,
  glassOpacity: 0.78,
  settingsOpacity: 0.88,
  revealDelayMs: 60,
  hideDelayMs: 220,
  activePluginSurface: null,
  width: 52,
  appVersion: getCurrentAppVersion(),
  currentReleaseNotes: '',
  justUpdatedVersion: '',
  justUpdatedNotes: '',
  pendingSettingsTab: '',
  pendingFocusPluginId: '',
  pluginUpdates: [],
  installedPlugins: [],
  pluginStatuses: {},
  bookmarks: []
};

function startForegroundWatcher() {
  const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FgWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
  [StructLayout(LayoutKind.Sequential)]
  public struct AccentPolicy {
    public int AccentState;
    public int AccentFlags;
    public uint GradientColor;
    public int AnimationId;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct WindowCompositionAttributeData {
    public int Attribute;
    public IntPtr Data;
    public int SizeOfData;
  }
  [DllImport("user32.dll")] public static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WindowCompositionAttributeData data);
  public static void SetBlur(long hwndVal, int state, uint gradientColor) {
    IntPtr hwnd = new IntPtr(hwndVal);
    AccentPolicy accent = new AccentPolicy();
    accent.AccentState = state;
    accent.AccentFlags = 2;
    accent.GradientColor = gradientColor;
    int size = Marshal.SizeOf(accent);
    IntPtr ptr = Marshal.AllocHGlobal(size);
    Marshal.StructureToPtr(accent, ptr, false);
    WindowCompositionAttributeData data = new WindowCompositionAttributeData();
    data.Attribute = 19;
    data.SizeOfData = size;
    data.Data = ptr;
    SetWindowCompositionAttribute(hwnd, ref data);
    Marshal.FreeHGlobal(ptr);
  }
}
"@
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line.StartsWith("b|")) {
    try {
      $parts = $line.Split("|")
      $hwndVal = [int64]$parts[1]
      $st = [int]$parts[2]
      $grad = [uint32]$parts[3]
      [FgWin]::SetBlur($hwndVal, $st, $grad)
    } catch {}
    continue
  }
  try {
    $hwnd = [FgWin]::GetForegroundWindow()
    $pidOut = [uint32]0
    [void][FgWin]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
    $zoomed = [FgWin]::IsZoomed($hwnd)
    $proc = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
    if ($proc) {
      $z = if ($zoomed) { "1" } else { "0" }
      [Console]::Out.WriteLine(($proc.ProcessName.ToLower()) + "|" + $z)
    } else {
      [Console]::Out.WriteLine("|0")
    }
  } catch {
    [Console]::Out.WriteLine("|0")
  }
}
`;
  fgWatcher = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true
  });
}

function getHwndLong(win) {
  if (!win || win.isDestroyed()) return '0';
  const buf = win.getNativeWindowHandle();
  if (buf.length >= 8) return buf.readBigInt64LE(0).toString();
  return String(buf.readInt32LE(0));
}

function applyWindowBackdrop(win) {
  if (!win || win.isDestroyed()) return;
  if (!fgWatcher || fgWatcher.killed || !fgWatcher.stdin.writable) return;
  const hwndStr = getHwndLong(win);
  if (hwndStr !== '0') {
    fgWatcher.stdin.write(`b|${hwndStr}|0|0\n`);
  }
}

function getForegroundWindowInfo() {
  return new Promise((resolve) => {
    if (!fgWatcher || fgWatcher.killed || !fgWatcher.stdin.writable) {
      resolve({ processName: '', isMaximized: false });
      return;
    }
    const timer = setTimeout(() => {
      fgWatcher.stdout.removeListener('data', onData);
      resolve({ processName: '', isMaximized: false });
    }, 150);

    const onData = (chunk) => {
      clearTimeout(timer);
      const raw = chunk.toString('utf8').trim();
      const [processName = '', zoomed = '0'] = raw.split('|');
      resolve({ processName, isMaximized: zoomed === '1' });
    };

    fgWatcher.stdout.once('data', onData);
    fgWatcher.stdin.write('q\n');
  });
}

function getTargetWorkArea() {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  return display.workArea;
}

function mapBackgroundMaterial(effect) {
  if (effect === 'acrylic' || effect === 'glass') return 'acrylic';
  return 'none';
}

function animateSidebar(show) {
  if (!mainWindow || mainWindow.isDestroyed() || isAnimating) return;
  const workArea = getTargetWorkArea();
  const width = runtimeState.width || 52;
  const isLeft = runtimeState.dockSide === 'left';
  const leftEdge = workArea.x;
  const rightEdge = workArea.x + workArea.width;

  isAnimating = true;
  const steps = 8;
  const duration = 110;
  const stepMs = Math.floor(duration / steps);
  let step = 0;

  if (show) {
    isSidebarVisible = true;
    const startX = isLeft ? leftEdge - width + 2 : rightEdge - 2;
    mainWindow.setBounds({ x: startX, y: workArea.y, width, height: workArea.height });
    mainWindow.showInactive();
  }

  const timer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      clearInterval(timer);
      isAnimating = false;
      return;
    }
    step++;
    const t = step / steps;
    const eased = 1 - Math.pow(1 - t, 3);
    const visiblePx = show
      ? Math.max(2, Math.round(width * eased))
      : Math.max(2, Math.round(width * (1 - eased)));

    const x = isLeft ? leftEdge - width + visiblePx : rightEdge - visiblePx;
    mainWindow.setBounds({ x, y: workArea.y, width, height: workArea.height });

    if (step >= steps) {
      clearInterval(timer);
      isAnimating = false;
      if (!show) {
        isSidebarVisible = false;
        lastHideAt = Date.now();
        mainWindow.hide();
      } else {
        const finalX = isLeft ? leftEdge : rightEdge - width;
        mainWindow.setBounds({ x: finalX, y: workArea.y, width, height: workArea.height });
      }
    }
  }, stepMs);
}

function showSidebar() {
  if (!mainWindow || mainWindow.isDestroyed() || isSidebarVisible) return;
  animateSidebar(true);
}

function hideSidebar() {
  if (!mainWindow || mainWindow.isDestroyed() || !isSidebarVisible) return;
  animateSidebar(false);
}

function toggleSidebar() {
  if (isSidebarVisible) hideSidebar();
  else showSidebar();
}

function startEdgeHoverPolling() {
  if (cursorPollTimer) clearInterval(cursorPollTimer);
  let checkingFg = false;
  let edgeEnterAt = 0;
  let outsideAt = 0;

  cursorPollTimer = setInterval(async () => {
    if (!mainWindow || mainWindow.isDestroyed() || isAnimating) return;

    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const workArea = display.workArea;
    const isLeft = runtimeState.dockSide === 'left';
    const leftEdge = workArea.x;
    const rightEdge = workArea.x + workArea.width;

    if (!isSidebarVisible) {
      outsideAt = 0;
      if (!runtimeState.autoReveal) return;
      if (Date.now() - lastHideAt < 400) return;
      const inZone = isLeft ? cursor.x <= leftEdge + 4 : cursor.x >= rightEdge - 4;
      const inVert = cursor.y >= workArea.y && cursor.y <= workArea.y + workArea.height;

      if (inZone && inVert) {
        if (!edgeEnterAt) edgeEnterAt = Date.now();
        if (Date.now() - edgeEnterAt >= (runtimeState.revealDelayMs || 0) && !checkingFg) {
          edgeEnterAt = 0;
          checkingFg = true;
          const fg = await getForegroundWindowInfo();
          const nextSurface = await pluginHost.resolveActiveSidebarPlugin(fg);
          checkingFg = false;

          const prevUrl = runtimeState.activePluginSurface?.sidebarUrl || null;
          const nextUrl = nextSurface?.sidebarUrl || null;
          if (prevUrl !== nextUrl) {
            runtimeState.activePluginSurface = nextSurface;
            pushStateToRenderer();
          }
          showSidebar();
        }
      } else {
        edgeEnterAt = 0;
      }
    } else if (!runtimeState.pinnedOpen) {
      edgeEnterAt = 0;
      const bounds = mainWindow.getBounds();
      const outsideHoriz = isLeft ? cursor.x > bounds.x + bounds.width + 28 : cursor.x < bounds.x - 28;
      const outsideVert = cursor.y < bounds.y - 10 || cursor.y > bounds.y + bounds.height + 10;
      if ((outsideHoriz || outsideVert) && !mainWindow.isFocused()) {
        if (!outsideAt) outsideAt = Date.now();
        if (Date.now() - outsideAt >= (runtimeState.hideDelayMs || 150)) {
          outsideAt = 0;
          hideSidebar();
        }
      } else {
        outsideAt = 0;
      }
    }
  }, 60);
}

function pushStateToRenderer() {
  if (pluginHost) {
    runtimeState.pluginStatuses = pluginHost.getPluginStatuses();
    runtimeState.pluginElementDisplays = pluginHost.getElementDisplays();
  }
  const baseSnapshot = {
    ...runtimeState,
    pendingSettingsTab: '',
    pendingFocusPluginId: ''
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('state:update', baseSnapshot);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    const settingsSnapshot = { ...runtimeState };
    runtimeState.pendingSettingsTab = '';
    runtimeState.pendingFocusPluginId = '';
    settingsWindow.webContents.send('state:update', settingsSnapshot);
  }
  updateTrayMenu();
}

async function openSettingsPopup(tab = '', focusPluginId = '') {
  if (tab) runtimeState.pendingSettingsTab = tab;
  if (focusPluginId) runtimeState.pendingFocusPluginId = focusPluginId;
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    pushStateToRenderer();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 680,
    height: 520,
    minWidth: 580,
    minHeight: 440,
    center: true,
    frame: false,
    transparent: false,
    backgroundColor: '#00000000',
    backgroundMaterial: mapBackgroundMaterial(runtimeState.material),
    alwaysOnTop: true,
    resizable: true,
    hasShadow: true,
    title: 'SchönebergerBar · Einstellungen',
    icon: path.join(APP_INSTALL_DIR, 'assets', 'app-icon-inverted.png'),
    webPreferences: {
      preload: path.join(APP_INSTALL_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });

  await settingsWindow.loadFile(path.join(APP_INSTALL_DIR, 'renderer', 'settings.html'));
  try {
    await fs.promises.writeFile(path.join(DATA_ROOT_DIR, 'data', 'settings-opened.flag'), String(Date.now()), 'utf8');
  } catch {
  }
}

function updateTrayMenu() {
  if (!tray) return;
  const pluginUpdateItems = (runtimeState.pluginUpdates || []).map((plug) => ({
    label: `↻ Plugin-Update: ${plug.name} (v${plug.latestVersion})`,
    click: () => openPluginUpdateDialog(plug)
  }));

  const template = [
    ...(pluginUpdateItems.length ? [...pluginUpdateItems, { type: 'separator' }] : []),
    {
      label: isSidebarVisible ? 'Seitenleiste ausblenden' : 'Seitenleiste einblenden',
      click: () => toggleSidebar()
    },
    { type: 'separator' },
    {
      label: 'Einstellungen',
      click: () => openSettingsPopup()
    },
    { type: 'separator' },
    {
      label: 'Auto-Ausfahren (Bildschirmrand)',
      type: 'checkbox',
      checked: runtimeState.autoReveal,
      click: async (item) => {
        runtimeState.autoReveal = item.checked;
        await storage.saveConfig({ autoReveal: item.checked });
        pushStateToRenderer();
      }
    },
    {
      label: 'Dauerhaft angeheftet lassen',
      type: 'checkbox',
      checked: runtimeState.pinnedOpen,
      click: async (item) => {
        runtimeState.pinnedOpen = item.checked;
        await storage.saveConfig({ pinnedOpen: item.checked });
        if (item.checked) showSidebar();
        pushStateToRenderer();
      }
    },
    { type: 'separator' },
    {
      label: 'Beenden',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const iconPath = path.join(APP_INSTALL_DIR, 'assets', 'tray-icon.png');
  tray = new Tray(iconPath);
  tray.setToolTip('SchönebergerBar (Klick: Ein/Aus · Doppelklick: Einstellungen)');
  tray.on('click', () => toggleSidebar());
  tray.on('double-click', () => openSettingsPopup());
  tray.on('balloon-click', () => {
    const first = runtimeState.pluginUpdates?.[0];
    if (first) openPluginUpdateDialog(first);
  });
  updateTrayMenu();
}

function applyAutostart(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
      args: app.isPackaged ? [] : [APP_INSTALL_DIR]
    });
  } catch {
  }
}

async function createWindow() {
  const config = await storage.getConfig();
  runtimeState.dockSide = config.dockSide;
  runtimeState.alwaysOnTop = config.alwaysOnTop;
  runtimeState.autoReveal = config.autoReveal;
  runtimeState.pinnedOpen = config.pinnedOpen;
  runtimeState.enabledPlugins = config.enabledPlugins;
  runtimeState.autostart = config.autostart;
  runtimeState.startMinimized = config.startMinimized;
  runtimeState.material = config.material;
  runtimeState.accentColor = config.accentColor;
  runtimeState.saturation = config.saturation;
  runtimeState.glassOpacity = config.glassOpacity;
  runtimeState.settingsOpacity = config.settingsOpacity;
  runtimeState.revealDelayMs = config.revealDelayMs;
  runtimeState.hideDelayMs = config.hideDelayMs;
  runtimeState.width = config.width;
  runtimeState.justUpdatedVersion = config.justUpdatedVersion || '';
  runtimeState.justUpdatedNotes = config.justUpdatedNotes || '';
  runtimeState.bookmarks = await storage.getBookmarks();

  const display = screen.getPrimaryDisplay();
  const workArea = display.workArea;
  const winWidth = config.width || 52;
  const x = config.dockSide === 'left' ? workArea.x : workArea.x + workArea.width - winWidth;

  mainWindow = new BrowserWindow({
    x,
    y: workArea.y,
    width: winWidth,
    height: workArea.height,
    minWidth: 48,
    maxWidth: 110,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    show: false,
    title: 'SchönebergerBar',
    icon: path.join(APP_INSTALL_DIR, 'assets', 'app-icon-inverted.png'),
    webPreferences: {
      preload: path.join(APP_INSTALL_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    applyWindowBackdrop(mainWindow, config.material);
    setTimeout(() => applyWindowBackdrop(mainWindow, runtimeState.material), 600);
    setTimeout(() => applyWindowBackdrop(mainWindow, runtimeState.material), 1500);
  });

  mainWindow.on('show', () => {
    applyWindowBackdrop(mainWindow, runtimeState.material);
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideSidebar();
    }
  });

  mainWindow.on('resized', async () => {
    if (!mainWindow || mainWindow.isDestroyed() || isAnimating) return;
    const [w] = mainWindow.getSize();
    runtimeState.width = w;
    await storage.saveConfig({ width: w });
  });

  await mainWindow.loadFile(path.join(APP_INSTALL_DIR, 'renderer', 'index.html'));
  pushStateToRenderer();

  if (!config.startMinimized || config.pinnedOpen) {
    showSidebar();
  }
  if (!config.firstRunDone) {
    await storage.saveConfig({ firstRunDone: true });
    await openSettingsPopup('welcome');
  } else if (config.justUpdatedVersion) {
    await openSettingsPopup('welcome');
  }
}

function isNewerVersion(latest, current) {
  const a = String(latest || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(current || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

async function openUpdateDialog() {
  if (updateWindow && !updateWindow.isDestroyed()) {
    updateWindow.focus();
    return;
  }
  updateWindow = new BrowserWindow({
    width: 480,
    height: 380,
    center: true,
    frame: false,
    transparent: false,
    backgroundColor: '#072222',
    alwaysOnTop: true,
    resizable: false,
    hasShadow: true,
    title: 'SchönebergerBar Update',
    icon: path.join(APP_INSTALL_DIR, 'assets', 'app-icon-inverted.png'),
    webPreferences: {
      preload: path.join(APP_INSTALL_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  updateWindow.on('closed', () => {
    updateWindow = null;
  });
  await updateWindow.loadFile(path.join(APP_INSTALL_DIR, 'renderer', 'update.html'));
}

async function openPluginUpdateDialog(plug) {
  pendingUpdateInfo = {
    kind: 'plugin',
    pluginId: plug.id,
    name: plug.name,
    currentVersion: plug.version,
    latestVersion: plug.latestVersion,
    releaseNotes: plug.releaseNotes || `Neue Version v${plug.latestVersion} für ${plug.name} verfügbar.`
  };
  await openUpdateDialog();
}

async function checkForGitHubUpdate(openDialogIfNew = false) {
  try {
    const res = await fetch('https://api.github.com/repos/niklas-schoeneberg/SchoenebergerBar/releases/latest', {
      headers: { 'User-Agent': 'SchoenebergerBar-App' }
    });
    if (!res.ok) return { hasRelease: false, currentVersion: getCurrentAppVersion() };
    const data = await res.json();
    const latest = String(data.tag_name || '').replace(/^v/i, '');
    const current = getCurrentAppVersion();
    const updateAvailable = Boolean(latest && isNewerVersion(latest, current));
    if (!updateAvailable && data.body) {
      runtimeState.currentReleaseNotes = data.body;
    }
    const exeAsset = Array.isArray(data.assets)
      ? data.assets.find((a) => /\.exe$/i.test(a.name || '') && a.browser_download_url)
      : null;
    const info = {
      kind: 'app',
      hasRelease: Boolean(latest),
      latestVersion: latest,
      currentVersion: current,
      updateAvailable,
      releaseNotes: data.body || '',
      releaseUrl: data.html_url || '',
      tagName: data.tag_name || `v${latest}`,
      installerUrl: exeAsset?.browser_download_url || '',
      installerName: exeAsset?.name || `SchönebergerBar-Installer-stable-v.${latest}.exe`
    };
    pendingUpdateInfo = info;
    if (updateAvailable) {
      runtimeState.pluginUpdates = [];
    }
    pushStateToRenderer();
    if (updateAvailable && openDialogIfNew) {
      await openUpdateDialog();
    } else if (!updateAvailable) {
      await checkPluginUpdates(openDialogIfNew);
    }
    return info;
  } catch (err) {
    return { hasRelease: false, currentVersion: getCurrentAppVersion(), error: err.message };
  }
}

async function checkPluginUpdates(showBalloon = false) {
  try {
    const overview = await pluginManager.getPluginOverview();
    const updates = (overview.installed || []).filter((p) => p.updateAvailable);
    runtimeState.pluginUpdates = updates;
    pushStateToRenderer();
    if (showBalloon && updates.length > 0 && tray) {
      tray.displayBalloon({
        iconType: 'info',
        title: 'SchönebergerBar Plugin-Update verfügbar',
        content: `${updates[0].name} (v${updates[0].latestVersion}) kann jetzt aktualisiert werden. Klicken zum Updaten.`
      });
    }
  } catch {
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showSidebar();
  });

  app.whenReady().then(async () => {
    storage = new SidebarStorage(DATA_ROOT_DIR);
    await storage.init();
    pluginManager = new PluginManager(DATA_ROOT_DIR);
    await pluginManager.init();

    const initialConfig = await storage.getConfig();
    runtimeState.enabledPlugins = initialConfig.enabledPlugins || {};

    pluginHost = new PluginHost({
      storage,
      pluginManager,
      dataRootDir: DATA_ROOT_DIR,
      onStateChanged: () => pushStateToRenderer(),
      onDisplaysChanged: (displays) => {
        runtimeState.pluginElementDisplays = displays;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('state:plugin-displays', displays);
        }
      }
    });
    await pluginHost.syncAll(runtimeState.enabledPlugins);
    runtimeState.installedPlugins = await pluginManager.listInstalledPlugins();

    startForegroundWatcher();
    createTray();

    ipcMain.handle('app:get-initial-state', async (e) => {
      const isSettings = settingsWindow && !settingsWindow.isDestroyed() && e.sender === settingsWindow.webContents;
      const snap = {
        ...runtimeState,
        pendingSettingsTab: isSettings ? runtimeState.pendingSettingsTab : '',
        pendingFocusPluginId: isSettings ? runtimeState.pendingFocusPluginId : '',
        pluginStatuses: pluginHost.getPluginStatuses()
      };
      if (isSettings) {
        runtimeState.pendingSettingsTab = '';
        runtimeState.pendingFocusPluginId = '';
      }
      return snap;
    });

    ipcMain.handle('app:open-settings-popup', async (_e, opts) => {
      await openSettingsPopup(opts?.tab || '', opts?.focusPluginId || '');
      return true;
    });

    ipcMain.handle('app:clear-just-updated', async () => {
      runtimeState.justUpdatedVersion = '';
      runtimeState.justUpdatedNotes = '';
      await storage.saveConfig({ justUpdatedVersion: '', justUpdatedNotes: '' });
      return true;
    });

    ipcMain.handle('settings:update', async (_e, partial) => {
      const saved = await storage.saveConfig(partial || {});
      const prevDock = runtimeState.dockSide;
      const prevWidth = runtimeState.width;

      runtimeState.dockSide = saved.dockSide;
      runtimeState.autoReveal = saved.autoReveal;
      runtimeState.pinnedOpen = saved.pinnedOpen;
      runtimeState.autostart = saved.autostart;
      runtimeState.startMinimized = saved.startMinimized;
      runtimeState.material = saved.material;
      runtimeState.accentColor = saved.accentColor;
      runtimeState.saturation = saved.saturation;
      runtimeState.glassOpacity = saved.glassOpacity;
      runtimeState.settingsOpacity = saved.settingsOpacity;
      runtimeState.revealDelayMs = saved.revealDelayMs;
      runtimeState.hideDelayMs = saved.hideDelayMs;
      runtimeState.width = saved.width;

      if (typeof partial?.autostart === 'boolean') {
        applyAutostart(saved.autostart);
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        if (partial?.material) {
          applyWindowBackdrop(mainWindow, saved.material);
        }
        if (prevDock !== saved.dockSide || prevWidth !== saved.width) {
          const workArea = getTargetWorkArea();
          const x = saved.dockSide === 'left' ? workArea.x : workArea.x + workArea.width - saved.width;
          mainWindow.setBounds({ x, y: workArea.y, width: saved.width, height: workArea.height });
        }
      }

      pushStateToRenderer();
      return { ...runtimeState };
    });

    ipcMain.handle('settings:close', () => {
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.close();
      }
    });

    ipcMain.handle('plugins:get-overview', async () => {
      const overview = await pluginManager.getPluginOverview();
      const coreUpdatePending = Boolean(pendingUpdateInfo?.kind === 'app' && pendingUpdateInfo?.updateAvailable);
      const enrichedInstalled = await Promise.all(
        overview.installed.map(async (p) => ({
          ...p,
          updateAvailable: coreUpdatePending ? false : p.updateAvailable,
          enabled: runtimeState.enabledPlugins[p.id] !== false,
          settings: await storage.getPluginSettings(p.id, p.settingsSchema || []),
          status: pluginHost.getPluginStatuses()[p.id] || null
        }))
      );
      runtimeState.installedPlugins = enrichedInstalled;
      return { ...overview, installed: enrichedInstalled };
    });

    ipcMain.handle('plugins:install', async (_e, pluginId) => {
      await pluginManager.installPluginFromGitHub(pluginId);
      const nextEnabled = { ...runtimeState.enabledPlugins, [pluginId]: true };
      await storage.saveConfig({ enabledPlugins: nextEnabled });
      runtimeState.enabledPlugins = nextEnabled;
      await pluginHost.syncAll(nextEnabled);
      runtimeState.installedPlugins = await pluginManager.listInstalledPlugins();
      runtimeState.pluginUpdates = (runtimeState.pluginUpdates || []).filter((p) => p.id !== pluginId);
      await openSettingsPopup('plugins', pluginId);
      pushStateToRenderer();
      return pluginManager.getPluginOverview();
    });

    ipcMain.handle('plugins:open-update-dialog', async (_e, pluginInfo) => {
      await openPluginUpdateDialog(pluginInfo);
      return true;
    });

    ipcMain.handle('plugins:uninstall', async (_e, { pluginId, category }) => {
      await pluginHost.unloadPlugin(pluginId);
      await pluginManager.uninstallPlugin(pluginId, category || 'Browser');
      const nextEnabled = { ...runtimeState.enabledPlugins };
      delete nextEnabled[pluginId];
      await storage.saveConfig({ enabledPlugins: nextEnabled });
      runtimeState.enabledPlugins = nextEnabled;
      runtimeState.activePluginSurface = null;
      runtimeState.installedPlugins = await pluginManager.listInstalledPlugins();
      pushStateToRenderer();
      return pluginManager.getPluginOverview();
    });

    ipcMain.handle('plugins:toggle-enabled', async (_e, { pluginId, enabled }) => {
      const nextEnabled = { ...runtimeState.enabledPlugins, [pluginId]: Boolean(enabled) };
      await storage.saveConfig({ enabledPlugins: nextEnabled });
      runtimeState.enabledPlugins = nextEnabled;
      await pluginHost.syncAll(nextEnabled);
      if (!enabled && runtimeState.activePluginSurface?.pluginId === pluginId) {
        runtimeState.activePluginSurface = null;
      }
      pushStateToRenderer();
      return { ...runtimeState };
    });

    ipcMain.handle('plugins:save-settings', async (_e, { pluginId, patch }) => {
      const installed = await pluginManager.listInstalledPlugins();
      const manifest = installed.find((p) => p.id === pluginId);
      const next = await storage.savePluginSettings(pluginId, patch, manifest?.settingsSchema || []);
      const entry = pluginHost.activePlugins.get(pluginId);
      if (entry?.instance?.onSettingsChanged) {
        await entry.instance.onSettingsChanged(next);
      }
      pushStateToRenderer();
      return next;
    });

async function extractBookmarkIcon(item) {
  const type = item?.type || 'link';
  const target = String(item?.iconPath || item?.target || '').trim();
  if (!target) return '';

  if (type === 'file' || type === 'program' || type === 'folder') {
    let resolved = target;
    if (/\.lnk$/i.test(resolved)) {
      try {
        const sc = shell.readShortcutLink(resolved);
        if (sc?.icon && fs.existsSync(sc.icon)) resolved = sc.icon;
        else if (sc?.target && fs.existsSync(sc.target)) resolved = sc.target;
      } catch {
      }
    }
    try {
      if (fs.existsSync(resolved)) {
        const img = await app.getFileIcon(resolved, { size: 'normal' });
        if (img && !img.isEmpty()) return img.toDataURL();
      }
    } catch {
    }
    return '';
  }

  if (type === 'link' && /^https?:\/\//i.test(target)) {
    try {
      const u = new URL(target);
      const favUrl = `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(u.origin)}`;
      const res = await fetch(favUrl, { headers: { 'User-Agent': 'SchoenebergerBar-App' } });
      if (res.ok) {
        const ct = res.headers.get('content-type') || 'image/png';
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0) {
          return `data:${ct};base64,${buf.toString('base64')}`;
        }
      }
    } catch {
    }
  }
  return '';
}

function listInstalledProgramsAndGames() {
  return new Promise((resolve) => {
    const ps = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$vols = @{}
try {
  Get-Volume | Where-Object { $_.DriveLetter } | ForEach-Object {
    $dl = ($_.DriveLetter.ToString().ToUpper() + ':')
    $lbl = ($_.FileSystemLabel | Out-String).Trim()
    $vols[$dl] = if ($lbl) { "$dl ($lbl)" } else { $dl }
  }
} catch {}

$items = New-Object System.Collections.Generic.List[object]
$seen = @{}

$regPaths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)

foreach ($rp in $regPaths) {
  Get-ItemProperty $rp -ErrorAction SilentlyContinue | ForEach-Object {
    $name = [string]$_.DisplayName
    if ([string]::IsNullOrWhiteSpace($name)) { return }
    if ($_.SystemComponent -eq 1) { return }
    if ($_.ParentKeyName) { return }
    $key = $name.Trim().ToLower()
    if ($seen.ContainsKey($key)) { return }

    $iconRaw = ([string]$_.DisplayIcon).Trim().Trim('"')
    $iconClean = ($iconRaw -replace ',\\s*-?\\d+$', '').Trim().Trim('"')
    $loc = ([string]$_.InstallLocation).Trim().Trim('"')

    $target = ''
    if ($iconClean -and (Test-Path $iconClean) -and ($iconClean -match '\\.(exe|lnk)$')) {
      $target = $iconClean
    } elseif ($loc -and (Test-Path $loc)) {
      $exe = Get-ChildItem -Path $loc -Filter '*.exe' -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'unins|setup|crash|update' } | Select-Object -First 1
      if ($exe) { $target = $exe.FullName } else { $target = $loc }
    } elseif ($iconClean -and (Test-Path $iconClean)) {
      $target = $iconClean
    }

    $driveSrc = if ($loc) { $loc } elseif ($target) { $target } else { $iconClean }
    $drive = ''
    if ($driveSrc -match '^([A-Za-z]:)') {
      $dl = $matches[1].ToUpper()
      $drive = if ($vols.ContainsKey($dl)) { $vols[$dl] } else { $dl }
    }

    $sizeKB = 0
    if ($_.EstimatedSize) { [void][int64]::TryParse([string]$_.EstimatedSize, [ref]$sizeKB) }
    $sizeBytes = $sizeKB * 1024

    $rawDate = ([string]$_.InstallDate).Trim()
    $isoDate = ''
    $dispDate = ''
    if ($rawDate -match '^(\\d{4})(\\d{2})(\\d{2})$') {
      $isoDate = "$($matches[1])-$($matches[2])-$($matches[3])"
      $dispDate = "$($matches[3]).$($matches[2]).$($matches[1])"
    }

    $seen[$key] = $true
    $items.Add([pscustomobject]@{
      name = $name.Trim()
      target = $target
      iconPath = if ($iconClean -and (Test-Path $iconClean)) { $iconClean } else { $target }
      drive = $drive
      sizeBytes = $sizeBytes
      installDate = $dispDate
      installDateIso = $isoDate
    })
  }
}

try {
  $steamReg = Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam' -ErrorAction SilentlyContinue
  $steamPath = $steamReg.SteamPath
  if ($steamPath -and (Test-Path $steamPath)) {
    $libPaths = @($steamPath)
    $vdf = Join-Path $steamPath 'steamapps\\libraryfolders.vdf'
    if (Test-Path $vdf) {
      Get-Content $vdf -Raw | Select-String -Pattern '"path"\\s+"([^"]+)"' -AllMatches | ForEach-Object {
        $_.Matches | ForEach-Object {
          $p = $_.Groups[1].Value -replace '\\\\\\\\', '\\'
          if ($p -and ($libPaths -notcontains $p)) { $libPaths += $p }
        }
      }
    }
    foreach ($lib in $libPaths) {
      $sa = Join-Path $lib 'steamapps'
      if (!(Test-Path $sa)) { continue }
      Get-ChildItem -Path $sa -Filter 'appmanifest_*.acf' -File -ErrorAction SilentlyContinue | ForEach-Object {
        $txt = Get-Content $_.FullName -Raw -ErrorAction SilentlyContinue
        if ($txt -match '"name"\\s+"([^"]+)"') {
          $gName = $matches[1].Trim()
          $gKey = $gName.ToLower()
          if ($seen.ContainsKey($gKey)) { return }
          $installDir = ''
          if ($txt -match '"installdir"\\s+"([^"]+)"') { $installDir = Join-Path $sa ("common\\" + $matches[1]) }
          $sz = [int64]0
          if ($txt -match '"SizeOnDisk"\\s+"(\\d+)"') { $sz = [int64]$matches[1] }
          $ts = [int64]0
          if ($txt -match '"LastUpdated"\\s+"(\\d+)"') { $ts = [int64]$matches[1] }
          $dIso = ''; $dDisp = ''
          if ($ts -gt 0) {
            $dt = [DateTimeOffset]::FromUnixTimeSeconds($ts).LocalDateTime
            $dIso = $dt.ToString('yyyy-MM-dd')
            $dDisp = $dt.ToString('dd.MM.yyyy')
          }
          $gTarget = $installDir
          if ($installDir -and (Test-Path $installDir)) {
            $exe = Get-ChildItem -Path $installDir -Filter '*.exe' -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'unins|crash|redist|dxsetup' } | Select-Object -First 1
            if ($exe) { $gTarget = $exe.FullName }
          }
          $dl = ''
          if ($lib -match '^([A-Za-z]:)') {
            $d = $matches[1].ToUpper()
            $dl = if ($vols.ContainsKey($d)) { $vols[$d] } else { $d }
          }
          $seen[$gKey] = $true
          $items.Add([pscustomobject]@{
            name = $gName
            target = $gTarget
            iconPath = $gTarget
            drive = $dl
            sizeBytes = $sz
            installDate = $dDisp
            installDateIso = $dIso
          })
        }
      }
    }
  }
} catch {}

$items | ConvertTo-Json -Depth 3 -Compress
`;
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true
    });
    const chunks = [];
    child.stdout.on('data', (c) => chunks.push(c));
    child.on('close', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) return resolve([]);
        const parsed = JSON.parse(raw);
        resolve(Array.isArray(parsed) ? parsed : [parsed]);
      } catch {
        resolve([]);
      }
    });
    child.on('error', () => resolve([]));
  });
}

    ipcMain.handle('bookmarks:pick-file', async () => {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Datei auswählen',
        properties: ['openFile']
      });
      return res.canceled ? null : res.filePaths[0] || null;
    });

    ipcMain.handle('bookmarks:pick-folder', async () => {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Ordner auswählen',
        properties: ['openDirectory']
      });
      return res.canceled ? null : res.filePaths[0] || null;
    });

    ipcMain.handle('bookmarks:pick-image', async () => {
      const parentWin = settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : mainWindow;
      const res = await dialog.showOpenDialog(parentWin, {
        title: 'Symbol-Bild auswählen',
        filters: [{ name: 'Bilder & Icons', extensions: ['png', 'ico', 'svg', 'jpg', 'jpeg', 'webp'] }],
        properties: ['openFile']
      });
      if (res.canceled || !res.filePaths[0]) return null;
      const fp = res.filePaths[0];
      const ext = path.extname(fp).toLowerCase().slice(1);
      const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'ico' ? 'image/x-icon' : ext === 'jpg' ? 'image/jpeg' : `image/${ext || 'png'}`;
      const buf = await fs.promises.readFile(fp);
      return `data:${mime};base64,${buf.toString('base64')}`;
    });

    ipcMain.handle('bookmarks:extract-icon', async (_e, item) => {
      return extractBookmarkIcon(item);
    });

    ipcMain.handle('programs:list-installed', async () => {
      return listInstalledProgramsAndGames();
    });

    ipcMain.handle('bookmarks:add', async (_e, item) => {
      const payload = { ...(item || {}) };
      if (!payload.icon && !payload.iconKey && payload.type !== 'group' && payload.type !== 'separator' && payload.type !== 'plugin-item') {
        payload.icon = await extractBookmarkIcon(payload);
      }
      runtimeState.bookmarks = await storage.addBookmark(payload);
      pushStateToRenderer();
      return runtimeState.bookmarks;
    });

    ipcMain.handle('bookmarks:update', async (_e, { id, patch }) => {
      runtimeState.bookmarks = await storage.updateBookmark(id, patch || {});
      pushStateToRenderer();
      return runtimeState.bookmarks;
    });

    ipcMain.handle('bookmarks:delete', async (_e, id) => {
      runtimeState.bookmarks = await storage.deleteBookmark(id);
      pushStateToRenderer();
      return runtimeState.bookmarks;
    });

    ipcMain.handle('bookmarks:save-all', async (_e, items) => {
      runtimeState.bookmarks = await storage.saveBookmarks(Array.isArray(items) ? items : []);
      pushStateToRenderer();
      return runtimeState.bookmarks;
    });

    ipcMain.handle('bookmarks:open', async (_e, item) => {
      if (!item?.target) return false;
      if (item.type === 'link' && /^https?:\/\//i.test(item.target)) {
        await shell.openExternal(item.target);
      } else {
        await shell.openPath(item.target);
      }
      return true;
    });

    ipcMain.handle('app:copy-text', (_e, text) => {
      clipboard.writeText(String(text || ''));
      return true;
    });

    ipcMain.handle('app:open-path', async (_e, targetPath) => {
      if (targetPath) await shell.openPath(targetPath);
      return true;
    });

    ipcMain.handle('app:check-updates', async (_e, showDialog) => {
      return checkForGitHubUpdate(Boolean(showDialog));
    });

    ipcMain.handle('app:get-pending-update', () => pendingUpdateInfo);

    ipcMain.handle('app:close-update-dialog', () => {
      if (updateWindow && !updateWindow.isDestroyed()) {
        updateWindow.close();
      }
    });

    ipcMain.handle('app:start-in-app-update', async () => {
      if (!pendingUpdateInfo) return { ok: false, error: 'Keine Update-Daten' };

      if (pendingUpdateInfo.kind === 'plugin') {
        try {
          if (updateWindow && !updateWindow.isDestroyed()) {
            updateWindow.webContents.send('update:progress', { percent: 30, statusText: 'Lade Plugin…' });
          }
          const pid = pendingUpdateInfo.pluginId;
          await pluginManager.installPluginFromGitHub(pid);
          await pluginHost.unloadPlugin(pid);
          await pluginHost.syncAll(runtimeState.enabledPlugins);
          runtimeState.installedPlugins = await pluginManager.listInstalledPlugins();
          runtimeState.pluginUpdates = (runtimeState.pluginUpdates || []).filter((p) => p.id !== pid);
          if (updateWindow && !updateWindow.isDestroyed()) {
            updateWindow.webContents.send('update:progress', { percent: 100, statusText: 'Fertig' });
          }
          if (updateWindow && !updateWindow.isDestroyed()) updateWindow.close();
          await openSettingsPopup('plugins', pid);
          pushStateToRenderer();
          return { ok: true, pluginUpdated: true };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      }

      try {
        if (!pendingUpdateInfo.installerUrl) {
          throw new Error('Kein Installer-Asset im Release gefunden.');
        }

        const updateTmpDir = path.join(os.tmpdir(), 'schoenebergerbar-update');
        await fs.promises.mkdir(updateTmpDir, { recursive: true });
        const installerPath = path.join(
          updateTmpDir,
          pendingUpdateInfo.installerName || 'SchönebergerBar-Update.exe'
        );

        const dlRes = await fetch(pendingUpdateInfo.installerUrl, {
          headers: { 'User-Agent': 'SchoenebergerBar-App', 'Cache-Control': 'no-cache' },
          cache: 'no-store'
        });
        if (!dlRes.ok) throw new Error(`Download fehlgeschlagen: HTTP ${dlRes.status}`);

        const totalBytes = Number(dlRes.headers.get('content-length')) || 0;
        const reader = dlRes.body.getReader();
        const chunks = [];
        let receivedBytes = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          receivedBytes += value.length;
          const percent = totalBytes > 0 ? Math.min(98, Math.round((receivedBytes / totalBytes) * 98)) : 50;
          const mbDone = (receivedBytes / (1024 * 1024)).toFixed(1);
          const mbTotal = totalBytes > 0 ? ` / ${(totalBytes / (1024 * 1024)).toFixed(1)} MB` : ' MB';
          if (updateWindow && !updateWindow.isDestroyed()) {
            updateWindow.webContents.send('update:progress', {
              percent,
              statusText: `${mbDone}${mbTotal}`
            });
          }
        }

        await fs.promises.writeFile(installerPath, Buffer.concat(chunks));
        downloadedInstallerPath = installerPath;

        await storage.saveConfig({
          justUpdatedVersion: pendingUpdateInfo.latestVersion,
          justUpdatedNotes: pendingUpdateInfo.releaseNotes || ''
        });

        if (updateWindow && !updateWindow.isDestroyed()) {
          updateWindow.webContents.send('update:progress', {
            percent: 100,
            statusText: 'Bereit für Neustart',
            readyForRestart: true
          });
        }
        return { ok: true, readyForRestart: true };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    });

    ipcMain.handle('app:apply-update-and-restart', async () => {
      isQuitting = true;
      try {
        if (downloadedInstallerPath && fs.existsSync(downloadedInstallerPath)) {
          const updateTmpDir = path.dirname(downloadedInstallerPath);
          const scriptPath = path.join(updateTmpDir, 'run-updater.ps1');
          const flagPath = path.join(DATA_ROOT_DIR, 'data', 'settings-opened.flag');
          try {
            if (fs.existsSync(flagPath)) fs.unlinkSync(flagPath);
          } catch {
          }

          const exePath = process.execPath;
          const installDir = path.dirname(exePath);
          const currentPid = process.pid;
          const targetVer = String(pendingUpdateInfo?.latestVersion || '').trim();
          const safeInst = downloadedInstallerPath.replace(/'/g, "''");
          const safeDir = installDir.replace(/'/g, "''");
          const safeExe = exePath.replace(/'/g, "''");
          const safeTmp = updateTmpDir.replace(/'/g, "''");
          const safeFlag = flagPath.replace(/'/g, "''");
          const safeVer = targetVer.replace(/'/g, "''");

          const psUpdater = [
            `Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase`,
            `$xaml = @'`,
            `<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"`,
            `        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"`,
            `        Title="SchönebergerBar Updater" Width="460" Height="190"`,
            `        WindowStartupLocation="CenterScreen" WindowStyle="None"`,
            `        ResizeMode="NoResize" Topmost="True" Background="#072222">`,
            `  <Border BorderBrush="#33FFFFFF" BorderThickness="1" Background="#082828" Padding="20">`,
            `    <Grid>`,
            `      <Grid.RowDefinitions>`,
            `        <RowDefinition Height="Auto"/>`,
            `        <RowDefinition Height="Auto"/>`,
            `        <RowDefinition Height="14"/>`,
            `        <RowDefinition Height="Auto"/>`,
            `        <RowDefinition Height="*"/>`,
            `      </Grid.RowDefinitions>`,
            `      <TextBlock Grid.Row="0" Text="SchönebergerBar Updater" Foreground="#FFFFFF" FontSize="17" FontWeight="SemiBold" FontFamily="Segoe UI"/>`,
            `      <TextBlock x:Name="SubText" Grid.Row="1" Text="Update auf v${safeVer} wird vorbereitet…" Foreground="#B8D8D8" FontSize="12.5" Margin="0,6,0,0" FontFamily="Segoe UI"/>`,
            `      <ProgressBar x:Name="ProgBar" Grid.Row="3" Height="10" Minimum="0" Maximum="100" Value="15" Background="#163D3D" Foreground="#14B8A6" BorderThickness="0"/>`,
            `      <TextBlock x:Name="PctText" Grid.Row="4" Text="15%" Foreground="#80CBC4" FontSize="11.5" HorizontalAlignment="Right" VerticalAlignment="Bottom" FontFamily="Segoe UI"/>`,
            `    </Grid>`,
            `  </Border>`,
            `</Window>`,
            `'@`,
            `$reader = [System.Xml.XmlReader]::Create([System.IO.StringReader]::new($xaml))`,
            `$win = [Windows.Markup.XamlReader]::Load($reader)`,
            `$sub = $win.FindName('SubText')`,
            `$bar = $win.FindName('ProgBar')`,
            `$pct = $win.FindName('PctText')`,
            `$sync = [hashtable]::Synchronized(@{ StepText = 'Beende laufende SchönebergerBar-Instanz…'; Percent = 20; Done = $false })`,
            `$rs = [runspacefactory]::CreateRunspace()`,
            `$rs.Open()`,
            `$ps = [powershell]::Create()`,
            `$ps.Runspace = $rs`,
            `$null = $ps.AddScript({`,
            `  param($s, $targetPid, $instPath, $instDir, $exePath, $flagPath, $tmpDir)`,
            `  for ($i = 0; $i -lt 40; $i++) {`,
            `    $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue`,
            `    if (-not $p) { break }`,
            `    Start-Sleep -Milliseconds 250`,
            `  }`,
            `  Get-Process -Name 'SchönebergerBar' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue`,
            `  Start-Sleep -Milliseconds 500`,
            `  $s.StepText = 'Installiere neue Version (bitte warten)…'`,
            `  $s.Percent = 45`,
            `  $proc = Start-Process -FilePath $instPath -ArgumentList ("/S /D=" + $instDir) -PassThru`,
            `  while (-not $proc.HasExited) {`,
            `    if ($s.Percent -lt 75) { $s.Percent = $s.Percent + 2 }`,
            `    Start-Sleep -Milliseconds 500`,
            `  }`,
            `  $s.StepText = 'Starte aktualisierte SchönebergerBar…'`,
            `  $s.Percent = 82`,
            `  if (Test-Path $exePath) { Start-Process -FilePath $exePath -WorkingDirectory $instDir }`,
            `  $s.StepText = 'Warte auf Einstellungsfenster…'`,
            `  $s.Percent = 92`,
            `  for ($w = 0; $w -lt 100; $w++) {`,
            `    if (Test-Path $flagPath) { break }`,
            `    Start-Sleep -Milliseconds 250`,
            `  }`,
            `  $s.StepText = 'Update erfolgreich abgeschlossen!'`,
            `  $s.Percent = 100`,
            `  Start-Sleep -Milliseconds 500`,
            `  Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue`,
            `  $s.Done = $true`,
            `}).AddArgument($sync).AddArgument(${currentPid}).AddArgument('${safeInst}').AddArgument('${safeDir}').AddArgument('${safeExe}').AddArgument('${safeFlag}').AddArgument('${safeTmp}')`,
            `$handle = $ps.BeginInvoke()`,
            `$timer = New-Object System.Windows.Threading.DispatcherTimer`,
            `$timer.Interval = [TimeSpan]::FromMilliseconds(120)`,
            `$timer.Add_Tick({`,
            `  $sub.Text = $sync.StepText`,
            `  $bar.Value = $sync.Percent`,
            `  $pct.Text = "$($sync.Percent)%"`,
            `  if ($sync.Done) {`,
            `    $timer.Stop()`,
            `    $win.Close()`,
            `  }`,
            `})`,
            `$timer.Start()`,
            `$null = $win.ShowDialog()`,
            `try { $ps.EndInvoke($handle); $ps.Dispose(); $rs.Close() } catch {}`
          ].join('\r\n');

          await fs.promises.writeFile(scriptPath, '\uFEFF' + psUpdater, 'utf8');
          const child = spawn(
            'powershell.exe',
            ['-STA', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
            { detached: true, stdio: 'ignore', windowsHide: true }
          );
          child.unref();
        } else {
          app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--relaunch') });
        }

        if (fgWatcher && !fgWatcher.killed) fgWatcher.kill();
        app.releaseSingleInstanceLock();
      } catch {
      }
      setTimeout(() => app.exit(0), 250);
      return { ok: true };
    });

    ipcMain.handle('app:open-feedback', async (_e, payload) => {
      const type = payload?.type === 'feature' ? 'feature' : 'bug';
      const template = type === 'feature' ? 'feature_request.yml' : 'bug_report.yml';
      const prefix = type === 'feature' ? '[Feature]: ' : '[Bug]: ';
      const title = prefix + String(payload?.title || '').trim();
      const area = String(payload?.area || 'SchönebergerBar (Core)');
      const description = String(payload?.description || '').trim();
      const plugs = (runtimeState.installedPlugins || []).map((p) => `${p.id}@${p.version}`).join(', ') || 'Keine (Standalone)';
      const versionInfo = `SchönebergerBar v${app.getVersion()} · Windows ${os.release()} · Plugins: ${plugs}`;

      const params = new URLSearchParams({ template, title, area, description });
      if (type === 'bug') params.set('version', versionInfo);

      const url = `https://github.com/niklas-schoeneberg/SchoenebergerBar/issues/new?${params.toString()}`;
      await shell.openExternal(url);
      return url;
    });

    ipcMain.handle('app:open-issues', async () => {
      await shell.openExternal('https://github.com/niklas-schoeneberg/SchoenebergerBar/issues');
      return true;
    });

    ipcMain.handle('window:set-pinned-open', async (_e, flag) => {
      const next = Boolean(flag);
      await storage.saveConfig({ pinnedOpen: next });
      runtimeState.pinnedOpen = next;
      pushStateToRenderer();
      return next;
    });

    ipcMain.handle('window:hide', () => {
      hideSidebar();
    });

    await createWindow();
    startEdgeHoverPolling();

    setTimeout(() => {
      checkForGitHubUpdate(true);
    }, 2500);
  });
}

app.on('before-quit', async () => {
  isQuitting = true;
  if (cursorPollTimer) clearInterval(cursorPollTimer);
  if (fgWatcher && !fgWatcher.killed) fgWatcher.kill();
  await pluginHost?.unloadAll();
});
