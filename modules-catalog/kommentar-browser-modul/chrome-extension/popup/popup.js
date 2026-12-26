const dot = document.getElementById('dot');
const statusText = document.getElementById('statusText');
const toggleBtn = document.getElementById('toggleBtn');

let pickerActive = false;

async function refresh() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
  dot.classList.toggle('ok', Boolean(res?.connected));
  statusText.textContent = res?.connected
    ? 'Mit Windows-Sidebar verbunden'
    : 'Sidebar nicht gestartet';
  pickerActive = Boolean(res?.pickerActive);
  toggleBtn.classList.toggle('active', pickerActive);
  toggleBtn.textContent = pickerActive ? 'Auswahl beenden' : 'Element kommentieren';
}

toggleBtn.addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({
    type: 'POPUP_TOGGLE_PICKER',
    active: !pickerActive
  });
  pickerActive = Boolean(res?.pickerActive);
  toggleBtn.classList.toggle('active', pickerActive);
  window.close();
});

refresh();
