const widgetBox = document.getElementById('widgetBox');
const primaryVal = document.getElementById('primaryVal');
const subVal = document.getElementById('subVal');
const btnCloseWidget = document.getElementById('btnCloseWidget');

let activeCfg = {
  id: 'default-clock',
  variant: 'time-seconds',
  color: '#006666',
  style: 'glass'
};

function hexToRgb(hex) {
  const clean = String(hex || '#006666').replace('#', '');
  if (clean.length !== 6) return '0, 102, 102';
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `${r}, ${g}, ${b}`;
}

function getIsoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function tick() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const dateStr = now.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

  if (activeCfg.variant === 'time-short') {
    primaryVal.textContent = `${hh}:${mm}`;
    subVal.textContent = '';
  } else if (activeCfg.variant === 'time-date') {
    primaryVal.textContent = `${hh}:${mm}:${ss}`;
    subVal.textContent = dateStr;
  } else if (activeCfg.variant === 'date-kw') {
    primaryVal.textContent = now.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    subVal.textContent = `${now.toLocaleDateString('de-DE', { weekday: 'long' })} · KW ${getIsoWeek(now)}`;
  } else {
    primaryVal.textContent = `${hh}:${mm}:${ss}`;
    subVal.textContent = '';
  }
}

window.clockPluginAPI.onConfig((cfg) => {
  activeCfg = { ...activeCfg, ...cfg };
  widgetBox.dataset.style = activeCfg.style || 'glass';
  document.documentElement.style.setProperty('--w-rgb', hexToRgb(activeCfg.color));
  tick();
});

btnCloseWidget.addEventListener('click', () => {
  window.clockPluginAPI.closeWidget(activeCfg.id);
});

tick();
setInterval(tick, 1000);
