const { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, dialog, clipboard } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SidebarStorage } = require('./storage');
const { PluginManager } = require('./plugin-manager');
const { IpcBridgeServer } = require('./ipc-server');

const APP_INSTALL_DIR = __dirname;
const DATA_ROOT_DIR = app.isPackaged ? app.getPath('userData') : APP_INSTALL_DIR;
const BROWSER_PROCESSES = new Set([
  'vivaldi',
  'chrome',
  'msedge',
  'brave',
  'opera',
  'firefox',
  'arc',
  'zen',
  'chromium'
]);

let mainWindow = null;
let explorerWindow = null;
let settingsWindow = null;
let updateWindow = null;
let tray = null;
let storage = null;
let pluginManager = null;
let ipcBridge = null;
let pendingUpdateInfo = null;
let isQuitting = false;
let isAnimating = false;
let isSidebarVisible = false;
let cursorPollTimer = null;
let fgWatcher = null;
let lastHideAt = 0;

const runtimeState = {
  connected: false,
  clientCount: 0,
  mode: 'Arbeit',
  dockSide: 'right',
  alwaysOnTop: true,
  autoReveal: true,
  pinnedOpen: false,
  commentModuleEnabled: false,
  commentTrigger: 'maximized-browser',
  autostart: false,
  startMinimized: true,
  material: 'acrylic',
  accentColor: '#006666',
  saturation: 165,
  glassOpacity: 0.18,
  settingsOpacity: 0.88,
  revealDelayMs: 60,
  hideDelayMs: 220,
  activeSurface: 'bookmarks',
  width: 52,
  appVersion: app.getVersion(),
  installedModules: [],
  extensionPath: '',
  bookmarks: [],
  activeTab: {
    tabId: null,
    url: '',
    title: '',
    siteFolder: ''
  },
  selectedSiteFolder: '',
  pickerActive: false,
  viewport: {
    preset: 'desktop',
    width: 0,
    height: 0,
    mobile: false,
    debuggerAttached: false
  },
  sites: [],
  comments: [],
  dataDir: path.join(APP_INSTALL_DIR, 'data')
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
}
"@
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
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

function applyAutostart(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
      args: app.isPackaged ? [] : [APP_INSTALL_DIR]
    });
  } catch (err) {
    console.warn('[Autostart] Could not update login item:', err.message);
  }
}

function mapBackgroundMaterial(effect) {
  if (effect === 'mica') return 'mica';
  if (effect === 'acrylic') return 'acrylic';
  return 'none';
}

function applyVisualEffect(win, effect) {
  if (!win || win.isDestroyed()) return;
  try {
    win.setBackgroundMaterial(mapBackgroundMaterial(effect));
  } catch {
  }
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
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (isSidebarVisible) return;
  animateSidebar(true);
}

function hideSidebar() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!isSidebarVisible) return;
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
          checkingFg = false;

          const isBrowser = BROWSER_PROCESSES.has(fg.processName);
          const triggerMet =
            runtimeState.commentTrigger === 'any-browser' ? isBrowser : isBrowser && fg.isMaximized;
          const nextSurface = runtimeState.commentModuleEnabled && triggerMet ? 'comments' : 'bookmarks';
          if (runtimeState.activeSurface !== nextSurface) {
            runtimeState.activeSurface = nextSurface;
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
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('state:update', { ...runtimeState });
  }
  if (explorerWindow && !explorerWindow.isDestroyed()) {
    explorerWindow.webContents.send('state:update', { ...runtimeState });
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('state:update', { ...runtimeState });
  }
  updateTrayMenu();
}

async function openSettingsPopup() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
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
    backgroundMaterial: mapBackgroundMaterial(runtimeState.visualEffect),
    alwaysOnTop: true,
    resizable: true,
    hasShadow: true,
    title: 'Einstellungen',
    icon: path.join(APP_INSTALL_DIR, 'assets', 'logo.ico'),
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
}

async function openExplorerPopup() {
  if (explorerWindow && !explorerWindow.isDestroyed()) {
    explorerWindow.focus();
    return;
  }

  explorerWindow = new BrowserWindow({
    width: 680,
    height: 520,
    minWidth: 520,
    minHeight: 400,
    center: true,
    frame: false,
    transparent: false,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    alwaysOnTop: true,
    resizable: true,
    hasShadow: true,
    title: 'Kommentar-Ordner',
    icon: path.join(APP_INSTALL_DIR, 'assets', 'logo.ico'),
    webPreferences: {
      preload: path.join(APP_INSTALL_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  explorerWindow.on('closed', () => {
    explorerWindow = null;
  });

  await explorerWindow.loadFile(path.join(APP_INSTALL_DIR, 'renderer', 'explorer.html'));
}

function updateTrayMenu() {
  if (!tray) return;
  const template = [
    {
      label: isSidebarVisible ? 'Seitenleiste ausblenden' : 'Seitenleiste einblenden',
      click: () => toggleSidebar()
    },
    { type: 'separator' },
    {
      label: 'Einstellungen',
      click: () => openSettingsPopup()
    }
  ];

  if (runtimeState.commentModuleEnabled) {
    template.push(
      { type: 'separator' },
      {
        label: 'Modus: Arbeit',
        type: 'radio',
        checked: runtimeState.mode === 'Arbeit',
        click: async () => {
          await storage.saveConfig({ mode: 'Arbeit' });
          runtimeState.mode = 'Arbeit';
          await refreshSitesAndComments(runtimeState.activeTab.siteFolder || '');
          pushStateToRenderer();
          syncCommentsToExtension();
        }
      },
      {
        label: 'Modus: Privat',
        type: 'radio',
        checked: runtimeState.mode === 'Privat',
        click: async () => {
          await storage.saveConfig({ mode: 'Privat' });
          runtimeState.mode = 'Privat';
          await refreshSitesAndComments(runtimeState.activeTab.siteFolder || '');
          pushStateToRenderer();
          syncCommentsToExtension();
        }
      }
    );
  }

  template.push(
    { type: 'separator' },
    {
      label: 'Auto-Ausfahren (rechter Rand)',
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
  );

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const iconPath = path.join(APP_INSTALL_DIR, 'assets', 'logo.ico');
  tray = new Tray(iconPath);
  tray.setToolTip('SchönebergerBar (Klick: Ein/Aus · Doppelklick: Einstellungen)');
  tray.on('click', () => toggleSidebar());
  tray.on('double-click', () => openSettingsPopup());
  updateTrayMenu();
}

async function refreshSitesAndComments(targetFolder) {
  runtimeState.sites = await storage.listSites(runtimeState.mode);
  const folder =
    targetFolder ||
    runtimeState.selectedSiteFolder ||
    runtimeState.activeTab.siteFolder ||
    (runtimeState.sites[0]?.folder || '');

  runtimeState.selectedSiteFolder = folder;
  if (folder) {
    const siteData = await storage.loadSiteData(runtimeState.mode, folder);
    runtimeState.comments = siteData.comments;
  } else {
    runtimeState.comments = [];
  }
}

function syncCommentsToExtension() {
  const targetFolder = runtimeState.activeTab.siteFolder || runtimeState.selectedSiteFolder;
  if (!targetFolder) return;
  storage.loadSiteData(runtimeState.mode, targetFolder).then((siteData) => {
    ipcBridge.broadcast({
      type: 'COMMENTS_SYNC',
      mode: runtimeState.mode,
      siteFolder: siteData.siteFolder,
      comments: siteData.comments
    });
  });
}

async function handleExtensionMessage(msg, ws) {
  switch (msg.type) {
    case 'HELLO':
    case 'ACTIVE_TAB_CHANGED': {
      const url = msg.url || '';
      const siteFolder = url ? storage.sanitizeSiteFolder(url) : '';
      runtimeState.activeTab = {
        tabId: msg.tabId ?? runtimeState.activeTab.tabId,
        url,
        title: msg.title || '',
        siteFolder
      };
      if (msg.viewport) {
        runtimeState.viewport = { ...runtimeState.viewport, ...msg.viewport };
      }
      if (typeof msg.pickerActive === 'boolean') {
        runtimeState.pickerActive = msg.pickerActive;
      }
      if (siteFolder) {
        runtimeState.selectedSiteFolder = siteFolder;
      }
      await refreshSitesAndComments(siteFolder || runtimeState.selectedSiteFolder);
      pushStateToRenderer();

      if (siteFolder) {
        const siteData = await storage.loadSiteData(runtimeState.mode, siteFolder);
        ipcBridge.sendTo(ws, {
          type: 'COMMENTS_SYNC',
          mode: runtimeState.mode,
          siteFolder: siteData.siteFolder,
          comments: siteData.comments
        });
      }
      break;
    }

    case 'COMMENT_CREATED': {
      const url = msg.url || runtimeState.activeTab.url;
      const { siteData } = await storage.addComment(runtimeState.mode, url, msg.comment || {});
      runtimeState.selectedSiteFolder = siteData.siteFolder;
      await refreshSitesAndComments(siteData.siteFolder);
      pushStateToRenderer();
      ipcBridge.broadcast({
        type: 'COMMENTS_SYNC',
        mode: runtimeState.mode,
        siteFolder: siteData.siteFolder,
        comments: siteData.comments
      });
      break;
    }

    case 'REQUEST_COMMENTS': {
      const url = msg.url || runtimeState.activeTab.url;
      const folder = storage.sanitizeSiteFolder(url);
      const siteData = await storage.loadSiteData(runtimeState.mode, folder);
      ipcBridge.sendTo(ws, {
        type: 'COMMENTS_SYNC',
        mode: runtimeState.mode,
        siteFolder: siteData.siteFolder,
        comments: siteData.comments
      });
      break;
    }

    case 'PICKER_STATE_CHANGED': {
      runtimeState.pickerActive = Boolean(msg.active);
      pushStateToRenderer();
      break;
    }

    case 'VIEWPORT_CHANGED': {
      runtimeState.viewport = { ...runtimeState.viewport, ...(msg.viewport || {}) };
      pushStateToRenderer();
      break;
    }

    default:
      break;
  }
}

async function createWindow() {
  const config = await storage.getConfig();
  runtimeState.mode = config.mode;
  runtimeState.dockSide = config.dockSide;
  runtimeState.alwaysOnTop = config.alwaysOnTop;
  runtimeState.autoReveal = config.autoReveal;
  runtimeState.pinnedOpen = config.pinnedOpen;
  runtimeState.commentModuleEnabled = config.commentModuleEnabled;
  runtimeState.commentTrigger = config.commentTrigger;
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
  runtimeState.bookmarks = await storage.getBookmarks();
  runtimeState.activeSurface = 'bookmarks';

  const display = screen.getPrimaryDisplay();
  const workArea = display.workArea;
  const winWidth = config.width || 52;
  const x = config.dockSide === 'left' ? workArea.x : workArea.x + workArea.width - winWidth;

  const winMaterial = config.material === 'mica' ? 'mica' : config.material === 'acrylic' ? 'acrylic' : 'none';

  mainWindow = new BrowserWindow({
    x,
    y: workArea.y,
    width: winWidth,
    height: workArea.height,
    minWidth: 48,
    maxWidth: 110,
    frame: false,
    transparent: false,
    backgroundColor: '#00000000',
    backgroundMaterial: winMaterial,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: true,
    show: false,
    title: 'Web Annotator Sidebar',
    icon: path.join(APP_INSTALL_DIR, 'assets', 'logo.ico'),
    webPreferences: {
      preload: path.join(APP_INSTALL_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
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
  await refreshSitesAndComments();
  pushStateToRenderer();

  if (!config.startMinimized || config.pinnedOpen) {
    showSidebar();
  }
  if (!config.firstRunDone) {
    await storage.saveConfig({ firstRunDone: true });
    await openSettingsPopup();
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

    const installed = await pluginManager.listInstalledPlugins();
    runtimeState.installedModules = installed;
    const commentPlug = installed.find((p) => p.id === 'web-html-tag-commits');
    runtimeState.extensionPath = commentPlug?.extensionPath || '';

    const initialConfig = await storage.getConfig();
    runtimeState.commentModuleEnabled = Boolean(commentPlug) && initialConfig.commentModuleEnabled;

    ipcBridge = new IpcBridgeServer({
      port: 48721,
      onExtensionMessage: handleExtensionMessage,
      onConnectionChange: (connected, clientCount) => {
        runtimeState.connected = connected;
        runtimeState.clientCount = clientCount;
        pushStateToRenderer();
      }
    });
    if (runtimeState.commentModuleEnabled) {
      ipcBridge.start();
    }

    startForegroundWatcher();
    createTray();

    ipcMain.handle('app:get-initial-state', async () => {
      await refreshSitesAndComments();
      return { ...runtimeState };
    });

    ipcMain.handle('app:set-mode', async (_e, mode) => {
      const cfg = await storage.saveConfig({ mode });
      runtimeState.mode = cfg.mode;
      const targetFolder = runtimeState.activeTab.siteFolder || '';
      runtimeState.selectedSiteFolder = targetFolder;
      await refreshSitesAndComments(targetFolder);
      pushStateToRenderer();
      syncCommentsToExtension();
      return { ...runtimeState };
    });

    ipcMain.handle('app:select-site', async (_e, siteFolder) => {
      runtimeState.selectedSiteFolder = siteFolder;
      await refreshSitesAndComments(siteFolder);
      pushStateToRenderer();
      return { ...runtimeState };
    });

    ipcMain.handle('ext:toggle-picker', async (_e, active) => {
      const next = typeof active === 'boolean' ? active : !runtimeState.pickerActive;
      runtimeState.pickerActive = next;
      ipcBridge.broadcast({ type: 'TOGGLE_PICKER', active: next });
      pushStateToRenderer();
      return next;
    });

    ipcMain.handle('ext:set-viewport', async (_e, presetConfig) => {
      ipcBridge.broadcast({
        type: 'SET_VIEWPORT',
        tabId: runtimeState.activeTab.tabId,
        preset: presetConfig
      });
      return true;
    });

    ipcMain.handle('ext:scroll-to-comment', async (_e, comment) => {
      ipcBridge.broadcast({
        type: 'SCROLL_TO_COMMENT',
        tabId: runtimeState.activeTab.tabId,
        comment
      });
      return true;
    });

    ipcMain.handle('comments:update', async (_e, { siteFolder, commentId, patch }) => {
      const target = siteFolder || runtimeState.selectedSiteFolder;
      const saved = await storage.updateComment(runtimeState.mode, target, commentId, patch);
      await refreshSitesAndComments(target);
      pushStateToRenderer();
      if (saved) {
        ipcBridge.broadcast({
          type: 'COMMENTS_SYNC',
          mode: runtimeState.mode,
          siteFolder: saved.siteFolder,
          comments: saved.comments
        });
      }
      return { ...runtimeState };
    });

    ipcMain.handle('comments:delete', async (_e, { siteFolder, commentId }) => {
      const target = siteFolder || runtimeState.selectedSiteFolder;
      const saved = await storage.deleteComment(runtimeState.mode, target, commentId);
      await refreshSitesAndComments(target);
      pushStateToRenderer();
      if (saved) {
        ipcBridge.broadcast({
          type: 'COMMENTS_SYNC',
          mode: runtimeState.mode,
          siteFolder: saved.siteFolder,
          comments: saved.comments
        });
      }
      return { ...runtimeState };
    });

    ipcMain.handle('app:open-explorer-popup', async () => {
      await openExplorerPopup();
      return true;
    });

    ipcMain.handle('explorer:get-data', async (_e, mode) => {
      const targetMode = storage.normalizeMode(mode || runtimeState.mode);
      const allSites = await storage.listSites(targetMode);
      return {
        mode: targetMode,
        sites: allSites.filter((s) => s.count > 0)
      };
    });

    ipcMain.handle('explorer:get-site-comments', async (_e, { mode, siteFolder }) => {
      const targetMode = storage.normalizeMode(mode || runtimeState.mode);
      return storage.loadSiteData(targetMode, siteFolder);
    });

    ipcMain.handle('explorer:close', () => {
      if (explorerWindow && !explorerWindow.isDestroyed()) {
        explorerWindow.close();
      }
    });

    ipcMain.handle('app:open-data-folder', async (_e, { mode, siteFolder }) => {
      const targetDir = siteFolder
        ? storage.getSiteDir(mode || runtimeState.mode, siteFolder)
        : path.join(storage.dataDir, storage.normalizeMode(mode || runtimeState.mode));
      await shell.openPath(targetDir);
      return targetDir;
    });

    ipcMain.handle('app:open-settings-popup', async () => {
      await openSettingsPopup();
      return true;
    });

    ipcMain.handle('settings:update', async (_e, partial) => {
      const saved = await storage.saveConfig(partial || {});
      const prevDock = runtimeState.dockSide;
      const prevWidth = runtimeState.width;

      runtimeState.mode = saved.mode;
      runtimeState.dockSide = saved.dockSide;
      runtimeState.autoReveal = saved.autoReveal;
      runtimeState.pinnedOpen = saved.pinnedOpen;
      runtimeState.commentModuleEnabled = saved.commentModuleEnabled;
      runtimeState.commentTrigger = saved.commentTrigger;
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
          const mat = saved.material === 'mica' ? 'mica' : saved.material === 'acrylic' ? 'acrylic' : 'none';
          try {
            mainWindow.setBackgroundMaterial(mat);
          } catch {
          }
        }
        if (prevDock !== saved.dockSide || prevWidth !== saved.width) {
          const workArea = getTargetWorkArea();
          const x = saved.dockSide === 'left' ? workArea.x : workArea.x + workArea.width - saved.width;
          mainWindow.setBounds({ x, y: workArea.y, width: saved.width, height: workArea.height });
        }
      }

      if (saved.commentModuleEnabled) {
        if (!ipcBridge.wss) ipcBridge.start();
      } else {
        runtimeState.connected = false;
        runtimeState.pickerActive = false;
        runtimeState.activeSurface = 'bookmarks';
        ipcBridge.stop();
      }

      pushStateToRenderer();
      return { ...runtimeState };
    });

    ipcMain.handle('bookmarks:save-all', async (_e, items) => {
      runtimeState.bookmarks = await storage.saveBookmarks(Array.isArray(items) ? items : []);
      pushStateToRenderer();
      return runtimeState.bookmarks;
    });

    ipcMain.handle('plugins:get-overview', async () => {
      const overview = await pluginManager.getPluginOverview();
      runtimeState.installedModules = overview.installed;
      const commentPlug = overview.installed.find((p) => p.id === 'web-html-tag-commits');
      runtimeState.extensionPath = commentPlug?.extensionPath || '';
      return overview;
    });

    ipcMain.handle('plugins:install', async (_e, pluginId) => {
      const installedPlug = await pluginManager.installPluginFromGitHub(pluginId);
      const overview = await pluginManager.getPluginOverview();
      runtimeState.installedModules = overview.installed;
      if (pluginId === 'web-html-tag-commits') {
        runtimeState.extensionPath = installedPlug.extensionPath || '';
        await storage.saveConfig({ commentModuleEnabled: true });
        runtimeState.commentModuleEnabled = true;
        if (!ipcBridge.wss) ipcBridge.start();
      }
      pushStateToRenderer();
      return overview;
    });

    ipcMain.handle('plugins:uninstall', async (_e, { pluginId, category }) => {
      await pluginManager.uninstallPlugin(pluginId, category || 'Browser');
      const overview = await pluginManager.getPluginOverview();
      runtimeState.installedModules = overview.installed;
      if (pluginId === 'web-html-tag-commits') {
        runtimeState.extensionPath = '';
        await storage.saveConfig({ commentModuleEnabled: false });
        runtimeState.commentModuleEnabled = false;
        runtimeState.connected = false;
        runtimeState.pickerActive = false;
        runtimeState.activeSurface = 'bookmarks';
        ipcBridge.stop();
      }
      pushStateToRenderer();
      return overview;
    });

    ipcMain.handle('plugins:toggle-enabled', async (_e, { pluginId, enabled }) => {
      if (pluginId === 'web-html-tag-commits') {
        const next = Boolean(enabled);
        await storage.saveConfig({ commentModuleEnabled: next });
        runtimeState.commentModuleEnabled = next;
        if (next) {
          if (!ipcBridge.wss) ipcBridge.start();
        } else {
          runtimeState.connected = false;
          runtimeState.pickerActive = false;
          runtimeState.activeSurface = 'bookmarks';
          ipcBridge.stop();
        }
        pushStateToRenderer();
      }
      return { ...runtimeState };
    });

    ipcMain.handle('app:copy-text', (_e, text) => {
      clipboard.writeText(String(text || ''));
      return true;
    });

    ipcMain.handle('app:open-path', async (_e, targetPath) => {
      if (targetPath) await shell.openPath(targetPath);
      return true;
    });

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
        backgroundColor: '#00000000',
        backgroundMaterial: 'acrylic',
        alwaysOnTop: true,
        resizable: false,
        hasShadow: true,
        title: 'SchönebergerBar Update',
        icon: path.join(APP_INSTALL_DIR, 'assets', 'logo.ico'),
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

    async function checkForGitHubUpdate(openDialogIfNew = false) {
      try {
        const res = await fetch('https://api.github.com/repos/niklas-schoeneberg/SchoenebergerBar/releases/latest', {
          headers: { 'User-Agent': 'SchoenebergerBar-App' }
        });
        if (!res.ok) return { hasRelease: false, currentVersion: app.getVersion() };
        const data = await res.json();
        const latest = String(data.tag_name || '').replace(/^v/i, '');
        const current = app.getVersion();
        const updateAvailable = Boolean(latest && isNewerVersion(latest, current));
        const assets = Array.isArray(data.assets) ? data.assets : [];
        const installerAsset = assets.find((a) => /installer\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));
        const info = {
          hasRelease: Boolean(latest),
          latestVersion: latest,
          currentVersion: current,
          updateAvailable,
          releaseNotes: data.body || '',
          releaseUrl: data.html_url || '',
          installerUrl: installerAsset?.browser_download_url || '',
          installerName: installerAsset?.name || 'SchönebergerBar-Installer.exe'
        };
        pendingUpdateInfo = info;
        if (updateAvailable && openDialogIfNew) {
          await openUpdateDialog();
        }
        return info;
      } catch (err) {
        return { hasRelease: false, currentVersion: app.getVersion(), error: err.message };
      }
    }

    ipcMain.handle('app:check-updates', async (_e, showDialog) => {
      return checkForGitHubUpdate(Boolean(showDialog));
    });

    ipcMain.handle('app:get-pending-update', () => pendingUpdateInfo);

    ipcMain.handle('app:close-update-dialog', () => {
      if (updateWindow && !updateWindow.isDestroyed()) {
        updateWindow.close();
      }
    });

    let downloadedInstallerPath = null;

    ipcMain.handle('app:start-in-app-update', async () => {
      if (!pendingUpdateInfo) return { ok: false, error: 'Keine Update-Daten' };
      if (!pendingUpdateInfo.installerUrl) {
        if (pendingUpdateInfo.releaseUrl) await shell.openExternal(pendingUpdateInfo.releaseUrl);
        return { ok: true, external: true };
      }
      try {
        const res = await fetch(pendingUpdateInfo.installerUrl, {
          headers: { 'User-Agent': 'SchoenebergerBar-App' }
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const total = Number(res.headers.get('content-length')) || 0;
        const destPath = path.join(app.getPath('temp'), 'SchoenebergerBar-Update.exe');
        const ws = fs.createWriteStream(destPath);
        const reader = res.body.getReader();
        let loaded = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          ws.write(Buffer.from(value));
          loaded += value.length;
          const percent = total ? Math.round((loaded / total) * 100) : 50;
          if (updateWindow && !updateWindow.isDestroyed()) {
            updateWindow.webContents.send('update:progress', { percent, statusText: `${percent} %` });
          }
        }
        await new Promise((resolve) => ws.end(resolve));
        downloadedInstallerPath = destPath;
        if (updateWindow && !updateWindow.isDestroyed()) {
          updateWindow.webContents.send('update:progress', { percent: 100, statusText: 'Bereit', readyForRestart: true });
        }
        return { ok: true, readyForRestart: true };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    });

    ipcMain.handle('app:apply-update-and-restart', async () => {
      if (!downloadedInstallerPath) return { ok: false, error: 'Kein Update geladen' };
      const pid = process.pid;
      const installer = downloadedInstallerPath.replace(/'/g, "''");
      const exePath = process.execPath.replace(/'/g, "''");
      const argsPart = app.isPackaged ? '' : ` -ArgumentList '${APP_INSTALL_DIR.replace(/'/g, "''")}'`;
      const psCmd = `Wait-Process -Id ${pid} -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 300; Start-Process -FilePath '${installer}' -ArgumentList '/S' -Wait; Start-Process -FilePath '${exePath}'${argsPart}; Remove-Item -Path '${installer}' -Force -ErrorAction SilentlyContinue`;
      const child = spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psCmd], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
      isQuitting = true;
      app.quit();
      return { ok: true };
    });

    setTimeout(() => {
      checkForGitHubUpdate(true);
    }, 2500);

    ipcMain.handle('app:open-feedback', async (_e, payload) => {
      const type = payload?.type === 'feature' ? 'feature' : 'bug';
      const template = type === 'feature' ? 'feature_request.yml' : 'bug_report.yml';
      const prefix = type === 'feature' ? '[Feature]: ' : '[Bug]: ';
      const title = prefix + String(payload?.title || '').trim();
      const area = String(payload?.area || 'SchönebergerBar (Core)');
      const description = String(payload?.description || '').trim();
      const mods = (runtimeState.installedModules || []).map((m) => `${m.id}@${m.version}`).join(', ') || 'Keine (Standalone)';
      const versionInfo = `SchönebergerBar v${app.getVersion()} · Windows ${os.release()} · Module: ${mods}`;

      const params = new URLSearchParams({
        template,
        title,
        area,
        description
      });
      if (type === 'bug') {
        params.set('version', versionInfo);
      }

      const url = `https://github.com/niklas-schoeneberg/SchoenebergerBar/issues/new?${params.toString()}`;
      await shell.openExternal(url);
      return url;
    });

    ipcMain.handle('app:open-issues', async () => {
      await shell.openExternal('https://github.com/niklas-schoeneberg/SchoenebergerBar/issues');
      return true;
    });

    ipcMain.handle('app:copy-extension-path', () => {
      clipboard.writeText(runtimeState.extensionPath);
      return runtimeState.extensionPath;
    });

    ipcMain.handle('settings:close', () => {
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.close();
      }
    });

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

    ipcMain.handle('bookmarks:add', async (_e, item) => {
      runtimeState.bookmarks = await storage.addBookmark(item || {});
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

    ipcMain.handle('bookmarks:open', async (_e, item) => {
      if (!item?.target) return false;
      if (item.type === 'link' && /^https?:\/\//i.test(item.target)) {
        await shell.openExternal(item.target);
      } else {
        await shell.openPath(item.target);
      }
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
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  if (cursorPollTimer) clearInterval(cursorPollTimer);
  if (fgWatcher && !fgWatcher.killed) fgWatcher.kill();
  ipcBridge?.stop();
});
