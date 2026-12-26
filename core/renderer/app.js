const SVG_ICONS = {
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  group: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/></svg>',
  briefcase: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
  monitor: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  puzzle: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>'
};

let currentState = null;
let inlineMode = null;
let loadedPluginUrl = '';

const el = {
  btnPin: document.getElementById('btnPin'),
  btnHide: document.getElementById('btnHide'),
  bookmarksSurface: document.getElementById('bookmarksSurface'),
  pluginFrame: document.getElementById('pluginFrame'),
  btnAddBookmark: document.getElementById('btnAddBookmark'),
  addMenu: document.getElementById('addMenu'),
  addFileBtn: document.getElementById('addFileBtn'),
  addFolderBtn: document.getElementById('addFolderBtn'),
  addLinkBtn: document.getElementById('addLinkBtn'),
  addGroupBtn: document.getElementById('addGroupBtn'),
  addSepBtn: document.getElementById('addSepBtn'),
  inlineForm: document.getElementById('inlineForm'),
  inlineName: document.getElementById('inlineName'),
  inlineTarget: document.getElementById('inlineTarget'),
  inlineSave: document.getElementById('inlineSave'),
  inlineCancel: document.getElementById('inlineCancel'),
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
    btn.innerHTML = SVG_ICONS[iconName] || SVG_ICONS.puzzle;
    btn.addEventListener('click', () => {
      if (pluginId && elementId) {
        window.sidebarAPI.invokePlugin(pluginId, 'run-element', elementId);
      }
    });
  } else {
    btn.innerHTML = SVG_ICONS[item.type] || SVG_ICONS.link;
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

function renderBookmarks(items) {
  el.bookmarksList.innerHTML = '';
  const topLevel = items.filter((i) => !i.parentId);

  topLevel.forEach((item) => {
    el.bookmarksList.appendChild(createBookmarkRow(item));
    if (item.type === 'group' && !item.collapsed) {
      const children = items.filter((c) => c.parentId === item.id);
      if (children.length > 0) {
        const sub = document.createElement('div');
        sub.className = 'bm-group-children';
        children.forEach((child) => sub.appendChild(createBookmarkRow(child)));
        el.bookmarksList.appendChild(sub);
      }
    }
  });
}

el.btnAddBookmark.addEventListener('click', () => {
  el.addMenu.hidden = !el.addMenu.hidden;
  el.inlineForm.hidden = true;
});

el.addFileBtn.addEventListener('click', async () => {
  el.addMenu.hidden = true;
  const filePath = await window.sidebarAPI.pickFile();
  if (filePath) {
    const label = filePath.split(/[\\/]/).pop() || filePath;
    await window.sidebarAPI.addBookmark({ type: 'file', label, target: filePath });
  }
});

el.addFolderBtn.addEventListener('click', async () => {
  el.addMenu.hidden = true;
  const dirPath = await window.sidebarAPI.pickFolder();
  if (dirPath) {
    const label = dirPath.split(/[\\/]/).pop() || dirPath;
    await window.sidebarAPI.addBookmark({ type: 'folder', label, target: dirPath });
  }
});

el.addLinkBtn.addEventListener('click', () => {
  inlineMode = 'link';
  el.addMenu.hidden = true;
  el.inlineName.value = '';
  el.inlineTarget.value = 'https://';
  el.inlineTarget.hidden = false;
  el.inlineForm.hidden = false;
  el.inlineName.focus();
});

el.addGroupBtn.addEventListener('click', () => {
  inlineMode = 'group';
  el.addMenu.hidden = true;
  el.inlineName.value = '';
  el.inlineTarget.value = '';
  el.inlineTarget.hidden = true;
  el.inlineForm.hidden = false;
  el.inlineName.focus();
});

el.addSepBtn.addEventListener('click', async () => {
  el.addMenu.hidden = true;
  await window.sidebarAPI.addBookmark({ type: 'separator' });
});

el.inlineSave.addEventListener('click', async () => {
  const label = el.inlineName.value.trim();
  const target = el.inlineTarget.value.trim();
  if (!label && !target) return;
  await window.sidebarAPI.addBookmark({
    type: inlineMode || 'link',
    label: label || target,
    target: inlineMode === 'group' ? '' : target
  });
  el.inlineForm.hidden = true;
});

el.inlineCancel.addEventListener('click', () => {
  el.inlineForm.hidden = true;
});

el.btnPin.addEventListener('click', () => {
  window.sidebarAPI.setPinnedOpen(!currentState?.pinnedOpen);
});

el.btnHide.addEventListener('click', () => window.sidebarAPI.hideToTray());

window.sidebarAPI.onStateUpdate(renderState);
window.sidebarAPI.getInitialState().then(renderState);
