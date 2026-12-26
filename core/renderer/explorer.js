const SVG = {
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>'
};

let currentMode = 'Arbeit';
let selectedSite = null;

const el = {
  headerTitle: document.getElementById('headerTitle'),
  headerSub: document.getElementById('headerSub'),
  expModeArbeit: document.getElementById('expModeArbeit'),
  expModePrivat: document.getElementById('expModePrivat'),
  btnOpenRaw: document.getElementById('btnOpenRaw'),
  btnClose: document.getElementById('btnClose'),
  subpageBar: document.getElementById('subpageBar'),
  btnBack: document.getElementById('btnBack'),
  subpageSiteName: document.getElementById('subpageSiteName'),
  popupContent: document.getElementById('popupContent')
};

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function updateModePills() {
  el.expModeArbeit.classList.toggle('active', currentMode === 'Arbeit');
  el.expModePrivat.classList.toggle('active', currentMode === 'Privat');
}

async function renderView() {
  updateModePills();

  if (!selectedSite) {
    el.subpageBar.hidden = true;
    el.headerTitle.textContent = 'Kommentar-Ordner';
    el.headerSub.textContent = `Modus: ${currentMode} · Webseiten mit Kommentaren`;

    const data = await window.sidebarAPI.getExplorerData(currentMode);
    const sites = data?.sites || [];

    el.popupContent.innerHTML = '';
    if (sites.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-box';
      empty.textContent = `Im Modus „${currentMode}“ sind noch keine kommentierten Webseiten vorhanden.`;
      el.popupContent.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'sites-grid';

    sites.forEach((site) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'site-card';
      card.innerHTML = `
        <div class="site-card-top">
          ${SVG.folder}
          <span>${site.folder}</span>
        </div>
        <div class="site-card-meta">
          <span>${site.count} Kommentar${site.count === 1 ? '' : 'e'} (${site.openCount} offen)</span>
          <span>${formatTime(site.updatedAt)}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        selectedSite = site.folder;
        renderView();
      });
      grid.appendChild(card);
    });

    el.popupContent.appendChild(grid);
    return;
  }

  // Subpage: comments for selectedSite
  el.subpageBar.hidden = false;
  el.subpageSiteName.textContent = selectedSite;
  el.headerTitle.textContent = selectedSite;
  el.headerSub.textContent = `Modus: ${currentMode} · Einzelkommentare`;

  const siteData = await window.sidebarAPI.getSiteComments(currentMode, selectedSite);
  const comments = siteData?.comments || [];

  el.popupContent.innerHTML = '';
  if (comments.length === 0) {
    selectedSite = null;
    renderView();
    return;
  }

  const stack = document.createElement('div');
  stack.className = 'comments-stack';

  comments.forEach((comment) => {
    const row = document.createElement('article');
    row.className = `comment-row${comment.resolved ? ' resolved' : ''}`;

    const head = document.createElement('div');
    head.className = 'comment-row-head';

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'selector-pill';
    const tag = comment.element?.tagName || 'element';
    const idPart = comment.element?.id ? `#${comment.element.id}` : '';
    chip.textContent = `<${tag}${idPart}> · ${comment.element?.selector || ''}`;
    chip.title = 'Im Browser fokussieren';
    chip.addEventListener('click', () => window.sidebarAPI.scrollToComment(comment));

    const meta = document.createElement('div');
    meta.className = 'comment-meta-right';
    meta.textContent = `${(comment.viewportAtCreation?.preset || 'desktop').toUpperCase()} · ${formatTime(comment.createdAt)}`;

    head.append(chip, meta);

    const text = document.createElement('p');
    text.className = 'comment-text';
    text.textContent = comment.text;

    const actions = document.createElement('div');
    actions.className = 'comment-row-actions';

    const resolveBtn = document.createElement('button');
    resolveBtn.type = 'button';
    resolveBtn.className = `action-btn${comment.resolved ? ' done' : ''}`;
    resolveBtn.innerHTML = SVG.check;
    resolveBtn.title = comment.resolved ? 'Wieder öffnen' : 'Erledigt';
    resolveBtn.addEventListener('click', async () => {
      await window.sidebarAPI.updateComment(selectedSite, comment.id, { resolved: !comment.resolved });
      renderView();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'action-btn';
    delBtn.innerHTML = SVG.trash;
    delBtn.title = 'Löschen';
    delBtn.addEventListener('click', async () => {
      await window.sidebarAPI.deleteComment(selectedSite, comment.id);
      renderView();
    });

    actions.append(resolveBtn, delBtn);
    row.append(head, text, actions);
    stack.appendChild(row);
  });

  el.popupContent.appendChild(stack);
}

el.expModeArbeit.addEventListener('click', () => {
  currentMode = 'Arbeit';
  selectedSite = null;
  renderView();
});

el.expModePrivat.addEventListener('click', () => {
  currentMode = 'Privat';
  selectedSite = null;
  renderView();
});

el.btnBack.addEventListener('click', () => {
  selectedSite = null;
  renderView();
});

el.btnOpenRaw.addEventListener('click', () => {
  window.sidebarAPI.openPhysicalFolder(currentMode, selectedSite || '');
});

el.btnClose.addEventListener('click', () => {
  window.sidebarAPI.closeExplorer();
});

window.sidebarAPI.onStateUpdate((state) => {
  if (state?.mode) currentMode = state.mode;
  renderView();
});

window.sidebarAPI.getInitialState().then((state) => {
  if (state?.mode) currentMode = state.mode;
  renderView();
});
