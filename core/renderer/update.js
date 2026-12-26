const verSub = document.getElementById('verSub');
const notesBox = document.getElementById('notesBox');
const progressWrap = document.getElementById('progressWrap');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const btnLater = document.getElementById('btnLater');
const btnClose = document.getElementById('btnClose');
const btnInstallNow = document.getElementById('btnInstallNow');

window.sidebarAPI.getPendingUpdate().then((info) => {
  if (!info) return;
  verSub.textContent = `v${info.currentVersion} → v${info.latestVersion}`;
  notesBox.textContent = info.releaseNotes || 'Neue Version auf GitHub verfügbar.';
  if (!info.installerUrl) {
    btnInstallNow.textContent = 'Auf GitHub öffnen';
  }
});

window.sidebarAPI.onUpdateProgress((data) => {
  progressWrap.hidden = false;
  const pct = Math.max(0, Math.min(100, Math.round(data.percent || 0)));
  progressFill.style.width = `${pct}%`;
  progressText.textContent = data.statusText || `${pct} %`;
});

btnInstallNow.addEventListener('click', async () => {
  btnInstallNow.disabled = true;
  btnLater.disabled = true;
  btnInstallNow.textContent = 'Wird geladen…';
  progressWrap.hidden = false;
  const res = await window.sidebarAPI.startInAppUpdate();
  if (!res?.ok) {
    btnInstallNow.disabled = false;
    btnLater.disabled = false;
    btnInstallNow.textContent = 'Erneut versuchen';
    progressText.textContent = res?.error || 'Fehler';
  }
});

btnLater.addEventListener('click', () => window.sidebarAPI.closeUpdateDialog());
btnClose.addEventListener('click', () => window.sidebarAPI.closeUpdateDialog());
