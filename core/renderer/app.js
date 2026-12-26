const VIEWPORT_PRESETS = {
  desktop: { preset: 'desktop', width: 0, height: 0, deviceScaleFactor: 0, mobile: false },
  laptop: { preset: 'laptop', width: 1280, height: 800, deviceScaleFactor: 1, mobile: false },
  tablet: { preset: 'tablet', width: 768, height: 1024, deviceScaleFactor: 2, mobile: true },
  mobile: { preset: 'mobile', width: 390, height: 844, deviceScaleFactor: 3, mobile: true }
};

const SVG_ICONS = {
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  group: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/></svg>'
};

let currentState = null;
let activeFilter = 'all';
let editingCommentId = null;
let inlineMode = null;

const el = {
  statusDot: document.getElementById('statusDot'),
  btnPin: document.getElementById('btnPin'),
  btnHide: document.getElementById('btnHide'),
  bookmarksSurface: document.getElementById('bookmarksSurface'),
  commentsSurface: document.getElementById('commentsSurface'),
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
  bookmarksList: document.getElementById('bookmarksList'),
  modeArbeit: document.getElementById('modeArbeit'),
  modePrivat: document.getElementById('modePrivat'),
  btnToggleViewportMenu: document.getElementById('btnToggleViewportMenu'),
  viewportDrawer: document.getElementById('viewportDrawer'),
  vpButtons: Array.from(document.querySelectorAll('.vp-btn')),
  siteSelect: document.getElementById('siteSelect'),
  btnOpenFolder: document.getElementById('btnOpenFolder'),
  btnTogglePicker: document.getElementById('btnTogglePicker'),
  filterSection: document.getElementById('filterSection'),
  filterTabs: Array.from(document.querySelectorAll('.filter-tab')),
  countAll: document.getElementById('countAll'),
  countOpen: document.getElementById('countOpen'),
  countDone: document.getElementById('countDone'),
  commentsList: document.getElementById('commentsList')
};

function hexToRgb(hex) {
  const clean = String(hex || '#006666').replace('#', '');
  if (clean.length !== 6) return '0, 102, 102';
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `${r}, ${g}, ${b}`;
}

function renderState(state) {
  currentState = state;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--accent-rgb', hexToRgb(state.accentColor));
  const mat = state.material || 'acrylic';
  const alpha = mat === 'solid' ? 1 : (typeof state.glassOpacity === 'number' ? state.glassOpacity : 0.18);
  const blur = mat === 'solid' ? '0px' : '28px';
  rootStyle.setProperty('--glass-alpha', String(alpha));
  rootStyle.setProperty('--glass-blur', blur);
  rootStyle.setProperty('--glass-sat', `${state.saturation ?? 165}%`);
  document.documentElement.dataset.material = mat;

  const showComments = Boolean(state.commentModuleEnabled) && state.activeSurface === 'comments';
  el.statusDot.hidden = !Boolean(state.commentModuleEnabled);
  el.statusDot.classList.toggle('connected', Boolean(state.connected));
  el.statusDot.title = state.connected
    ? `Verbunden: ${state.activeTab?.siteFolder || 'Browser'}`
    : 'Warte auf Browser…';

  el.btnPin.classList.toggle('active', Boolean(state.pinnedOpen));

  el.bookmarksSurface.hidden = showComments;
  el.commentsSurface.hidden = !showComments;

  if (!showComments) {
    renderBookmarks(state.bookmarks || []);
    return;
  }

  el.modeArbeit.classList.toggle('active', state.mode === 'Arbeit');
  el.modeArbeit.setAttribute('aria-selected', String(state.mode === 'Arbeit'));
  el.modePrivat.classList.toggle('active', state.mode === 'Privat');
  el.modePrivat.setAttribute('aria-selected', String(state.mode === 'Privat'));

  const vpPreset = state.viewport?.preset || 'desktop';
  el.vpButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === vpPreset);
  });

  el.btnTogglePicker.classList.toggle('active', Boolean(state.pickerActive));

  const sites = state.sites || [];
  const selected = state.selectedSiteFolder || '';
  const options = [];
  if (selected && !sites.some((s) => s.folder === selected)) {
    options.push({ folder: selected, count: 0 });
  }
  sites.forEach((s) => options.push(s));

  el.siteSelect.innerHTML = '';
  if (options.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '—';
    el.siteSelect.appendChild(opt);
  } else {
    for (const site of options) {
      const opt = document.createElement('option');
      opt.value = site.folder;
      opt.textContent = site.folder;
      if (site.folder === selected) opt.selected = true;
      el.siteSelect.appendChild(opt);
    }
  }

  const comments = state.comments || [];
  const hasComments = comments.length > 0;
  el.siteSelect.hidden = !hasComments;
  el.filterSection.hidden = !hasComments;
  el.commentsList.hidden = !hasComments;

  if (hasComments) {
    renderComments(comments);
  } else {
    el.commentsList.innerHTML = '';
  }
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

function renderComments(comments) {
  const openCount = comments.filter((c) => !c.resolved).length;
  const doneCount = comments.filter((c) => c.resolved).length;

  el.countAll.textContent = String(comments.length);
  el.countOpen.textContent = String(openCount);
  el.countDone.textContent = String(doneCount);

  const filtered = comments.filter((c) => {
    if (activeFilter === 'open') return !c.resolved;
    if (activeFilter === 'done') return Boolean(c.resolved);
    return true;
  });

  el.commentsList.innerHTML = '';
  filtered.forEach((comment) => {
    const card = document.createElement('article');
    card.className = `comment-card${comment.resolved ? ' resolved' : ''}`;

    const chip = document.createElement('button');
    chip.className = 'element-chip';
    chip.type = 'button';
    const tag = comment.element?.tagName || 'el';
    const idPart = comment.element?.id ? `#${comment.element.id}` : '';
    chip.textContent = `<${tag}${idPart}>`;
    chip.title = comment.element?.selector || 'Fokussieren';
    chip.addEventListener('click', () => window.sidebarAPI.scrollToComment(comment));
    card.appendChild(chip);

    if (editingCommentId === comment.id) {
      const textarea = document.createElement('textarea');
      textarea.className = 'comment-edit-area';
      textarea.value = comment.text;
      card.appendChild(textarea);

      const editActions = document.createElement('div');
      editActions.className = 'comment-actions';

      const saveBtn = document.createElement('button');
      saveBtn.className = 'mini-btn';
      saveBtn.innerHTML = SVG_ICONS.check;
      saveBtn.title = 'Speichern';
      saveBtn.addEventListener('click', async () => {
        await window.sidebarAPI.updateComment(currentState.selectedSiteFolder, comment.id, {
          text: textarea.value
        });
        editingCommentId = null;
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'mini-btn';
      cancelBtn.innerHTML = SVG_ICONS.close;
      cancelBtn.title = 'Abbrechen';
      cancelBtn.addEventListener('click', () => {
        editingCommentId = null;
        renderComments(currentState.comments || []);
      });

      editActions.append(saveBtn, cancelBtn);
      card.appendChild(editActions);
    } else {
      const body = document.createElement('p');
      body.className = 'comment-body';
      body.textContent = comment.text;
      card.appendChild(body);
    }

    const actions = document.createElement('div');
    actions.className = 'comment-actions';

    const editBtn = document.createElement('button');
    editBtn.className = 'mini-btn';
    editBtn.innerHTML = SVG_ICONS.edit;
    editBtn.title = 'Bearbeiten';
    editBtn.addEventListener('click', () => {
      editingCommentId = comment.id;
      renderComments(currentState.comments || []);
    });

    const resolveBtn = document.createElement('button');
    resolveBtn.className = `mini-btn resolve${comment.resolved ? ' done' : ''}`;
    resolveBtn.innerHTML = SVG_ICONS.check;
    resolveBtn.title = comment.resolved ? 'Wieder öffnen' : 'Erledigt';
    resolveBtn.addEventListener('click', () =>
      window.sidebarAPI.updateComment(currentState.selectedSiteFolder, comment.id, {
        resolved: !comment.resolved
      })
    );

    const delBtn = document.createElement('button');
    delBtn.className = 'mini-btn';
    delBtn.innerHTML = SVG_ICONS.trash;
    delBtn.title = 'Löschen';
    delBtn.addEventListener('click', () =>
      window.sidebarAPI.deleteComment(currentState.selectedSiteFolder, comment.id)
    );

    actions.append(editBtn, resolveBtn, delBtn);
    card.appendChild(actions);
    el.commentsList.appendChild(card);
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

el.modeArbeit.addEventListener('click', () => window.sidebarAPI.setMode('Arbeit'));
el.modePrivat.addEventListener('click', () => window.sidebarAPI.setMode('Privat'));

el.btnToggleViewportMenu.addEventListener('click', () => {
  const isOpen = el.btnToggleViewportMenu.getAttribute('aria-expanded') === 'true';
  el.btnToggleViewportMenu.setAttribute('aria-expanded', String(!isOpen));
  el.viewportDrawer.hidden = isOpen;
});

el.vpButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = VIEWPORT_PRESETS[btn.dataset.preset];
    if (preset) window.sidebarAPI.setViewport(preset);
  });
});

el.siteSelect.addEventListener('change', (e) => {
  if (e.target.value) window.sidebarAPI.selectSite(e.target.value);
});

el.btnOpenFolder.addEventListener('click', () => {
  window.sidebarAPI.openExplorerPopup();
});

el.btnTogglePicker.addEventListener('click', () => {
  window.sidebarAPI.togglePicker(!currentState?.pickerActive);
});

el.filterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeFilter = tab.dataset.filter;
    el.filterTabs.forEach((t) => t.classList.toggle('active', t === tab));
    if (currentState) renderComments(currentState.comments || []);
  });
});

el.btnPin.addEventListener('click', () => {
  window.sidebarAPI.setPinnedOpen(!currentState?.pinnedOpen);
});

el.btnHide.addEventListener('click', () => window.sidebarAPI.hideToTray());

window.sidebarAPI.onStateUpdate(renderState);
window.sidebarAPI.getInitialState().then(renderState);
