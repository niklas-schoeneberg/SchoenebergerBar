(() => {
  if (window.__webAnnotatorLoaded) return;
  window.__webAnnotatorLoaded = true;

  let pickerActive = false;
  let hoveredEl = null;
  let activeComments = [];
  let activeComposerEl = null;

  // Shadow DOM host for completely isolated UI
  const host = document.createElement('div');
  host.id = 'web-annotator-shadow-host';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host {
      all: initial;
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 2147483647;
      font-family: "Segoe UI", system-ui, sans-serif;
    }
    .hover-box {
      position: fixed;
      pointer-events: none;
      border: 2px solid #2dd4bf;
      background: rgba(45, 212, 191, 0.12);
      border-radius: 4px;
      box-shadow: 0 0 0 1px rgba(4, 24, 28, 0.7);
      display: none;
      transition: all 60ms ease-out;
    }
    .hover-label {
      position: absolute;
      top: -22px;
      left: 0;
      background: #062228;
      color: #99f6e4;
      border: 1px solid rgba(45, 212, 191, 0.55);
      font-size: 11px;
      font-family: ui-monospace, Consolas, monospace;
      padding: 1px 6px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .pin {
      position: fixed;
      pointer-events: auto;
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: linear-gradient(135deg, #0d9488, #0f766e);
      color: #ffffff;
      border: 2px solid #99f6e4;
      font-size: 11px;
      font-weight: 700;
      display: grid;
      place-items: center;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
      transform: translate(-50%, -50%);
      transition: transform 0.15s ease;
    }
    .pin:hover {
      transform: translate(-50%, -50%) scale(1.14);
    }
    .pin.resolved {
      opacity: 0.55;
      background: #134e4a;
    }
    .composer {
      position: fixed;
      pointer-events: auto;
      width: 280px;
      padding: 10px;
      border-radius: 12px;
      background: rgba(6, 29, 34, 0.94);
      backdrop-filter: blur(18px);
      border: 1px solid rgba(104, 224, 218, 0.4);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
      color: #ecf8f9;
      display: none;
      flex-direction: column;
      gap: 8px;
    }
    .composer-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: #99f6e4;
      font-family: ui-monospace, Consolas, monospace;
    }
    .composer textarea {
      width: 100%;
      min-height: 68px;
      box-sizing: border-box;
      padding: 7px 8px;
      border-radius: 8px;
      border: 1px solid rgba(104, 224, 218, 0.3);
      background: rgba(3, 16, 19, 0.9);
      color: #ecf8f9;
      font-family: inherit;
      font-size: 12.5px;
      resize: vertical;
      outline: none;
    }
    .composer textarea:focus {
      border-color: #2dd4bf;
    }
    .composer-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    .btn {
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid rgba(104, 224, 218, 0.25);
      background: rgba(14, 54, 62, 0.8);
      color: #ecf8f9;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn.primary {
      background: #14b8a6;
      color: #032220;
      border-color: #2dd4bf;
    }
    .flash-ring {
      position: fixed;
      pointer-events: none;
      border: 3px solid #2dd4bf;
      border-radius: 6px;
      box-shadow: 0 0 0 4px rgba(45, 212, 191, 0.3);
      display: none;
    }
  `;

  const hoverBox = document.createElement('div');
  hoverBox.className = 'hover-box';
  const hoverLabel = document.createElement('div');
  hoverLabel.className = 'hover-label';
  hoverBox.appendChild(hoverLabel);

  const pinsLayer = document.createElement('div');
  const flashRing = document.createElement('div');
  flashRing.className = 'flash-ring';

  const composer = document.createElement('div');
  composer.className = 'composer';
  composer.innerHTML = `
    <div class="composer-head">
      <span id="compTag">&lt;element&gt;</span>
      <span>ESC = Abbrechen</span>
    </div>
    <textarea id="compInput" placeholder="Kommentar zu diesem Element…"></textarea>
    <div class="composer-actions">
      <button class="btn" id="compCancel" type="button">Abbrechen</button>
      <button class="btn primary" id="compSave" type="button">Speichern</button>
    </div>
  `;

  shadow.append(style, hoverBox, pinsLayer, flashRing, composer);
  document.documentElement.appendChild(host);

  const compTag = shadow.getElementById('compTag');
  const compInput = shadow.getElementById('compInput');
  const compCancel = shadow.getElementById('compCancel');
  const compSave = shadow.getElementById('compSave');

  function buildSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift(`#${CSS.escape(cur.id)}`);
        break;
      }
      const parent = cur.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((s) => s.tagName === cur.tagName);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(cur) + 1})`;
        }
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(' > ');
  }

  function buildXPath(el) {
    if (el.id) return `//*[@id="${el.id}"]`;
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      let idx = 1;
      let sib = cur.previousElementSibling;
      while (sib) {
        if (sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(`${cur.tagName.toLowerCase()}[${idx}]`);
      cur = cur.parentElement;
    }
    return '/' + parts.join('/');
  }

  function captureElementMeta(el) {
    return {
      selector: buildSelector(el),
      xpath: buildXPath(el),
      tagName: el.tagName.toLowerCase(),
      id: el.id || '',
      classes: Array.from(el.classList || []).slice(0, 6),
      textSnippet: (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80)
    };
  }

  function findElementFromMeta(meta) {
    if (!meta) return null;
    if (meta.id) {
      const byId = document.getElementById(meta.id);
      if (byId) return byId;
    }
    if (meta.selector) {
      try {
        const bySel = document.querySelector(meta.selector);
        if (bySel) return bySel;
      } catch {
        // ignore invalid selector
      }
    }
    if (meta.xpath) {
      try {
        const res = document.evaluate(meta.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
        if (res.singleNodeValue) return res.singleNodeValue;
      } catch {
        // ignore
      }
    }
    return null;
  }

  function renderPins() {
    pinsLayer.innerHTML = '';
    activeComments.forEach((comment, index) => {
      const target = findElementFromMeta(comment.element);
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const pin = document.createElement('button');
      pin.className = `pin${comment.resolved ? ' resolved' : ''}`;
      pin.type = 'button';
      pin.textContent = String(index + 1);
      pin.title = comment.text;
      pin.style.left = `${Math.max(14, Math.min(window.innerWidth - 14, rect.right - 4))}px`;
      pin.style.top = `${Math.max(14, Math.min(window.innerHeight - 14, rect.top + 4))}px`;
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        flashElement(target);
      });
      pinsLayer.appendChild(pin);
    });
  }

  function flashElement(target) {
    const rect = target.getBoundingClientRect();
    flashRing.style.display = 'block';
    flashRing.style.left = `${rect.left - 3}px`;
    flashRing.style.top = `${rect.top - 3}px`;
    flashRing.style.width = `${rect.width + 6}px`;
    flashRing.style.height = `${rect.height + 6}px`;
    setTimeout(() => {
      flashRing.style.display = 'none';
    }, 1400);
  }

  function openComposerFor(target) {
    activeComposerEl = target;
    const rect = target.getBoundingClientRect();
    const meta = captureElementMeta(target);
    compTag.textContent = `<${meta.tagName}${meta.id ? '#' + meta.id : ''}>`;
    compInput.value = '';

    const left = Math.max(12, Math.min(window.innerWidth - 296, rect.left));
    const top =
      rect.bottom + 170 < window.innerHeight
        ? rect.bottom + 8
        : Math.max(12, rect.top - 165);

    composer.style.left = `${left}px`;
    composer.style.top = `${top}px`;
    composer.style.display = 'flex';
    compInput.focus();
  }

  function closeComposer() {
    composer.style.display = 'none';
    activeComposerEl = null;
  }

  async function saveComposer() {
    const text = compInput.value.trim();
    if (!text || !activeComposerEl) return;

    const meta = captureElementMeta(activeComposerEl);
    await chrome.runtime.sendMessage({
      type: 'COMMENT_CREATED',
      url: location.href,
      comment: {
        text,
        viewportAtCreation: {
          preset: window.innerWidth <= 480 ? 'mobile' : window.innerWidth <= 900 ? 'tablet' : 'desktop',
          width: window.innerWidth,
          height: window.innerHeight
        },
        element: meta
      }
    });

    closeComposer();
    setPicker(false);
    await chrome.runtime.sendMessage({ type: 'PICKER_STATE_CHANGED', active: false });
  }

  function setPicker(active) {
    pickerActive = active;
    document.documentElement.classList.toggle('web-annotator-picking', active);
    if (!active) {
      hoverBox.style.display = 'none';
      hoveredEl = null;
    }
  }

  document.addEventListener(
    'mousemove',
    (e) => {
      if (!pickerActive || composer.style.display === 'flex') return;
      const target = e.target;
      if (!target || target === host || host.contains(target)) return;
      hoveredEl = target;
      const rect = target.getBoundingClientRect();
      hoverBox.style.display = 'block';
      hoverBox.style.left = `${rect.left}px`;
      hoverBox.style.top = `${rect.top}px`;
      hoverBox.style.width = `${rect.width}px`;
      hoverBox.style.height = `${rect.height}px`;
      hoverLabel.textContent = `<${target.tagName.toLowerCase()}${target.id ? '#' + target.id : ''}>`;
    },
    true
  );

  document.addEventListener(
    'click',
    (e) => {
      if (!pickerActive) return;
      if (e.target === host || host.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (hoveredEl) openComposerFor(hoveredEl);
    },
    true
  );

  document.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') {
      if (composer.style.display === 'flex') {
        closeComposer();
      } else if (pickerActive) {
        setPicker(false);
        await chrome.runtime.sendMessage({ type: 'PICKER_STATE_CHANGED', active: false });
      }
    }
  });

  compCancel.addEventListener('click', closeComposer);
  compSave.addEventListener('click', saveComposer);
  compInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey)) {
      e.preventDefault();
      saveComposer();
    }
  });

  window.addEventListener('scroll', renderPins, { passive: true });
  window.addEventListener('resize', renderPins, { passive: true });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'PING') {
      sendResponse({ ok: true });
      return;
    }
    if (message.type === 'SET_PICKER') {
      setPicker(Boolean(message.active));
      sendResponse({ ok: true });
      return;
    }
    if (message.type === 'COMMENTS_SYNC') {
      activeComments = Array.isArray(message.comments) ? message.comments : [];
      renderPins();
      sendResponse({ ok: true });
      return;
    }
    if (message.type === 'REPOSITION_PINS') {
      requestAnimationFrame(renderPins);
      sendResponse({ ok: true });
      return;
    }
    if (message.type === 'SCROLL_TO_COMMENT') {
      const target = findElementFromMeta(message.comment?.element);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => flashElement(target), 280);
      }
      sendResponse({ found: Boolean(target) });
    }
  });

  chrome.runtime.sendMessage({ type: 'REQUEST_COMMENTS', url: location.href }).catch(() => {});
})();
