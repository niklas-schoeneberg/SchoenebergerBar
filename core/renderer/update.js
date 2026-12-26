const headerTitle = document.getElementById('headerTitle');
const verSub = document.getElementById('verSub');
const notesBox = document.getElementById('notesBox');
const progressWrap = document.getElementById('progressWrap');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const btnLater = document.getElementById('btnLater');
const btnClose = document.getElementById('btnClose');
const btnInstallNow = document.getElementById('btnInstallNow');

let readyForRestart = false;
let latestVer = '';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInline(escaped) {
  return escaped
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function renderMarkdownBlock(mdText) {
  const lines = String(mdText || '').replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^<br\s*\/?>$/i.test(line)) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      const level = headingMatch[1].length;
      html += `<h${level + 1} class="rn-h">${formatInline(escapeHtml(headingMatch[2]))}</h${level + 1}>`;
      continue;
    }

    const listMatch = line.match(/^[-*]\s+(.+)$/);
    if (listMatch) {
      if (!inList) {
        html += '<ul class="rn-list">';
        inList = true;
      }
      html += `<li>${formatInline(escapeHtml(listMatch[1]))}</li>`;
      continue;
    }

    if (inList) {
      html += '</ul>';
      inList = false;
    }
    html += `<p class="rn-p">${formatInline(escapeHtml(line))}</p>`;
  }

  if (inList) html += '</ul>';
  return html;
}

function renderReleaseNotes(rawNotes) {
  const text = String(rawNotes || '').trim();
  if (!text) {
    notesBox.innerHTML = '<p class="rn-p">Neue Version auf GitHub verfügbar.</p>';
    return;
  }

  const detailsRegex = /<details>\s*<summary>(?:<strong>)?([\s\S]*?)(?:<\/strong>)?<\/summary>([\s\S]*?)<\/details>/gi;
  const matches = Array.from(text.matchAll(detailsRegex));

  if (matches.length === 0) {
    notesBox.innerHTML = renderMarkdownBlock(text);
    return;
  }

  let out = '';
  matches.forEach((m, idx) => {
    const label = escapeHtml(m[1].replace(/<[^>]+>/g, '').trim());
    const bodyHtml = renderMarkdownBlock(m[2]);
    const openAttr = idx === 0 ? ' open' : '';
    out += `<details class="rn-lang"${openAttr}><summary class="rn-summary">${label}</summary><div class="rn-lang-body">${bodyHtml}</div></details>`;
  });
  notesBox.innerHTML = out;
}

function switchToRestartState() {
  readyForRestart = true;
  headerTitle.textContent = 'Neustart erforderlich';
  notesBox.innerHTML = `<p class="rn-p">Das Update auf <strong>v${escapeHtml(latestVer)}</strong> wurde heruntergeladen und ist bereit.<br><br>Klicke auf <strong>Neustart</strong>, um SchönebergerBar im Hintergrund zu aktualisieren und direkt neu zu starten.</p>`;
  btnInstallNow.disabled = false;
  btnLater.disabled = false;
  btnInstallNow.textContent = 'Neustart';
}

window.sidebarAPI.getPendingUpdate().then((info) => {
  if (!info) return;
  latestVer = info.latestVersion || '';
  if (info.kind === 'plugin') {
    headerTitle.textContent = 'Plugin-Update verfügbar';
    verSub.textContent = `${info.name} · v${info.currentVersion} → v${info.latestVersion}`;
  } else {
    verSub.textContent = `v${info.currentVersion} → v${info.latestVersion}`;
  }
  renderReleaseNotes(info.releaseNotes);
});

window.sidebarAPI.onUpdateProgress((data) => {
  progressWrap.hidden = false;
  const pct = Math.max(0, Math.min(100, Math.round(data.percent || 0)));
  progressFill.style.width = `${pct}%`;
  progressText.textContent = data.statusText || `${pct} %`;
  if (data.readyForRestart) {
    switchToRestartState();
  }
});

btnInstallNow.addEventListener('click', async () => {
  if (readyForRestart) {
    btnInstallNow.disabled = true;
    btnLater.disabled = true;
    btnInstallNow.textContent = 'Starte neu…';
    await window.sidebarAPI.applyUpdateAndRestart();
    return;
  }

  btnInstallNow.disabled = true;
  btnLater.disabled = true;
  btnInstallNow.textContent = 'Wird geladen…';
  progressWrap.hidden = false;
  const res = await window.sidebarAPI.startInAppUpdate();
  if (res?.readyForRestart) {
    switchToRestartState();
  } else if (!res?.ok) {
    btnInstallNow.disabled = false;
    btnLater.disabled = false;
    btnInstallNow.textContent = 'Erneut versuchen';
    progressText.textContent = res?.error || 'Fehler';
  }
});

btnLater.addEventListener('click', () => window.sidebarAPI.closeUpdateDialog());
btnClose.addEventListener('click', () => window.sidebarAPI.closeUpdateDialog());
