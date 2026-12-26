const PLUGIN_ID = 'web-html-tag-commits';
const api = window.parent.sidebarAPI;

const VIEWPORT_PRESETS = {
  desktop: { preset: 'desktop', width: 0, height: 0, deviceScaleFactor: 0, mobile: false },
  laptop: { preset: 'laptop', width: 1280, height: 800, deviceScaleFactor: 1, mobile: false },
  tablet: { preset: 'tablet', width: 768, height: 1024, deviceScaleFactor: 2, mobile: true },
  mobile: { preset: 'mobile', width: 390, height: 844, deviceScaleFactor: 3, mobile: true }
};

const SVG_ICONS = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>'
};

let pState = null;
let activeFilter = 'all';

const el = {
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

function renderPluginState(state) {
  if (!state) return;
  pState = state;
  el.modeArbeit.classList.toggle('active', state.mode === 'Arbeit');
  el.modePrivat.classList.toggle('active', state.mode === 'Privat');
  const vp = state.viewport?.preset || 'desktop';
  el.vpButtons.forEach((b) => b.classList.toggle('active', b.dataset.preset === vp));
  el.btnTogglePicker.classList.toggle('active', Boolean(state.pickerActive));

  const sites = state.sites || [];
  const selected = state.selectedSiteFolder || '';
  el.siteSelect.innerHTML = '';
  sites.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.folder;
    opt.textContent = s.folder;
    if (s.folder === selected) opt.selected = true;
    el.siteSelect.appendChild(opt);
  });

  const comments = state.comments || [];
  const hasComments = comments.length > 0;
  el.siteSelect.hidden = !hasComments;
  el.filterSection.hidden = !hasComments;
  el.commentsList.hidden = !hasComments;

  if (!hasComments) {
    el.commentsList.innerHTML = '';
    return;
  }

  el.countAll.textContent = String(comments.length);
  el.countOpen.textContent = String(comments.filter((c) => !c.resolved).length);
  el.countDone.textContent = String(comments.filter((c) => c.resolved).length);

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
    chip.addEventListener('click', () => api.invokePlugin(PLUGIN_ID, 'scroll-to-comment', comment));

    const body = document.createElement('p');
    body.className = 'comment-body';
    body.textContent = comment.text;

    const actions = document.createElement('div');
    actions.className = 'comment-actions';

    const resBtn = document.createElement('button');
    resBtn.className = `mini-btn resolve${comment.resolved ? ' done' : ''}`;
    resBtn.innerHTML = SVG_ICONS.check;
    resBtn.addEventListener('click', async () => {
      renderPluginState(await api.invokePlugin(PLUGIN_ID, 'update-comment', {
        siteFolder: pState.selectedSiteFolder,
        commentId: comment.id,
        patch: { resolved: !comment.resolved }
      }));
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'mini-btn';
    delBtn.innerHTML = SVG_ICONS.trash;
    delBtn.addEventListener('click', async () => {
      renderPluginState(await api.invokePlugin(PLUGIN_ID, 'delete-comment', {
        siteFolder: pState.selectedSiteFolder,
        commentId: comment.id
      }));
    });

    actions.append(resBtn, delBtn);
    card.append(chip, body, actions);
    el.commentsList.appendChild(card);
  });
}

el.modeArbeit.addEventListener('click', async () => renderPluginState(await api.invokePlugin(PLUGIN_ID, 'set-mode', 'Arbeit')));
el.modePrivat.addEventListener('click', async () => renderPluginState(await api.invokePlugin(PLUGIN_ID, 'set-mode', 'Privat')));
el.btnToggleViewportMenu.addEventListener('click', () => {
  const open = el.btnToggleViewportMenu.getAttribute('aria-expanded') === 'true';
  el.btnToggleViewportMenu.setAttribute('aria-expanded', String(!open));
  el.viewportDrawer.hidden = open;
});
el.vpButtons.forEach((btn) => {
  btn.addEventListener('click', () => api.invokePlugin(PLUGIN_ID, 'set-viewport', VIEWPORT_PRESETS[btn.dataset.preset]));
});
el.siteSelect.addEventListener('change', async (e) => {
  if (e.target.value) renderPluginState(await api.invokePlugin(PLUGIN_ID, 'select-site', e.target.value));
});
el.btnOpenFolder.addEventListener('click', () => api.invokePlugin(PLUGIN_ID, 'open-explorer'));
el.btnTogglePicker.addEventListener('click', () => api.invokePlugin(PLUGIN_ID, 'toggle-picker', !pState?.pickerActive));
el.filterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeFilter = tab.dataset.filter;
    el.filterTabs.forEach((t) => t.classList.toggle('active', t === tab));
    renderPluginState(pState);
  });
});

api.onStateUpdate(() => {
  api.invokePlugin(PLUGIN_ID, 'get-state').then(renderPluginState);
});
api.invokePlugin(PLUGIN_ID, 'get-state').then(renderPluginState);
