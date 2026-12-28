let selectedVariant = 'cpu-ram';
let selectedStyle = 'glass';
let selectedColor = '#006666';
let allConfigs = {};

const variantButtons = Array.from(document.querySelectorAll('[data-variant]'));
const styleButtons = Array.from(document.querySelectorAll('[data-style]'));
const swatches = Array.from(document.querySelectorAll('.swatch'));
const customColor = document.getElementById('customColor');

function syncUI() {
  variantButtons.forEach((b) => b.classList.toggle('active', b.dataset.variant === selectedVariant));
  styleButtons.forEach((b) => b.classList.toggle('active', b.dataset.style === selectedStyle));
  swatches.forEach((s) => s.classList.toggle('active', s.dataset.color.toLowerCase() === selectedColor.toLowerCase()));
  customColor.value = selectedColor;
}

variantButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedVariant = btn.dataset.variant;
    const existing = allConfigs[selectedVariant];
    if (existing) {
      selectedStyle = existing.style || selectedStyle;
      selectedColor = existing.color || selectedColor;
    }
    syncUI();
  });
});

styleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedStyle = btn.dataset.style;
    syncUI();
  });
});

swatches.forEach((s) => {
  s.addEventListener('click', () => {
    selectedColor = s.dataset.color;
    syncUI();
  });
});

customColor.addEventListener('input', () => {
  selectedColor = customColor.value;
  syncUI();
});

document.getElementById('btnConfirm').addEventListener('click', async () => {
  await window.monitorPluginAPI.applyDesign({
    variant: selectedVariant,
    style: selectedStyle,
    color: selectedColor
  });
});

document.getElementById('btnClose').addEventListener('click', () => window.monitorPluginAPI.closeDesigner());
document.getElementById('btnCancel').addEventListener('click', () => window.monitorPluginAPI.closeDesigner());

window.monitorPluginAPI.getDesignerState().then((res) => {
  allConfigs = res?.configs || {};
  const cfg = allConfigs[selectedVariant];
  if (cfg) {
    selectedStyle = cfg.style || selectedStyle;
    selectedColor = cfg.color || selectedColor;
  }
  syncUI();
});
