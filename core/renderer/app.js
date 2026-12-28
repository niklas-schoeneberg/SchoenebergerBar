const SVG_ICONS = {
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  group: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/></svg>',
  program: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>',
  gamepad: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect x="2" y="6" width="20" height="12" rx="4"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  briefcase: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
  monitor: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
  cpu: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>',
  'hard-drive': '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="22" y1="12" x2="2" y2="12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" y1="16" x2="6.01" y2="16"/><line x1="10" y1="16" x2="10.01" y2="16"/></svg>',
  battery: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="6" width="18" height="12" rx="2"/><line x1="23" y1="13" x2="23" y2="11"/></svg>',
  activity: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  puzzle: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>'
};

let currentState = null;
let loadedPluginUrl = '';

const el = {
  btnPin: document.getElementById('btnPin'),
  btnHide: document.getElementById('btnHide'),
  bookmarksSurface: document.getElementById('bookmarksSurface'),
  pluginFrame: document.getElementById('pluginFrame'),
  btnAddBookmark: document.getElementById('btnAddBookmark'),
  bookmarksList: document.getElementById('bookmarksList')
};

function hexToChannels(hex) {
  const clean = String(hex || '#006666').replace('#', '');
  if (clean.length !== 6) return [0, 102, 102];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0
  ];
}

function mixRgb(rgb1, rgb2, weight) {
  return [
    Math.round(rgb1[0] * (1 - weight) + rgb2[0] * weight),
    Math.round(rgb1[1] * (1 - weight) + rgb2[1] * weight),
    Math.round(rgb1[2] * (1 - weight) + rgb2[2] * weight)
  ];
}

function renderState(state) {
  currentState = state;
  const rootStyle = document.documentElement.style;
  const accentRgb = hexToChannels(state.accentColor);
  const baseDarkRgb = [30, 41, 59];
  const accentFactor = Math.min(100, Math.max(0, state.saturation ?? 22)) / 100;
  const intensityFactor = Math.min(1, Math.max(0, typeof state.glassOpacity === 'number' ? state.glassOpacity : 0.78));
  const mat = state.material || 'acrylic';

  rootStyle.setProperty('--accent-rgb', `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`);
  rootStyle.setProperty('--effect-rgb', `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}`);

  let bg = '';
  let backdrop = 'none';
  let border = '1px solid rgba(255, 255, 255, 0.25)';
  let noiseOpacity = '0';
  let alpha = 0.26;

  if (mat === 'glass') {
    const blurPx = (intensityFactor * 28).toFixed(1);
    const saturate = Math.round(100 + intensityFactor * 80);
    alpha = +(0.12 + accentFactor * 0.65).toFixed(2);
    const borderAlpha = (0.15 + intensityFactor * 0.35).toFixed(2);
    bg = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${alpha})`;
    backdrop = `blur(${blurPx}px) saturate(${saturate}%)`;
    border = `1px solid rgba(255, 255, 255, ${borderAlpha})`;
  } else if (mat === 'acrylic') {
    const blurPx = (10 + intensityFactor * 36).toFixed(1);
    const saturate = Math.round(120 + intensityFactor * 100);
    alpha = +(0.28 + accentFactor * 0.55).toFixed(2);
    noiseOpacity = (0.15 + intensityFactor * 0.65).toFixed(2);
    bg = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${alpha})`;
    backdrop = `blur(${blurPx}px) saturate(${saturate}%)`;
    border = '1px solid rgba(255, 255, 255, 0.25)';
  } else if (mat === 'solid') {
    const mixed = mixRgb(baseDarkRgb, accentRgb, accentFactor);
    alpha = +(0.60 + intensityFactor * 0.40).toFixed(2);
    bg = `rgba(${mixed[0]}, ${mixed[1]}, ${mixed[2]}, ${alpha})`;
    backdrop = 'none';
    border = '1px solid rgba(255, 255, 255, 0.15)';
  } else {
    alpha = +(0.08 + accentFactor * 0.65).toFixed(2);
    bg = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${alpha})`;
    backdrop = 'none';
    border = '1px solid rgba(255, 255, 255, 0.18)';
  }

  rootStyle.setProperty('--glass-alpha', String(alpha));
  rootStyle.setProperty('--shell-bg', bg);
  rootStyle.setProperty('--shell-backdrop', backdrop);
  rootStyle.setProperty('--shell-border', border);
  rootStyle.setProperty('--noise-opacity', noiseOpacity);
  document.documentElement.dataset.material = mat;

  el.btnPin.classList.toggle('active', Boolean(state.pinnedOpen));

  const pluginUrl = state.activePluginSurface?.sidebarUrl || '';
  if (pluginUrl) {
    el.bookmarksSurface.hidden = true;
    el.pluginFrame.hidden = false;
    if (loadedPluginUrl !== pluginUrl) {
      loadedPluginUrl = pluginUrl;
      el.pluginFrame.src = pluginUrl;
    }
    return;
  }

  el.pluginFrame.hidden = true;
  el.bookmarksSurface.hidden = false;
  renderBookmarks(state.bookmarks || []);
}

function createBookmarkRow(item) {
  if (item.type === 'separator') {
    const wrap = document.createElement('div');
    wrap.className = 'bm-row';
    const hr = document.createElement('hr');
    hr.className = 'bm-sep';
    hr.style.width = '100%';
    const del = document.createElement('button');
    del.className = 'bm-del';
    del.textContent = '×';
    del.title = 'Trennlinie entfernen';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      window.sidebarAPI.deleteBookmark(item.id);
    });
    wrap.append(hr, del);
    return wrap;
  }

  const wrap = document.createElement('div');
  wrap.className = 'bm-row';

  const btn = document.createElement('button');
  btn.className = 'mono-btn';
  btn.type = 'button';
  btn.title = item.label ? `${item.label}${item.target ? ' · ' + item.target : ''}` : item.target || 'Ordner';

  if (item.type === 'plugin-item') {
    const [pluginId, elementId, iconName] = String(item.target || '').split('::');
    const key = `${pluginId}::${elementId}`;
    btn.dataset.pluginKey = key;
    btn.dataset.iconName = iconName || 'puzzle';
    applyPluginButtonDisplay(btn, currentState?.pluginElementDisplays?.[key]);
    btn.addEventListener('click', () => {
      if (pluginId && elementId) {
        window.sidebarAPI.invokePlugin(pluginId, 'run-element', elementId);
      }
    });
  } else {
    if (item.icon) {
      const img = document.createElement('img');
      img.className = 'bm-icon-img';
      img.src = item.icon;
      img.alt = '';
      btn.appendChild(img);
    } else {
      btn.innerHTML = SVG_ICONS[item.iconKey || item.type] || SVG_ICONS.link;
    }
    if (item.type === 'group') {
      btn.addEventListener('click', () => {
        window.sidebarAPI.updateBookmark(item.id, { collapsed: !item.collapsed });
      });
    } else {
      btn.addEventListener('click', () => {
        window.sidebarAPI.openBookmark(item);
      });
    }
  }

  const del = document.createElement('button');
  del.className = 'bm-del';
  del.textContent = '×';
  del.title = 'Entfernen';
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    window.sidebarAPI.deleteBookmark(item.id);
  });

  wrap.append(btn, del);
  return wrap;
}

function renderBookmarks(items, parentId = null, container = el.bookmarksList) {
  if (!parentId) container.innerHTML = '';
  const levelItems = items.filter((i) => (i.parentId || null) === parentId);

  levelItems.forEach((item) => {
    container.appendChild(createBookmarkRow(item));
    if (item.type === 'group' && !item.collapsed) {
      const children = items.filter((c) => c.parentId === item.id);
      if (children.length > 0) {
        const sub = document.createElement('div');
        sub.className = 'bm-group-children';
        renderBookmarks(items, item.id, sub);
        container.appendChild(sub);
      }
    }
  });
}

el.btnAddBookmark.addEventListener('click', () => {
  window.sidebarAPI.openSettingsPopup('sidebar');
});

el.btnPin.addEventListener('click', () => {
  window.sidebarAPI.setPinnedOpen(!currentState?.pinnedOpen);
});

el.btnHide.addEventListener('click', () => window.sidebarAPI.hideToTray());

function applyPluginButtonDisplay(btn, disp) {
  if (disp && disp.text) {
    btn.classList.add('live-tile');
    btn.innerHTML = '';
    const mainSpan = document.createElement('span');
    mainSpan.className = 'live-main';
    mainSpan.textContent = disp.text;
    btn.appendChild(mainSpan);
    if (disp.subText) {
      const subSpan = document.createElement('span');
      subSpan.className = 'live-sub';
      subSpan.textContent = disp.subText;
      btn.appendChild(subSpan);
    }
    if (disp.title) btn.title = disp.title;
  } else {
    btn.classList.remove('live-tile');
    btn.innerHTML = SVG_ICONS[btn.dataset.iconName] || SVG_ICONS.puzzle;
  }
}

window.sidebarAPI.onPluginDisplays((displays) => {
  if (!currentState) currentState = {};
  currentState.pluginElementDisplays = displays || {};
  document.querySelectorAll('[data-plugin-key]').forEach((btn) => {
    applyPluginButtonDisplay(btn, currentState.pluginElementDisplays[btn.dataset.pluginKey]);
  });
});

window.sidebarAPI.onStateUpdate(renderState);
window.sidebarAPI.getInitialState().then(renderState);
