// js/ui.js
// Selection-screen controller (pure DOM). Reads data.js, builds the pickers,
// loads the chosen photo into an HTMLImageElement, then drives ar.js + HUD.
// Touches NO three.js / MindAR / canvas — only data + DOM + ar.js exports.

import { PHOTOS, DEVICES, CONTEXTS, JOURNEY, getPhoto } from './data.js';
import { startAR, stopAR, setComposite } from './ar.js';

// JOURNEY is imported per the spec's ui.js import set; the in-AR HUD uses
// ar.js onState for stage info, so JOURNEY is not read directly here.
void JOURNEY;

// ---------------------------------------------------------------------------
// Module-internal selection state
// ---------------------------------------------------------------------------
const state = {
  // The currently chosen photo source.
  // kind 'catalog'  -> use a PHOTOS entry (remote/bundled src, relative path)
  // kind 'upload'   -> use an object-URL from a local file (no crossOrigin)
  photoKind: 'catalog',
  photoId: null,        // valid when photoKind === 'catalog'
  uploadUrl: null,      // valid when photoKind === 'upload' (object URL)
  mode: 'journey',      // 'journey' | 'explorer'
  deviceId: null,       // explorer initial device
  contextId: null       // explorer initial context
};

// Cached DOM references (filled in initUI)
const el = {};

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------
function $(id) {
  return document.getElementById(id);
}

function clearChildren(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

function setSelected(container, selectedEl) {
  if (!container) return;
  const buttons = container.querySelectorAll('.is-selected');
  buttons.forEach((b) => b.classList.remove('is-selected'));
  if (selectedEl) selectedEl.classList.add('is-selected');
}

// ---------------------------------------------------------------------------
// (1) Photo picker
// ---------------------------------------------------------------------------
function buildPhotoPicker() {
  const picker = el.photoPicker;
  if (!picker) return;
  clearChildren(picker);

  PHOTOS.forEach((photo, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'photo-btn';
    btn.dataset.photoId = photo.id;

    const label = document.createElement('span');
    label.className = 'photo-btn-label';
    label.textContent = photo.label;
    btn.appendChild(label);

    if (photo.credit) {
      const credit = document.createElement('span');
      credit.className = 'photo-btn-credit';
      credit.textContent = photo.credit;
      btn.appendChild(credit);
    }

    btn.addEventListener('click', () => {
      selectCatalogPhoto(photo.id, btn);
    });

    picker.appendChild(btn);

    // default-select PHOTOS[0]
    if (index === 0) {
      selectCatalogPhoto(photo.id, btn);
    }
  });
}

function selectCatalogPhoto(photoId, btn) {
  state.photoKind = 'catalog';
  state.photoId = photoId;
  // selecting a catalog photo overrides any active upload selection
  clearUploadActive();
  setSelected(el.photoPicker, btn);
}

// ---------------------------------------------------------------------------
// (2) Local upload
// ---------------------------------------------------------------------------
function setupUpload() {
  const input = el.photoUpload;
  if (!input) return;

  input.addEventListener('change', (ev) => {
    const file = ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;

    // Revoke any previous object URL to avoid leaks.
    if (state.uploadUrl) {
      try { URL.revokeObjectURL(state.uploadUrl); } catch (e) { /* ignore */ }
    }

    state.uploadUrl = URL.createObjectURL(file);
    state.photoKind = 'upload';
    state.photoId = null;

    // clear catalog selection; mark upload label active
    setSelected(el.photoPicker, null);
    if (el.photoUploadLabel) el.photoUploadLabel.classList.add('is-selected');
  });
}

function clearUploadActive() {
  if (el.photoUploadLabel) el.photoUploadLabel.classList.remove('is-selected');
  // Note: we intentionally keep state.uploadUrl around so re-selecting upload
  // is cheap; it is revoked only when a new file is chosen or on next upload.
}

// ---------------------------------------------------------------------------
// (3) Mode toggle (radio-style)
// ---------------------------------------------------------------------------
function setupModeToggle() {
  const journeyBtn = el.modeJourney;
  const explorerBtn = el.modeExplorer;

  function applyMode(mode) {
    state.mode = mode;
    const isJourney = mode === 'journey';

    if (journeyBtn) {
      journeyBtn.classList.toggle('is-selected', isJourney);
      journeyBtn.setAttribute('aria-checked', String(isJourney));
    }
    if (explorerBtn) {
      explorerBtn.classList.toggle('is-selected', !isJourney);
      explorerBtn.setAttribute('aria-checked', String(!isJourney));
    }

    // explorer reveals #explorer-controls, journey hides it
    if (el.explorerControls) {
      el.explorerControls.classList.toggle('hidden', isJourney);
    }
  }

  if (journeyBtn) {
    journeyBtn.addEventListener('click', () => applyMode('journey'));
  }
  if (explorerBtn) {
    explorerBtn.addEventListener('click', () => applyMode('explorer'));
  }

  // default journey
  applyMode('journey');
}

// ---------------------------------------------------------------------------
// (4) Explorer device + context pickers (initial composite values)
// ---------------------------------------------------------------------------
function buildDevicePicker() {
  const picker = el.devicePicker;
  if (!picker) return;
  clearChildren(picker);

  DEVICES.forEach((device, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'device-btn';
    btn.dataset.deviceId = device.id;
    btn.textContent = device.label;

    btn.addEventListener('click', () => {
      state.deviceId = device.id;
      setSelected(picker, btn);
    });

    picker.appendChild(btn);

    if (index === 0) {
      state.deviceId = device.id;
      setSelected(picker, btn);
    }
  });
}

function buildContextPicker() {
  const picker = el.contextPicker;
  if (!picker) return;
  clearChildren(picker);

  CONTEXTS.forEach((context, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'context-btn';
    btn.dataset.contextId = context.id;
    btn.textContent = context.label;

    btn.addEventListener('click', () => {
      state.contextId = context.id;
      setSelected(picker, btn);
    });

    picker.appendChild(btn);

    if (index === 0) {
      state.contextId = context.id;
      setSelected(picker, btn);
    }
  });
}

// ---------------------------------------------------------------------------
// AR-overlay Explorer controls (in-AR pickers that drive setComposite)
// Built into #ar-explorer-controls. Only meaningful in explorer mode.
// ---------------------------------------------------------------------------
const arExplorer = {
  deviceId: null,
  contextId: null
};

function buildArExplorerControls() {
  const host = el.arExplorerControls;
  if (!host) return;
  clearChildren(host);

  // Device row
  const deviceRow = document.createElement('div');
  deviceRow.className = 'ar-explorer-row';
  deviceRow.dataset.group = 'device';

  DEVICES.forEach((device) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ar-explorer-btn';
    btn.dataset.deviceId = device.id;
    btn.textContent = device.label;
    btn.addEventListener('click', () => {
      arExplorer.deviceId = device.id;
      setSelected(deviceRow, btn);
      setComposite(arExplorer.deviceId, arExplorer.contextId);
    });
    deviceRow.appendChild(btn);
  });

  // Context row
  const contextRow = document.createElement('div');
  contextRow.className = 'ar-explorer-row';
  contextRow.dataset.group = 'context';

  CONTEXTS.forEach((context) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ar-explorer-btn';
    btn.dataset.contextId = context.id;
    btn.textContent = context.label;
    btn.addEventListener('click', () => {
      arExplorer.contextId = context.id;
      setSelected(contextRow, btn);
      setComposite(arExplorer.deviceId, arExplorer.contextId);
    });
    contextRow.appendChild(btn);
  });

  host.appendChild(deviceRow);
  host.appendChild(contextRow);
}

// Sync the in-AR explorer controls to a given device/context (highlight only).
function syncArExplorerSelection(deviceId, contextId) {
  arExplorer.deviceId = deviceId;
  arExplorer.contextId = contextId;
  const host = el.arExplorerControls;
  if (!host) return;

  const deviceRow = host.querySelector('[data-group="device"]');
  const contextRow = host.querySelector('[data-group="context"]');

  if (deviceRow) {
    const target = deviceRow.querySelector(`[data-device-id="${deviceId}"]`);
    setSelected(deviceRow, target || null);
  }
  if (contextRow) {
    const target = contextRow.querySelector(`[data-context-id="${contextId}"]`);
    setSelected(contextRow, target || null);
  }
}

// ---------------------------------------------------------------------------
// Photo loading: resolve to a loaded (or errored) HTMLImageElement.
// MUST resolve even on error — on error we still pass the Image (renderers
// draws a "Bild fehlt" placeholder).
// ---------------------------------------------------------------------------
function resolveChosenSrc() {
  if (state.photoKind === 'upload' && state.uploadUrl) {
    return { src: state.uploadUrl, remote: false, focal: { x: 0.5, y: 0.5 }, meta: null };
  }
  // Fall back to catalog. Guard against an unknown id.
  const photo = getPhoto(state.photoId) || PHOTOS[0];
  return {
    src: photo ? photo.src : '',
    remote: true,
    focal: (photo && photo.focal) || { x: 0.5, y: 0.5 },
    meta: (photo && photo.meta) || null
  };
}

function loadPhotoImage() {
  const { src, remote, focal, meta } = resolveChosenSrc();
  return new Promise((resolve) => {
    const img = new Image();
    // Crop-Fokus + foto-spezifische Chrome-Texte an die Instanz hängen
    // (renderers.js liest img.__focal / img.__meta).
    img.__focal = focal;
    img.__meta = meta;
    // crossOrigin only for remote sources (needed so the canvas stays untainted
    // and CanvasTexture can read it); object URLs are same-origin -> no flag.
    if (remote) img.crossOrigin = 'anonymous';

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(img);
    };

    img.onload = finish;
    img.onerror = finish; // resolve anyway -> placeholder downstream
    img.src = src;

    // Edge case: empty src never fires events -> resolve on next tick.
    if (!src) {
      // microtask is enough; image stays !complete so placeholder kicks in
      Promise.resolve().then(finish);
    }
  });
}

// ---------------------------------------------------------------------------
// (5) Start button -> launch AR
// ---------------------------------------------------------------------------
function setupStartButton() {
  const btn = el.startBtn;
  if (!btn) return;

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    let img;
    try {
      img = await loadPhotoImage();

      // Switch screens: hide selection, show AR overlay.
      if (el.selectionScreen) el.selectionScreen.classList.add('hidden');
      if (el.arOverlay) el.arOverlay.classList.remove('hidden');

      // In explorer mode, prime the in-AR controls highlight to the initial pair.
      if (state.mode === 'explorer') {
        syncArExplorerSelection(state.deviceId, state.contextId);
      }

      await startAR({
        photoImage: img,
        mode: state.mode,
        deviceId: state.deviceId,
        contextId: state.contextId,
        onState: handleState
      });
    } catch (err) {
      // startAR failed (e.g. camera permission denied) -> return to selection.
      console.error('startAR failed:', err);
      if (el.arOverlay) el.arOverlay.classList.add('hidden');
      if (el.selectionScreen) el.selectionScreen.classList.remove('hidden');
      try { stopAR(); } catch (e) { /* ignore */ }
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------------------------------------------------------------------------
// (6) HUD state handler — fired by ar.js onState on every composite/track change
//     state = { mode, stageIndex, stageCount, deviceId, contextId,
//               deviceLabel, contextLabel, isLast, tracking }
// ---------------------------------------------------------------------------
function handleState(s) {
  if (!s) return;

  // Stage label
  if (el.hudStage) {
    if (s.mode === 'journey') {
      el.hudStage.textContent =
        `${s.stageIndex + 1} / ${s.stageCount} — ${s.deviceLabel} · ${s.contextLabel}`;
    } else {
      el.hudStage.textContent = `${s.deviceLabel} · ${s.contextLabel}`;
    }
  }

  // Hint line
  if (el.hudHint) {
    let hint;
    if (!s.tracking) {
      hint = 'Kamera auf den Marker richten';
    } else if (s.mode === 'journey' && !s.isLast) {
      hint = 'Tippen für den nächsten Schritt';
    } else if (s.mode === 'journey' && s.isLast) {
      hint = 'Ende der Reise';
    } else {
      hint = 'Gerät & Kontext frei wählen';
    }
    el.hudHint.textContent = hint;
  }

  // Explorer in-AR controls visibility + selection sync
  if (el.arExplorerControls) {
    if (s.mode === 'explorer') {
      el.arExplorerControls.classList.remove('hidden');
      syncArExplorerSelection(s.deviceId, s.contextId);
    } else {
      el.arExplorerControls.classList.add('hidden');
    }
  }
}

// ---------------------------------------------------------------------------
// (7) Exit button -> stop AR, back to selection
// ---------------------------------------------------------------------------
function setupExitButton() {
  const btn = el.exitBtn;
  if (!btn) return;

  btn.addEventListener('click', () => {
    stopAR();
    if (el.arOverlay) el.arOverlay.classList.add('hidden');
    if (el.selectionScreen) el.selectionScreen.classList.remove('hidden');
  });
}

// ---------------------------------------------------------------------------
// initUI — entry point, called at module bottom.
// ---------------------------------------------------------------------------
export function initUI() {
  // Cache canonical element ids (section 7 of the spec).
  el.selectionScreen   = $('selection-screen');
  el.arOverlay         = $('ar-overlay');
  el.hud               = $('hud');

  el.photoPicker       = $('photo-picker');
  el.photoUpload       = $('photo-upload');
  el.photoUploadLabel  = $('photo-upload-label');
  el.modeJourney       = $('mode-journey');
  el.modeExplorer      = $('mode-explorer');
  el.explorerControls  = $('explorer-controls');
  el.devicePicker      = $('device-picker');
  el.contextPicker     = $('context-picker');
  el.startBtn          = $('start-btn');

  el.hudStage          = $('hud-stage');
  el.hudHint           = $('hud-hint');
  el.arExplorerControls= $('ar-explorer-controls');
  el.exitBtn           = $('exit-btn');

  // Build pickers + wire controls.
  buildPhotoPicker();
  setupUpload();
  setupModeToggle();
  buildDevicePicker();
  buildContextPicker();
  buildArExplorerControls();
  setupStartButton();
  setupExitButton();

  // AR overlay starts hidden (index.html sets .hidden); ensure consistent start.
  if (el.arOverlay && !el.arOverlay.classList.contains('hidden')) {
    el.arOverlay.classList.add('hidden');
  }
  if (el.selectionScreen) {
    el.selectionScreen.classList.remove('hidden');
  }
}

// Run as soon as the DOM is ready (module scripts are deferred, so the DOM is
// usually parsed already, but guard for safety).
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initUI, { once: true });
} else {
  initUI();
}
