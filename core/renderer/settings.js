const TYPE_LABELS = {
  file: 'Datei',
  folder: 'Windows-Ordner',
  link: 'Link / URL',
  group: 'Seitenleisten-Ordner',
  program: 'Programm / Spiel',
  separator: 'Trennlinie',
  'plugin-item': 'Plugin-Element'
};

let currentState = null;
let inlineMode = null;
let dragSourceId = null;
let activePluginDetailId = null;
let lastPluginsOverview = null;
let editingBookmarkId = null;
let editingIconData = '';
let installedProgramsCache = null;
let progSortKey = '';
let progSortDir = 'none';

const el = {
  btnClose: document.getElementById('btnClose'),
  tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
  tabPanels: Array.from(document.querySelectorAll('.tab-panel')),
  chkAutostart: document.getElementById('chkAutostart'),
  chkStartMinimized: document.getElementById('chkStartMinimized'),
  selDockSide: document.getElementById('selDockSide'),
  valAppVersion: document.getElementById('valAppVersion'),
  updateStatusText: document.getElementById('updateStatusText'),
  btnCheckUpdates: document.getElementById('btnCheckUpdates'),
  rngSettingsOpacity: document.getElementById('rngSettingsOpacity'),
  valSettingsOpacity: document.getElementById('valSettingsOpacity'),
  selMaterial: document.getElementById('selMaterial'),
  opacityCard: document.getElementById('opacityCard'),
  rngOpacity: document.getElementById('rngOpacity'),
  valOpacity: document.getElementById('valOpacity'),
  rngWidth: document.getElementById('rngWidth'),
  valWidth: document.getElementById('valWidth'),
  clrAccent: document.getElementById('clrAccent'),
  valAccent: document.getElementById('valAccent'),
  rngSaturation: document.getElementById('rngSaturation'),
  valSaturation: document.getElementById('valSaturation'),
  chkAutoReveal: document.getElementById('chkAutoReveal'),
  chkPinnedOpen: document.getElementById('chkPinnedOpen'),
  rngRevealDelay: document.getElementById('rngRevealDelay'),
  valRevealDelay: document.getElementById('valRevealDelay'),
  rngHideDelay: document.getElementById('rngHideDelay'),
  valHideDelay: document.getElementById('valHideDelay'),
  edAddFile: document.getElementById('edAddFile'),
  edAddFolder: document.getElementById('edAddFolder'),
  edAddLink: document.getElementById('edAddLink'),
  edAddGroup: document.getElementById('edAddGroup'),
  edAddProgram: document.getElementById('edAddProgram'),
  edAddSep: document.getElementById('edAddSep'),
  edAddPlugin: document.getElementById('edAddPlugin'),
  edInlineForm: document.getElementById('edInlineForm'),
  edInlineName: document.getElementById('edInlineName'),
  edInlineTarget: document.getElementById('edInlineTarget'),
  edInlineSave: document.getElementById('edInlineSave'),
  edInlineCancel: document.getElementById('edInlineCancel'),
  edEditBox: document.getElementById('edEditBox'),
  edEditName: document.getElementById('edEditName'),
  edEditTargetWrap: document.getElementById('edEditTargetWrap'),
  edEditTarget: document.getElementById('edEditTarget'),
  edEditBrowse: document.getElementById('edEditBrowse'),
  edEditIconPreview: document.getElementById('edEditIconPreview'),
  edEditIconAuto: document.getElementById('edEditIconAuto'),
  edEditIconPick: document.getElementById('edEditIconPick'),
  edEditIconKey: document.getElementById('edEditIconKey'),
  edEditSave: document.getElementById('edEditSave'),
  edEditCancel: document.getElementById('edEditCancel'),
  edProgramPicker: document.getElementById('edProgramPicker'),
  progSearch: document.getElementById('progSearch'),
  progCloseBtn: document.getElementById('progCloseBtn'),
  progTableBody: document.getElementById('progTableBody'),
  edPluginDropdown: document.getElementById('edPluginDropdown'),
  edPluginModal: document.getElementById('edPluginModal'),
  pluginModalTitle: document.getElementById('pluginModalTitle'),
  pluginModalClose: document.getElementById('pluginModalClose'),
  pluginModalBody: document.getElementById('pluginModalBody'),
  editorList: document.getElementById('editorList'),
  btnClearBookmarks: document.getElementById('btnClearBookmarks'),
  btnRefreshPlugins: document.getElementById('btnRefreshPlugins'),
  pluginsSliderTrack: document.getElementById('pluginsSliderTrack'),
  btnPluginBack: document.getElementById('btnPluginBack'),
  pluginDetailTitle: document.getElementById('pluginDetailTitle'),
  pluginDetailVer: document.getElementById('pluginDetailVer'),
  pluginDetailBody: document.getElementById('pluginDetailBody'),
  installedPluginsList: document.getElementById('installedPluginsList'),
  installablePluginsList: document.getElementById('installablePluginsList'),
  fbTypeBug: document.getElementById('fbTypeBug'),
  fbTypeFeature: document.getElementById('fbTypeFeature'),
  fbArea: document.getElementById('fbArea'),
  fbTitle: document.getElementById('fbTitle'),
  fbDesc: document.getElementById('fbDesc'),
  btnOpenIssues: document.getElementById('btnOpenIssues'),
  btnSubmitFeedback: document.getElementById('btnSubmitFeedback'),
  welcomeNotesDetails: document.getElementById('welcomeNotesDetails'),
  welcomeNotesVer: document.getElementById('welcomeNotesVer'),
  welcomeNotesBody: document.getElementById('welcomeNotesBody'),
  infoNotesDetails: document.getElementById('infoNotesDetails'),
  infoNotesBody: document.getElementById('infoNotesBody')
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderNotesHtml(raw) {
  const text = String(raw || '').trim();
  if (!text) return '<span>Keine Versionshinweise verfügbar.</span>';
  const deMatch = text.match(/<details>\s*<summary>(?:<strong>)?DE[^<]*(?:<\/strong>)?<\/summary>([\s\S]*?)<\/details>/i);
  const block = deMatch ? deMatch[1] : text.replace(/<[^>]+>/g, '');
  const lines = block.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter((l) => l && !/^<br/i.test(l));
  let html = '';
  let inList = false;
  for (const line of lines) {
    const inline = escapeHtml(line.replace(/^#{1,3}\s+/, '').replace(/^[-*]\s+/, ''))
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');
    if (/^[-*]\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<div>${inline}</div>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

function switchToTab(target) {
  el.tabButtons.forEach((b) => {
    const active = b.dataset.tab === target;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  el.tabPanels.forEach((p) => {
    p.hidden = p.id !== `panel-${target}`;
  });
  if (target === 'plugins') {
    closePluginDetail();
    loadPluginsOverview();
  }
}

el.tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchToTab(btn.dataset.tab));
});

function applyState(state) {
  if (!state) return;
  currentState = state;

  const settingsPct = Math.round((state.settingsOpacity ?? 0.88) * 100);
  document.documentElement.style.setProperty('--settings-alpha', String(state.settingsOpacity ?? 0.88));
  if (el.rngSettingsOpacity) {
    el.rngSettingsOpacity.value = String(settingsPct);
    el.valSettingsOpacity.textContent = String(settingsPct);
  }

  el.chkAutostart.checked = Boolean(state.autostart);
  el.chkStartMinimized.checked = state.startMinimized !== false;
  el.selDockSide.value = state.dockSide === 'left' ? 'left' : 'right';
  if (state.appVersion) el.valAppVersion.textContent = state.appVersion;

  const mat = state.material || 'acrylic';
  el.selMaterial.value = mat;
  el.opacityCard.hidden = false;

  const pct = Math.round((state.glassOpacity ?? 0.78) * 100);
  el.rngOpacity.value = String(pct);
  el.valOpacity.textContent = String(pct);

  el.rngWidth.value = String(state.width || 52);
  el.valWidth.textContent = String(state.width || 52);

  el.clrAccent.value = state.accentColor || '#006666';
  el.valAccent.textContent = state.accentColor || '#006666';

  const sat = Math.min(100, Math.max(0, state.saturation ?? 22));
  el.rngSaturation.value = String(sat);
  el.valSaturation.textContent = String(sat);

  el.chkAutoReveal.checked = state.autoReveal !== false;
  el.chkPinnedOpen.checked = Boolean(state.pinnedOpen);
  el.rngRevealDelay.value = String(state.revealDelayMs ?? 60);
  el.valRevealDelay.textContent = String(state.revealDelayMs ?? 60);
  el.rngHideDelay.value = String(state.hideDelayMs ?? 220);
  el.valHideDelay.textContent = String(state.hideDelayMs ?? 220);

  renderEditorList(state.bookmarks || []);

  if (state.currentReleaseNotes) {
    el.infoNotesBody.innerHTML = renderNotesHtml(state.currentReleaseNotes);
  }

  if (state.justUpdatedVersion) {
    el.welcomeNotesDetails.hidden = false;
    el.welcomeNotesDetails.open = true;
    el.welcomeNotesVer.textContent = `v${state.justUpdatedVersion}`;
    el.welcomeNotesBody.innerHTML = renderNotesHtml(state.justUpdatedNotes || state.currentReleaseNotes);
    window.sidebarAPI.clearJustUpdated();
  }

  if (state.pendingSettingsTab) {
    const target = state.pendingSettingsTab;
    state.pendingSettingsTab = '';
    switchToTab(target);
    return;
  }

  const pluginsPanel = document.getElementById('panel-plugins');
  if (pluginsPanel && !pluginsPanel.hidden) {
    loadPluginsOverview();
  }
}

async function loadPluginsOverview() {
  const overview = await window.sidebarAPI.getPluginsOverview();
  lastPluginsOverview = overview;
  renderInstalledPlugins(overview.installed || []);
  renderInstallablePlugins(overview.installable || []);
  if (activePluginDetailId) {
    const activePlug = (overview.installed || []).find((p) => p.id === activePluginDetailId);
    if (activePlug) {
      renderPluginDetailContent(activePlug);
    } else {
      closePluginDetail();
    }
  }
}

function openPluginDetail(plug) {
  activePluginDetailId = plug.id;
  renderPluginDetailContent(plug);
  if (el.pluginsSliderTrack) {
    el.pluginsSliderTrack.classList.add('show-detail');
  }
}

function closePluginDetail() {
  activePluginDetailId = null;
  if (el.pluginsSliderTrack) {
    el.pluginsSliderTrack.classList.remove('show-detail');
  }
}

function renderPluginDetailContent(plug) {
  if (!el.pluginDetailBody) return;
  el.pluginDetailTitle.textContent = plug.name || plug.id;
  el.pluginDetailVer.textContent = `${plug.category || 'Allgemein'} · v${plug.version}`;
  el.pluginDetailBody.innerHTML = '';

  if (plug.status) {
    const statusCard = document.createElement('div');
    statusCard.className = 'setting-card';
    statusCard.innerHTML = `
      <div class="setting-info">
        <span class="setting-title">${escapeHtml(plug.status.label || 'Verbindungsstatus')}</span>
        <span class="setting-desc">${plug.status.ok ? 'Erweiterung ist aktiv und verbunden.' : 'Warte auf Verbindung der Browser-Erweiterung.'}</span>
      </div>
      <span class="status-badge ${plug.status.ok ? 'ok' : ''}">${escapeHtml(plug.status.text || '')}</span>
    `;
    el.pluginDetailBody.appendChild(statusCard);
  }

  if (plug.extensionPath) {
    const guide = document.createElement('div');
    guide.className = 'guided-setup-card';
    guide.innerHTML = `
      <div class="guided-setup-title">Geführte Installation der Browser-Erweiterung</div>
      <div class="guided-steps">
        <div class="guided-step">
          <span class="guided-step-num">1</span>
          <div>Öffne in Chrome, Edge oder Vivaldi die Seite <code>chrome://extensions</code> (bzw. <code>vivaldi://extensions</code>) und aktiviere oben rechts den <strong>Entwicklermodus</strong>.</div>
        </div>
        <div class="guided-step">
          <span class="guided-step-num">2</span>
          <div>Klicke auf <strong>Entpackte Erweiterung laden</strong> und füge diesen Ordner-Pfad ein:</div>
        </div>
      </div>
      <div class="guided-path-box">${escapeHtml(plug.extensionPath)}</div>
    `;

    const btnRow = document.createElement('div');
    btnRow.className = 'module-subrow';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'tool-btn primary';
    copyBtn.textContent = 'Erweiterungs-Pfad kopieren';
    copyBtn.addEventListener('click', async () => {
      await window.sidebarAPI.copyText(plug.extensionPath);
      copyBtn.textContent = 'Kopiert!';
      setTimeout(() => {
        copyBtn.textContent = 'Erweiterungs-Pfad kopieren';
      }, 1500);
    });

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'tool-btn';
    openBtn.textContent = 'Ordner öffnen';
    openBtn.addEventListener('click', () => window.sidebarAPI.openPath(plug.extensionPath));

    btnRow.append(copyBtn, openBtn);
    guide.appendChild(btnRow);

    const step3 = document.createElement('div');
    step3.className = 'guided-step';
    step3.innerHTML = `
      <span class="guided-step-num">3</span>
      <div>Sobald die Erweiterung geladen ist, verbindet sie sich automatisch mit SchönebergerBar und der Status oben springt auf <strong>Verbunden</strong>.</div>
    `;
    guide.appendChild(step3);
    el.pluginDetailBody.appendChild(guide);
  }

  if (Array.isArray(plug.settingsSchema) && plug.settingsSchema.length > 0) {
    const schemaCard = document.createElement('div');
    schemaCard.className = 'module-subpanel';
    plug.settingsSchema.forEach((field) => {
      const val = plug.settings?.[field.key] ?? field.default;
      const row = document.createElement('div');
      row.className = 'module-subrow';
      const lbl = document.createElement('span');
      lbl.textContent = field.label || field.key;
      lbl.title = field.description || '';

      if (field.type === 'select') {
        const sel = document.createElement('select');
        sel.className = 'ctrl-select';
        (field.options || []).forEach((opt) => {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = opt.label;
          if (val === opt.value) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener('change', () => {
          window.sidebarAPI.savePluginSettings(plug.id, { [field.key]: sel.value });
        });
        row.append(lbl, sel);
      } else if (field.type === 'boolean') {
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = Boolean(val);
        chk.addEventListener('change', () => {
          window.sidebarAPI.savePluginSettings(plug.id, { [field.key]: chk.checked });
        });
        row.append(lbl, chk);
      } else {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'ctrl-input';
        inp.value = String(val || '');
        inp.placeholder = field.placeholder || '';
        inp.addEventListener('change', () => {
          window.sidebarAPI.savePluginSettings(plug.id, { [field.key]: inp.value });
        });
        row.append(lbl, inp);
      }
      schemaCard.appendChild(row);
    });
    el.pluginDetailBody.appendChild(schemaCard);
  }
}

function renderInstalledPlugins(installed) {
  el.installedPluginsList.innerHTML = '';
  if (!installed.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-editor';
    empty.textContent = 'Keine Plugins installiert. SchönebergerBar läuft komplett standalone.';
    el.installedPluginsList.appendChild(empty);
    return;
  }

  installed.forEach((plug) => {
    const card = document.createElement('div');
    const isFocused = currentState?.pendingFocusPluginId === plug.id;
    card.className = `module-card${isFocused ? ' highlight-focus' : ''}`;
    if (isFocused) currentState.pendingFocusPluginId = '';

    const top = document.createElement('div');
    top.className = 'module-card-top';

    const meta = document.createElement('div');
    meta.className = 'module-card-meta';

    const titleRow = document.createElement('div');
    titleRow.className = 'module-title-row';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'setting-title';
    titleSpan.textContent = plug.name;
    const verSpan = document.createElement('span');
    verSpan.className = 'module-ver';
    verSpan.textContent = `${plug.category || 'Allgemein'} · v${plug.version}`;
    titleRow.append(titleSpan, verSpan);

    if (plug.updateAvailable) {
      const updBadge = document.createElement('button');
      updBadge.type = 'button';
      updBadge.className = 'plugin-update-badge';
      updBadge.title = `Update auf v${plug.latestVersion} verfügbar`;
      updBadge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg><span>UPDATE</span>`;
      updBadge.addEventListener('click', () => window.sidebarAPI.openPluginUpdateDialog(plug));
      titleRow.appendChild(updBadge);
    }

    const descSpan = document.createElement('span');
    descSpan.className = 'setting-desc';
    descSpan.textContent = plug.description || '';
    meta.append(titleRow, descSpan);

    const actions = document.createElement('div');
    actions.className = 'module-actions';

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = plug.enabled !== false;
    toggle.title = 'Plugin aktivieren / deaktivieren';
    toggle.addEventListener('change', async () => {
      await window.sidebarAPI.togglePluginEnabled(plug.id, toggle.checked);
      await loadPluginsOverview();
    });
    actions.appendChild(toggle);

    const hasDetail = plug.status || (Array.isArray(plug.settingsSchema) && plug.settingsSchema.length > 0) || plug.extensionPath;
    if (hasDetail) {
      const cfgBtn = document.createElement('button');
      cfgBtn.type = 'button';
      cfgBtn.className = 'icon-btn';
      cfgBtn.title = 'Plugin-Einstellungen öffnen';
      cfgBtn.setAttribute('aria-label', 'Plugin-Einstellungen');
      cfgBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
      cfgBtn.addEventListener('click', () => openPluginDetail(plug));
      actions.appendChild(cfgBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.className = 'tool-btn';
    delBtn.textContent = 'Entfernen';
    delBtn.addEventListener('click', async () => {
      if (activePluginDetailId === plug.id) closePluginDetail();
      await window.sidebarAPI.uninstallPlugin(plug.id, plug.category || 'Browser');
      await loadPluginsOverview();
    });
    actions.appendChild(delBtn);

    top.append(meta, actions);
    card.appendChild(top);
    el.installedPluginsList.appendChild(card);

    if (isFocused && hasDetail) {
      openPluginDetail(plug);
    }
  });
}

function renderInstallablePlugins(installable) {
  el.installablePluginsList.innerHTML = '';
  if (!installable.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-editor';
    empty.textContent = 'Alle verfügbaren GitHub-Plugins sind bereits installiert.';
    el.installablePluginsList.appendChild(empty);
    return;
  }

  installable.forEach((plug) => {
    const card = document.createElement('div');
    card.className = 'module-card';

    const top = document.createElement('div');
    top.className = 'module-card-top';

    const meta = document.createElement('div');
    meta.className = 'module-card-meta';
    meta.innerHTML = `
      <div class="module-title-row">
        <span class="setting-title">${plug.name}</span>
        <span class="module-ver">${plug.category || 'Browser'} · v${plug.version}</span>
      </div>
      <span class="setting-desc">${plug.description || ''}</span>
    `;

    const installBtn = document.createElement('button');
    installBtn.className = 'tool-btn primary';
    installBtn.textContent = 'Von GitHub installieren';
    installBtn.addEventListener('click', async () => {
      installBtn.disabled = true;
      installBtn.textContent = 'Installiere…';
      try {
        await window.sidebarAPI.installPlugin(plug.id);
        await loadPluginsOverview();
      } catch {
        installBtn.disabled = false;
        installBtn.textContent = 'Fehler – erneut';
      }
    });

    top.append(meta, installBtn);
    card.appendChild(top);
    el.installablePluginsList.appendChild(card);
  });
}

function renderEditorList(items) {
  el.editorList.innerHTML = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-editor';
    empty.textContent = 'Noch keine Einträge. Füge oben Dateien, Ordner, Links oder Trennlinien hinzu.';
    el.editorList.appendChild(empty);
    return;
  }

  const groups = items.filter((i) => i.type === 'group');

  items.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = `editor-item${item.parentId ? ' child' : ''}`;
    row.draggable = true;
    row.dataset.id = item.id;

    row.addEventListener('dragstart', () => {
      dragSourceId = item.id;
      row.classList.add('dragging');
    });
    row.addEventListener('dragend', () => {
      dragSourceId = null;
      row.classList.remove('dragging');
      Array.from(el.editorList.children).forEach((c) => c.classList.remove('drag-over'));
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (dragSourceId && dragSourceId !== item.id) row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      if (!dragSourceId || dragSourceId === item.id) return;
      const list = [...(currentState?.bookmarks || [])];
      const fromIdx = list.findIndex((x) => x.id === dragSourceId);
      const toIdx = list.findIndex((x) => x.id === item.id);
      if (fromIdx === -1 || toIdx === -1) return;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      await window.sidebarAPI.saveAllBookmarks(list);
    });

    const main = document.createElement('div');
    main.className = 'item-main';
    if (item.icon) {
      const thumb = document.createElement('img');
      thumb.className = 'item-icon-thumb';
      thumb.src = item.icon;
      thumb.alt = '';
      row.appendChild(thumb);
    }
    const title = document.createElement('span');
    title.className = 'item-title';
    title.textContent = item.type === 'separator' ? '── Trennlinie ──' : item.label || '(Ohne Titel)';
    const sub = document.createElement('span');
    sub.className = 'item-sub';
    sub.textContent = item.target ? `${TYPE_LABELS[item.type] || item.type} · ${item.target}` : (TYPE_LABELS[item.type] || item.type);
    main.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    if (item.type !== 'separator' && groups.length > 0) {
      const grpSel = document.createElement('select');
      grpSel.className = 'group-sel';
      grpSel.title = 'Ordner zuordnen';
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Ebene 0';
      grpSel.appendChild(noneOpt);
      groups.filter((g) => g.id !== item.id).forEach((g) => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = g.label || 'Ordner';
        if (item.parentId === g.id) opt.selected = true;
        grpSel.appendChild(opt);
      });
      grpSel.addEventListener('change', async () => {
        await window.sidebarAPI.updateBookmark(item.id, { parentId: grpSel.value || null });
      });
      actions.appendChild(grpSel);
    }

    if (item.type !== 'separator') {
      const editBtn = document.createElement('button');
      editBtn.className = 'mini-act';
      editBtn.textContent = '✎';
      editBtn.title = 'Name, Pfad oder Symbol bearbeiten';
      editBtn.addEventListener('click', () => openBookmarkEditor(item));
      actions.appendChild(editBtn);
    }

    const upBtn = document.createElement('button');
    upBtn.className = 'mini-act';
    upBtn.textContent = '↑';
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', async () => {
      if (index === 0) return;
      const list = [...(currentState?.bookmarks || [])];
      [list[index - 1], list[index]] = [list[index], list[index - 1]];
      await window.sidebarAPI.saveAllBookmarks(list);
    });

    const downBtn = document.createElement('button');
    downBtn.className = 'mini-act';
    downBtn.textContent = '↓';
    downBtn.disabled = index === items.length - 1;
    downBtn.addEventListener('click', async () => {
      if (index >= items.length - 1) return;
      const list = [...(currentState?.bookmarks || [])];
      [list[index], list[index + 1]] = [list[index + 1], list[index]];
      await window.sidebarAPI.saveAllBookmarks(list);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'mini-act';
    delBtn.textContent = '🗑';
    delBtn.addEventListener('click', () => window.sidebarAPI.deleteBookmark(item.id));

    actions.append(upBtn, downBtn, delBtn);
    row.append(main, actions);
    el.editorList.appendChild(row);
  });
}

el.chkAutostart.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ autostart: el.chkAutostart.checked });
});
el.chkStartMinimized.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ startMinimized: el.chkStartMinimized.checked });
});
el.selDockSide.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ dockSide: el.selDockSide.value });
});
el.btnCheckUpdates.addEventListener('click', async () => {
  el.btnCheckUpdates.disabled = true;
  el.updateStatusText.textContent = 'Prüfe GitHub Releases…';
  const res = await window.sidebarAPI.checkForUpdates(true);
  el.btnCheckUpdates.disabled = false;
  if (res.updateAvailable) {
    el.updateStatusText.textContent = `Neue Version v${res.latestVersion} verfügbar!`;
  } else if (res.hasRelease) {
    el.updateStatusText.textContent = `Aktuell (v${res.currentVersion})`;
  } else {
    el.updateStatusText.textContent = `v${res.currentVersion} · Kein neueres Release gefunden`;
  }
});

el.rngSettingsOpacity.addEventListener('input', () => {
  el.valSettingsOpacity.textContent = el.rngSettingsOpacity.value;
  document.documentElement.style.setProperty('--settings-alpha', String(Number(el.rngSettingsOpacity.value) / 100));
});
el.rngSettingsOpacity.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ settingsOpacity: Number(el.rngSettingsOpacity.value) / 100 });
});

el.selMaterial.addEventListener('change', () => {
  const mat = el.selMaterial.value;
  el.opacityCard.hidden = false;
  window.sidebarAPI.updateSettings({ material: mat });
});
el.rngOpacity.addEventListener('input', () => {
  el.valOpacity.textContent = el.rngOpacity.value;
});
el.rngOpacity.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ glassOpacity: Number(el.rngOpacity.value) / 100 });
});
el.rngWidth.addEventListener('input', () => {
  el.valWidth.textContent = el.rngWidth.value;
});
el.rngWidth.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ width: Number(el.rngWidth.value) });
});
el.clrAccent.addEventListener('input', () => {
  el.valAccent.textContent = el.clrAccent.value;
});
el.clrAccent.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ accentColor: el.clrAccent.value });
});
el.rngSaturation.addEventListener('input', () => {
  el.valSaturation.textContent = el.rngSaturation.value;
});
el.rngSaturation.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ saturation: Number(el.rngSaturation.value) });
});

el.chkAutoReveal.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ autoReveal: el.chkAutoReveal.checked });
});
el.chkPinnedOpen.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ pinnedOpen: el.chkPinnedOpen.checked });
});
el.rngRevealDelay.addEventListener('input', () => {
  el.valRevealDelay.textContent = el.rngRevealDelay.value;
});
el.rngRevealDelay.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ revealDelayMs: Number(el.rngRevealDelay.value) });
});
el.rngHideDelay.addEventListener('input', () => {
  el.valHideDelay.textContent = el.rngHideDelay.value;
});
el.rngHideDelay.addEventListener('change', () => {
  window.sidebarAPI.updateSettings({ hideDelayMs: Number(el.rngHideDelay.value) });
});

function updateEditIconPreview() {
  if (!el.edEditIconPreview) return;
  el.edEditIconPreview.innerHTML = '';
  if (editingIconData) {
    const img = document.createElement('img');
    img.src = editingIconData;
    img.alt = '';
    el.edEditIconPreview.appendChild(img);
  } else {
    el.edEditIconPreview.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/></svg>';
  }
}

function openBookmarkEditor(item) {
  editingBookmarkId = item.id;
  editingIconData = item.icon || '';
  el.edEditName.value = item.label || '';
  el.edEditTarget.value = item.target || '';
  el.edEditTargetWrap.hidden = item.type === 'group';
  el.edEditBrowse.hidden = item.type === 'link' || item.type === 'plugin-item';
  el.edEditIconKey.value = item.iconKey || '';
  updateEditIconPreview();
  el.edEditBox.hidden = false;
  el.edInlineForm.hidden = true;
  el.edProgramPicker.hidden = true;
  if (el.edPluginDropdown) el.edPluginDropdown.hidden = true;
  el.edEditName.focus();
}

function formatSize(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '—';
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(b / (1024 * 1024)))} MB`;
}

function renderProgramsTable() {
  if (!el.progTableBody) return;
  const q = (el.progSearch?.value || '').trim().toLowerCase();
  let list = [...(installedProgramsCache || [])];
  if (q) {
    list = list.filter((p) =>
      String(p.name || '').toLowerCase().includes(q) ||
      String(p.drive || '').toLowerCase().includes(q)
    );
  }

  if (progSortKey && progSortDir !== 'none') {
    const dir = progSortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (progSortKey === 'size') return ((a.sizeBytes || 0) - (b.sizeBytes || 0)) * dir;
      if (progSortKey === 'date') return String(a.installDateIso || '').localeCompare(String(b.installDateIso || '')) * dir;
      if (progSortKey === 'drive') return String(a.drive || '').localeCompare(String(b.drive || '')) * dir;
      return String(a.name || '').localeCompare(String(b.name || ''), 'de') * dir;
    });
  }

  document.querySelectorAll('.program-table th.sortable-th').forEach((th) => {
    const ind = th.querySelector('.sort-ind');
    if (!ind) return;
    if (th.dataset.sort === progSortKey && progSortDir !== 'none') {
      ind.textContent = progSortDir === 'asc' ? '▲' : '▼';
    } else {
      ind.textContent = '';
    }
  });

  el.progTableBody.innerHTML = '';
  if (!list.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="4">Keine Programme oder Spiele gefunden.</td>';
    el.progTableBody.appendChild(tr);
    return;
  }

  list.slice(0, 250).forEach((prog) => {
    const tr = document.createElement('tr');
    tr.className = 'prog-row';
    tr.title = prog.target ? `Klicken zum Hinzufügen (${prog.target})` : prog.name;
    tr.innerHTML = `
      <td>${escapeHtml(prog.name)}</td>
      <td>${escapeHtml(prog.drive || '—')}</td>
      <td>${escapeHtml(formatSize(prog.sizeBytes))}</td>
      <td>${escapeHtml(prog.installDate || '—')}</td>
    `;
    tr.addEventListener('click', async () => {
      await window.sidebarAPI.addBookmark({
        type: 'program',
        label: prog.name,
        target: prog.target || prog.iconPath || '',
        iconPath: prog.iconPath || prog.target || ''
      });
      el.edProgramPicker.hidden = true;
    });
    el.progTableBody.appendChild(tr);
  });
}

el.edAddProgram.addEventListener('click', async () => {
  el.edInlineForm.hidden = true;
  el.edEditBox.hidden = true;
  if (el.edPluginDropdown) el.edPluginDropdown.hidden = true;
  if (!el.edProgramPicker.hidden) {
    el.edProgramPicker.hidden = true;
    return;
  }
  el.edProgramPicker.hidden = false;
  if (!installedProgramsCache) {
    el.progTableBody.innerHTML = '<tr><td colspan="4">Scanne installierte Programme &amp; Spiele…</td></tr>';
    installedProgramsCache = await window.sidebarAPI.listInstalledPrograms();
  }
  renderProgramsTable();
});

if (el.progCloseBtn) {
  el.progCloseBtn.addEventListener('click', () => {
    el.edProgramPicker.hidden = true;
  });
}
if (el.progSearch) {
  el.progSearch.addEventListener('input', renderProgramsTable);
}
document.querySelectorAll('.program-table th.sortable-th').forEach((th) => {
  th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (progSortKey !== key) {
      progSortKey = key;
      progSortDir = 'asc';
    } else if (progSortDir === 'asc') {
      progSortDir = 'desc';
    } else if (progSortDir === 'desc') {
      progSortDir = 'none';
      progSortKey = '';
    } else {
      progSortDir = 'asc';
    }
    renderProgramsTable();
  });
});

el.edEditCancel.addEventListener('click', () => {
  el.edEditBox.hidden = true;
  editingBookmarkId = null;
});
el.edEditBrowse.addEventListener('click', async () => {
  const cur = (currentState?.bookmarks || []).find((b) => b.id === editingBookmarkId);
  const picked = cur?.type === 'folder' ? await window.sidebarAPI.pickFolder() : await window.sidebarAPI.pickFile();
  if (picked) el.edEditTarget.value = picked;
});
el.edEditIconAuto.addEventListener('click', async () => {
  const cur = (currentState?.bookmarks || []).find((b) => b.id === editingBookmarkId);
  if (!cur) return;
  const extracted = await window.sidebarAPI.extractIcon({
    type: cur.type,
    target: el.edEditTarget.value.trim()
  });
  editingIconData = extracted || '';
  if (extracted) el.edEditIconKey.value = '';
  updateEditIconPreview();
});
el.edEditIconPick.addEventListener('click', async () => {
  const img = await window.sidebarAPI.pickImage();
  if (img) {
    editingIconData = img;
    el.edEditIconKey.value = '';
    updateEditIconPreview();
  }
});
el.edEditIconKey.addEventListener('change', () => {
  if (el.edEditIconKey.value) {
    editingIconData = '';
    updateEditIconPreview();
  }
});
el.edEditSave.addEventListener('click', async () => {
  if (!editingBookmarkId) return;
  await window.sidebarAPI.updateBookmark(editingBookmarkId, {
    label: el.edEditName.value.trim(),
    target: el.edEditTarget.value.trim(),
    icon: editingIconData,
    iconKey: el.edEditIconKey.value
  });
  el.edEditBox.hidden = true;
  editingBookmarkId = null;
});

el.edAddFile.addEventListener('click', async () => {
  const filePath = await window.sidebarAPI.pickFile();
  if (filePath) {
    const label = filePath.split(/[\\/]/).pop() || filePath;
    await window.sidebarAPI.addBookmark({ type: 'file', label, target: filePath });
  }
});
el.edAddFolder.addEventListener('click', async () => {
  const dirPath = await window.sidebarAPI.pickFolder();
  if (dirPath) {
    const label = dirPath.split(/[\\/]/).pop() || dirPath;
    await window.sidebarAPI.addBookmark({ type: 'folder', label, target: dirPath });
  }
});
el.edAddLink.addEventListener('click', () => {
  inlineMode = 'link';
  el.edInlineName.value = '';
  el.edInlineTarget.value = 'https://';
  el.edInlineTarget.hidden = false;
  el.edInlineForm.hidden = false;
  el.edInlineName.focus();
});
el.edAddGroup.addEventListener('click', () => {
  inlineMode = 'group';
  el.edInlineName.value = '';
  el.edInlineTarget.value = '';
  el.edInlineTarget.hidden = true;
  el.edInlineForm.hidden = false;
  el.edInlineName.focus();
});
el.edAddSep.addEventListener('click', async () => {
  await window.sidebarAPI.addBookmark({ type: 'separator' });
});
async function openPluginSelectionPopup(plug) {
  if (!el.edPluginModal || !el.pluginModalBody) return;
  el.pluginModalTitle.textContent = plug.name || plug.id;
  el.pluginModalBody.innerHTML = '';

  if (plug.id === 'system-clock-date') {
    let selectedType = '';
    let selectedStyle = 'glass';

    const typeLbl = document.createElement('div');
    typeLbl.className = 'clock-step-label';
    typeLbl.textContent = '1. Typ wählen';

    const typeGrid = document.createElement('div');
    typeGrid.className = 'clock-option-grid';

    const styleWrap = document.createElement('div');
    styleWrap.hidden = true;
    styleWrap.style.display = 'flex';
    styleWrap.style.flexDirection = 'column';
    styleWrap.style.gap = '10px';

    const renderStep2 = () => {
      styleWrap.hidden = false;
      styleWrap.innerHTML = '';

      const styleLbl = document.createElement('div');
      styleLbl.className = 'clock-step-label';
      styleLbl.textContent = '2. Stil wählen';

      const styleGrid = document.createElement('div');
      styleGrid.className = 'clock-option-grid';
      [
        { id: 'glass', label: 'Glass' },
        { id: 'compact', label: 'Kompakt' },
        { id: 'minimal', label: 'Minimal' }
      ].forEach((st) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `clock-option-btn${selectedStyle === st.id ? ' active' : ''}`;
        b.textContent = st.label;
        b.addEventListener('click', () => {
          selectedStyle = st.id;
          renderStep2();
        });
        styleGrid.appendChild(b);
      });

      const varLbl = document.createElement('div');
      varLbl.className = 'clock-step-label';
      varLbl.textContent = '3. Variante auswählen (übernimmt direkt)';

      const varGrid = document.createElement('div');
      varGrid.className = 'clock-option-grid';
      const variants = selectedType === 'date'
        ? [
            { id: 'date-kw', label: 'Datum + Kalenderwoche' },
            { id: 'time-date', label: 'Datum + Uhrzeit' }
          ]
        : [
            { id: 'time-short', label: 'Uhrzeit (HH:MM)' },
            { id: 'time-seconds', label: 'Uhrzeit + Sekunden' }
          ];

      variants.forEach((v) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'clock-option-btn';
        b.textContent = v.label;
        b.addEventListener('click', async () => {
          try {
            await window.sidebarAPI.invokePlugin('system-clock-date', 'apply-design', {
              variant: v.id,
              style: selectedStyle,
              color: currentState?.accentColor || '#006666'
            });
          } catch {
          }
          await window.sidebarAPI.addBookmark({
            type: 'plugin-item',
            label: v.label,
            target: `system-clock-date::clock-widget::${selectedType === 'date' ? 'calendar' : 'clock'}`
          });
          el.edPluginModal.hidden = true;
        });
        varGrid.appendChild(b);
      });

      styleWrap.append(styleLbl, styleGrid, varLbl, varGrid);
    };

    [
      { id: 'time', label: 'Uhrzeit' },
      { id: 'date', label: 'Datum' }
    ].forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'clock-option-btn';
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        selectedType = t.id;
        Array.from(typeGrid.children).forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
        renderStep2();
      });
      typeGrid.appendChild(btn);
    });

    el.pluginModalBody.append(typeLbl, typeGrid, styleWrap);
    el.edPluginModal.hidden = false;
    return;
  }

  if (plug.popupEntry) {
    try {
      const res = await window.sidebarAPI.invokePlugin(plug.id, 'open-popup');
      if (res?.ok) return;
    } catch {
    }
  }

  const elements = Array.isArray(plug.sidebarElements) ? plug.sidebarElements : [];
  if (!elements.length) {
    const empty = document.createElement('span');
    empty.className = 'setting-desc';
    empty.textContent = 'Dieses Plugin bietet keine einbindbaren Elemente.';
    el.pluginModalBody.appendChild(empty);
  } else {
    const grid = document.createElement('div');
    grid.className = 'clock-option-grid';
    elements.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'clock-option-btn';
      btn.textContent = item.label;
      btn.addEventListener('click', async () => {
        if (item.popupEntry) {
          try {
            await window.sidebarAPI.invokePlugin(plug.id, 'open-popup', { file: item.popupEntry, ...(item.popupOptions || {}) });
          } catch {
          }
          el.edPluginModal.hidden = true;
          return;
        }
        await window.sidebarAPI.addBookmark({
          type: 'plugin-item',
          label: item.label,
          target: `${plug.id}::${item.id}::${item.icon || 'puzzle'}`
        });
        el.edPluginModal.hidden = true;
      });
      grid.appendChild(btn);
    });
    el.pluginModalBody.appendChild(grid);
  }
  el.edPluginModal.hidden = false;
}

if (el.pluginModalClose) {
  el.pluginModalClose.addEventListener('click', () => {
    el.edPluginModal.hidden = true;
  });
}

el.edAddPlugin.addEventListener('click', async (e) => {
  e.stopPropagation();
  el.edInlineForm.hidden = true;
  el.edEditBox.hidden = true;
  el.edProgramPicker.hidden = true;
  if (!el.edPluginDropdown.hidden) {
    el.edPluginDropdown.hidden = true;
    return;
  }
  const overview = await window.sidebarAPI.getPluginsOverview();
  const installed = (overview?.installed || []).filter(
    (p) => Array.isArray(p.sidebarElements) && p.sidebarElements.length > 0
  );
  el.edPluginDropdown.innerHTML = '';
  if (!installed.length) {
    const empty = document.createElement('span');
    empty.className = 'setting-desc';
    empty.style.padding = '6px 8px';
    empty.textContent = 'Keine installierten Plugins vorhanden.';
    el.edPluginDropdown.appendChild(empty);
  } else {
    installed.forEach((plug) => {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'plugin-dropdown-item';
      itemBtn.innerHTML = `<span>${escapeHtml(plug.name)}</span><span class="module-ver">${escapeHtml(plug.category || '')}</span>`;
      itemBtn.addEventListener('click', () => {
        el.edPluginDropdown.hidden = true;
        openPluginSelectionPopup(plug);
      });
      el.edPluginDropdown.appendChild(itemBtn);
    });
  }
  el.edPluginDropdown.hidden = false;
});

document.addEventListener('click', (e) => {
  if (el.edPluginDropdown && !el.edPluginDropdown.hidden && !e.target.closest('.plugin-btn-anchor')) {
    el.edPluginDropdown.hidden = true;
  }
});
el.edInlineSave.addEventListener('click', async () => {
  const label = el.edInlineName.value.trim();
  const target = el.edInlineTarget.value.trim();
  if (!label && !target) return;
  await window.sidebarAPI.addBookmark({
    type: inlineMode || 'link',
    label: label || target,
    target: inlineMode === 'group' ? '' : target
  });
  el.edInlineForm.hidden = true;
});
el.edInlineCancel.addEventListener('click', () => {
  el.edInlineForm.hidden = true;
});
el.btnClearBookmarks.addEventListener('click', () => {
  window.sidebarAPI.saveAllBookmarks([]);
});

el.btnRefreshPlugins.addEventListener('click', loadPluginsOverview);
if (el.btnPluginBack) el.btnPluginBack.addEventListener('click', closePluginDetail);

el.fbTypeBug.addEventListener('click', () => {
  feedbackType = 'bug';
  el.fbTypeBug.classList.add('primary');
  el.fbTypeFeature.classList.remove('primary');
});
el.fbTypeFeature.addEventListener('click', () => {
  feedbackType = 'feature';
  el.fbTypeFeature.classList.add('primary');
  el.fbTypeBug.classList.remove('primary');
});
el.btnSubmitFeedback.addEventListener('click', async () => {
  await window.sidebarAPI.openFeedback({
    type: feedbackType,
    area: el.fbArea.value,
    title: el.fbTitle.value,
    description: el.fbDesc.value
  });
});
el.btnOpenIssues.addEventListener('click', () => {
  window.sidebarAPI.openIssuesPage();
});

el.btnClose.addEventListener('click', () => {
  window.sidebarAPI.closeSettings();
});

window.sidebarAPI.onStateUpdate(applyState);
window.sidebarAPI.getInitialState().then(applyState);
