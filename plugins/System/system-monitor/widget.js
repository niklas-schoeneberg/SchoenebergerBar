const widgetBox = document.getElementById('widgetBox');
const widgetTitle = document.getElementById('widgetTitle');
const rowsContainer = document.getElementById('rowsContainer');
const btnCloseWidget = document.getElementById('btnCloseWidget');

const TITLES = {
  'cpu-ram': 'CPU & RAM',
  'disk-net': 'Laufwerke & Netz',
  battery: 'Akku & Energie',
  dashboard: 'System-Dashboard'
};

let activeCfg = {
  id: 'cpu-ram',
  variant: 'cpu-ram',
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

function addBarRow(label, valueText, pct) {
  const row = document.createElement('div');
  row.className = 'metric-row';
  row.innerHTML = `
    <div class="metric-head"><span>${label}</span><span>${valueText}</span></div>
    ${typeof pct === 'number' ? `<div class="bar-bg"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, pct))}%"></div></div>` : ''}
  `;
  rowsContainer.appendChild(row);
}

async function refreshMetrics() {
  const m = await window.monitorPluginAPI.getMetrics();
  if (!m) return;
  rowsContainer.innerHTML = '';

  const v = activeCfg.variant || 'cpu-ram';
  if (v === 'cpu-ram' || v === 'dashboard') {
    addBarRow(`CPU (${m.cores} Kerne)`, `${m.cpuPct} %`, m.cpuPct);
    addBarRow('RAM', `${m.ramUsedGb} / ${m.ramTotalGb} GB (${m.ramPct} %)`, m.ramPct);
  }
  if (v === 'disk-net' || v === 'dashboard') {
    const firstDisk = m.disks?.[0];
    if (firstDisk) {
      addBarRow(`Laufwerk ${firstDisk.name}`, `${firstDisk.usedGb}/${firstDisk.totalGb} GB`, firstDisk.pct);
    }
    addBarRow('Netzwerk (IPv4)', m.localIp || 'Offline');
  }
  if (v === 'battery' || v === 'dashboard') {
    if (m.battery && typeof m.battery.EstimatedChargeRemaining === 'number') {
      const charging = m.battery.BatteryStatus === 2 ? 'Lädt' : 'Akku';
      addBarRow(`Energie (${charging})`, `${m.battery.EstimatedChargeRemaining} %`, m.battery.EstimatedChargeRemaining);
    } else if (v === 'battery') {
      addBarRow('Stromversorgung', 'Netzbetrieb (Desktop)');
    }
  }
}

window.monitorPluginAPI.onConfig((cfg) => {
  activeCfg = { ...activeCfg, ...cfg };
  widgetBox.dataset.style = activeCfg.style || 'glass';
  widgetTitle.textContent = TITLES[activeCfg.variant] || 'System-Monitor';
  document.documentElement.style.setProperty('--w-rgb', hexToRgb(activeCfg.color));
  refreshMetrics();
});

btnCloseWidget.addEventListener('click', () => {
  window.monitorPluginAPI.closeWidget(activeCfg.id);
});

refreshMetrics();
setInterval(refreshMetrics, 1500);
