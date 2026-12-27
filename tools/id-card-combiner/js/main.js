import { initLayout } from '../../../shared/js/layout.js';
import { state, hasBothSides, clearSide, resetAllState } from './state.js';
import { renderSheet } from './renderer.js';
import { exportCombined } from './exporter.js';

initLayout({ activeTool: 'id-card-combiner', basePath: '../../' });

const els = {
  canvas: document.getElementById('preview-canvas'),
  previewMeta: document.getElementById('preview-meta'),
  btnSwap: document.getElementById('btn-swap'),
  btnReset: document.getElementById('btn-reset'),
  btnDownload: document.getElementById('btn-download'),
  exportStatus: document.getElementById('export-status'),
  layoutGroup: document.getElementById('layout-group'),
  fitMode: document.getElementById('fit-mode'),
  colorMode: document.getElementById('color-mode'),
  gapRange: document.getElementById('gap-range'),
  gapValue: document.getElementById('gap-value'),
  optCutlines: document.getElementById('opt-cutlines'),
  optWatermark: document.getElementById('opt-watermark'),
  watermarkWrap: document.getElementById('watermark-text-wrap'),
  watermarkText: document.getElementById('watermark-text'),
  exportFormat: document.getElementById('export-format'),
  kbLimitWrap: document.getElementById('kb-limit-wrap'),
  maxKb: document.getElementById('max-kb'),
};

function updateSlotUI(side) {
  const slot = state[side];
  const thumb = document.getElementById(`thumb-${side}`);
  const empty = document.getElementById(`empty-${side}`);
  const actionBtns = document.querySelectorAll(`[data-side="${side}"].icon-btn`);

  if (slot.img) {
    thumb.src = slot.url;
    thumb.style.transform = `rotate(${slot.rotation}deg)`;
    thumb.hidden = false;
    empty.hidden = true;
    actionBtns.forEach((b) => (b.disabled = false));
  } else {
    thumb.removeAttribute('src');
    thumb.style.transform = '';
    thumb.hidden = true;
    empty.hidden = false;
    actionBtns.forEach((b) => (b.disabled = true));
  }
}

function updatePreview() {
  const { metaText } = renderSheet(els.canvas, state);
  els.previewMeta.textContent = metaText;

  const ready = hasBothSides();
  els.btnDownload.disabled = !ready;
  els.exportStatus.textContent = ready
    ? 'Ready to download. All processing stays 100% on your device.'
    : 'Upload both front and back images to enable download.';
}

function loadImageFile(side, file) {
  if (!file || !file.type.startsWith('image/')) return;

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    clearSide(side);
    state[side] = { img, url, rotation: 0 };
    updateSlotUI(side);
    updatePreview();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    els.exportStatus.textContent = 'Could not read that image. Try a JPG or PNG photo.';
  };
  img.src = url;
}

// Wire up file inputs & drag-and-drop for both sides
['front', 'back'].forEach((side) => {
  const input = document.getElementById(`input-${side}`);
  const dropzone = document.getElementById(`drop-${side}`);

  input.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadImageFile(side, file);
    input.value = '';
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('drag-over');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('drag-over');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImageFile(side, file);
  });
});

// Rotate & Clear buttons
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.icon-btn');
  if (!btn) return;
  const { action, side } = btn.dataset;
  if (!state[side]?.img) return;

  if (action === 'rotate') {
    state[side].rotation = (state[side].rotation + 90) % 360;
    updateSlotUI(side);
    updatePreview();
  } else if (action === 'clear') {
    clearSide(side);
    updateSlotUI(side);
    updatePreview();
  }
});

// Swap Front <-> Back
els.btnSwap.addEventListener('click', () => {
  const temp = state.front;
  state.front = state.back;
  state.back = temp;
  updateSlotUI('front');
  updateSlotUI('back');
  updatePreview();
});

// Layout selector
els.layoutGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  state.layout = btn.dataset.layout;
  els.layoutGroup.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b === btn);
  });
  updatePreview();
});

// Dropdowns & Sliders
els.fitMode.addEventListener('change', () => {
  state.fitMode = els.fitMode.value;
  updatePreview();
});

els.colorMode.addEventListener('change', () => {
  state.colorMode = els.colorMode.value;
  updatePreview();
});

els.gapRange.addEventListener('input', () => {
  state.gap = Number(els.gapRange.value);
  els.gapValue.textContent = `${state.gap} px`;
  updatePreview();
});

els.optCutlines.addEventListener('change', () => {
  state.cutlines = els.optCutlines.checked;
  updatePreview();
});

els.optWatermark.addEventListener('change', () => {
  state.watermark = els.optWatermark.checked;
  els.watermarkWrap.hidden = !state.watermark;
  updatePreview();
});

els.watermarkText.addEventListener('input', () => {
  state.watermarkText = els.watermarkText.value;
  updatePreview();
});

els.exportFormat.addEventListener('change', () => {
  state.format = els.exportFormat.value;
  els.kbLimitWrap.hidden = state.format !== 'jpg';
});

els.maxKb.addEventListener('input', () => {
  state.maxKb = els.maxKb.value;
});

// Reset All
els.btnReset.addEventListener('click', () => {
  resetAllState();
  els.fitMode.value = state.fitMode;
  els.colorMode.value = state.colorMode;
  els.gapRange.value = state.gap;
  els.gapValue.textContent = `${state.gap} px`;
  els.optCutlines.checked = state.cutlines;
  els.optWatermark.checked = state.watermark;
  els.watermarkWrap.hidden = true;
  els.watermarkText.value = state.watermarkText;
  els.exportFormat.value = state.format;
  els.kbLimitWrap.hidden = true;
  els.maxKb.value = '';
  els.layoutGroup.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.layout === state.layout);
  });
  updateSlotUI('front');
  updateSlotUI('back');
  updatePreview();
});

// Download button
els.btnDownload.addEventListener('click', async () => {
  if (!hasBothSides()) return;
  els.btnDownload.disabled = true;
  els.exportStatus.textContent = 'Generating file locally...';

  try {
    const { filename, sizeKb } = await exportCombined(els.canvas, state);
    els.exportStatus.textContent = `Downloaded ${filename} (${sizeKb} KB).`;
  } catch (err) {
    els.exportStatus.textContent = err.message || 'Export failed. Please try again.';
  } finally {
    els.btnDownload.disabled = !hasBothSides();
  }
});

// Initial render
updatePreview();
