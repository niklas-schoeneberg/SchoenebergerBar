let selectedVariant = 'time-seconds';
let selectedStyle = 'glass';
let selectedColor = '#006666';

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
  await window.clockPluginAPI.applyDesign({
    variant: selectedVariant,
    style: selectedStyle,
    color: selectedColor
  });
});

document.getElementById('btnClose').addEventListener('click', () => window.clockPluginAPI.closeDesigner());
document.getElementById('btnCancel').addEventListener('click', () => window.clockPluginAPI.closeDesigner());

window.clockPluginAPI.getDesignerState().then((res) => {
  const cfg = res?.configs?.[0];
  if (cfg) {
    selectedVariant = cfg.variant || selectedVariant;
    selectedStyle = cfg.style || selectedStyle;
    selectedColor = cfg.color || selectedColor;
    syncUI();
  }
});
