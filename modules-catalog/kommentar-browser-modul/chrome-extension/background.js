const IPC_URL = 'ws://127.0.0.1:48721';

let socket = null;
let reconnectTimer = null;
const attachedTabs = new Set();

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab || null;
}

async function ensureContentScript(tabId) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch {
    try {
      await chrome.scripting.insertCSS({ target: { tabId }, files: ['content.css'] });
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    } catch {
      // Restricted chrome:// or edge:// page
    }
  }
}

async function sendToSidebar(payload) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

async function notifyActiveTabChanged() {
  const tab = await getActiveTab();
  if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) return;
  const { pickerActive = false } = await chrome.storage.session.get('pickerActive');
  await sendToSidebar({
    type: 'ACTIVE_TAB_CHANGED',
    tabId: tab.id,
    url: tab.url,
    title: tab.title || '',
    pickerActive
  });
}

async function applyViewportCDP(tabId, preset) {
  const targetTab = tabId || (await getActiveTab())?.id;
  if (!targetTab) return;

  const target = { tabId: targetTab };

  try {
    if (preset.preset === 'desktop') {
      if (attachedTabs.has(targetTab)) {
        await chrome.debugger.sendCommand(target, 'Emulation.clearDeviceMetricsOverride');
        await chrome.debugger.sendCommand(target, 'Emulation.setTouchEmulationEnabled', { enabled: false });
        await chrome.debugger.detach(target);
        attachedTabs.delete(targetTab);
      }
      await sendToSidebar({
        type: 'VIEWPORT_CHANGED',
        viewport: {
          preset: 'desktop',
          width: 0,
          height: 0,
          mobile: false,
          debuggerAttached: false
        }
      });
    } else {
      if (!attachedTabs.has(targetTab)) {
        await chrome.debugger.attach(target, '1.3');
        attachedTabs.add(targetTab);
      }
      await chrome.debugger.sendCommand(target, 'Emulation.setDeviceMetricsOverride', {
        width: preset.width,
        height: preset.height,
        deviceScaleFactor: preset.deviceScaleFactor || 1,
        mobile: Boolean(preset.mobile)
      });
      await chrome.debugger.sendCommand(target, 'Emulation.setTouchEmulationEnabled', {
        enabled: Boolean(preset.mobile)
      });

      await sendToSidebar({
        type: 'VIEWPORT_CHANGED',
        viewport: {
          preset: preset.preset,
          width: preset.width,
          height: preset.height,
          mobile: Boolean(preset.mobile),
          debuggerAttached: true
        }
      });
    }

    await ensureContentScript(targetTab);
    try {
      await chrome.tabs.sendMessage(targetTab, { type: 'REPOSITION_PINS' });
    } catch {
      // ignore
    }
  } catch (err) {
    console.warn('[CDP] Viewport switch error:', err.message);
  }
}

async function updatePickerBadge(active) {
  try {
    await chrome.action.setBadgeText({ text: active ? 'ON' : '' });
    if (active) {
      await chrome.action.setBadgeBackgroundColor({ color: '#14b8a6' });
    }
  } catch {
    // ignore
  }
}

async function setPickerForTab(tabId, active) {
  const next = Boolean(active);
  await chrome.storage.session.set({ pickerActive: next });
  await updatePickerBadge(next);
  if (tabId) {
    await ensureContentScript(tabId);
    try {
      await chrome.tabs.sendMessage(tabId, { type: 'SET_PICKER', active: next });
    } catch {
      // ignore
    }
  }
  await sendToSidebar({ type: 'PICKER_STATE_CHANGED', active: next });
}

chrome.action.onClicked.addListener(async (tab) => {
  connectWebSocket();
  const { pickerActive = false } = await chrome.storage.session.get('pickerActive');
  await setPickerForTab(tab?.id, !pickerActive);
});

async function handleSidebarMessage(msg) {
  switch (msg.type) {
    case 'TOGGLE_PICKER': {
      const tab = await getActiveTab();
      await setPickerForTab(tab?.id, Boolean(msg.active));
      break;
    }

    case 'SET_VIEWPORT': {
      await applyViewportCDP(msg.tabId, msg.preset);
      break;
    }

    case 'COMMENTS_SYNC': {
      const tab = await getActiveTab();
      if (tab?.id) {
        await ensureContentScript(tab.id);
        try {
          await chrome.tabs.sendMessage(tab.id, {
            type: 'COMMENTS_SYNC',
            mode: msg.mode,
            comments: msg.comments || []
          });
        } catch {
          // ignore
        }
      }
      break;
    }

    case 'SCROLL_TO_COMMENT': {
      const tab = msg.tabId ? { id: msg.tabId } : await getActiveTab();
      if (tab?.id) {
        await ensureContentScript(tab.id);
        try {
          await chrome.tabs.sendMessage(tab.id, {
            type: 'SCROLL_TO_COMMENT',
            comment: msg.comment
          });
        } catch {
          // ignore
        }
      }
      break;
    }

    default:
      break;
  }
}

function connectWebSocket() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    socket = new WebSocket(IPC_URL);

    socket.addEventListener('open', async () => {
      const tab = await getActiveTab();
      const { pickerActive = false } = await chrome.storage.session.get('pickerActive');
      await sendToSidebar({
        type: 'HELLO',
        tabId: tab?.id || null,
        url: tab?.url || '',
        title: tab?.title || '',
        pickerActive
      });
    });

    socket.addEventListener('message', async (event) => {
      try {
        const msg = JSON.parse(event.data);
        await handleSidebarMessage(msg);
      } catch (err) {
        console.warn('[IPC] Message parse error:', err.message);
      }
    });

    socket.addEventListener('close', () => {
      socket = null;
      scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      socket = null;
      scheduleReconnect();
    });
  } catch {
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWebSocket();
  }, 2500);
}

chrome.debugger.onDetach.addListener(async (source) => {
  if (source.tabId) attachedTabs.delete(source.tabId);
  await sendToSidebar({
    type: 'VIEWPORT_CHANGED',
    viewport: {
      preset: 'desktop',
      width: 0,
      height: 0,
      mobile: false,
      debuggerAttached: false
    }
  });
});

chrome.tabs.onActivated.addListener(async () => {
  connectWebSocket();
  await notifyActiveTabChanged();
});

chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    connectWebSocket();
    await notifyActiveTabChanged();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    connectWebSocket();

    if (message.type === 'COMMENT_CREATED') {
      await sendToSidebar({
        type: 'COMMENT_CREATED',
        url: sender.tab?.url || message.url,
        comment: message.comment
      });
      sendResponse({ ok: true });
      return;
    }

    if (message.type === 'PICKER_STATE_CHANGED') {
      const next = Boolean(message.active);
      await chrome.storage.session.set({ pickerActive: next });
      await updatePickerBadge(next);
      await sendToSidebar({
        type: 'PICKER_STATE_CHANGED',
        active: next
      });
      sendResponse({ ok: true });
      return;
    }

    if (message.type === 'REQUEST_COMMENTS') {
      await sendToSidebar({
        type: 'REQUEST_COMMENTS',
        url: sender.tab?.url || message.url
      });
      sendResponse({ ok: true });
      return;
    }

    if (message.type === 'GET_STATUS') {
      const { pickerActive = false } = await chrome.storage.session.get('pickerActive');
      sendResponse({
        connected: Boolean(socket && socket.readyState === WebSocket.OPEN),
        pickerActive
      });
      return;
    }

    if (message.type === 'POPUP_TOGGLE_PICKER') {
      const tab = await getActiveTab();
      const next = Boolean(message.active);
      await chrome.storage.session.set({ pickerActive: next });
      if (tab?.id) {
        await ensureContentScript(tab.id);
        await chrome.tabs.sendMessage(tab.id, { type: 'SET_PICKER', active: next });
      }
      await sendToSidebar({ type: 'PICKER_STATE_CHANGED', active: next });
      sendResponse({ ok: true, pickerActive: next });
      return;
    }

    sendResponse({ ok: false });
  })();
  return true;
});

chrome.alarms.create('ipc-keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'ipc-keepalive') {
    connectWebSocket();
  }
});

connectWebSocket();
