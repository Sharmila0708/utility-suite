import { initLayout } from '../../../shared/js/layout.js';
import { state, hasSignature, clearSignature, resetAllState } from './state.js';
import { renderSignature } from './processor.js';
import { exportSignature } from './exporter.js';

initLayout({ activeTool: 'signature-cleaner', basePath: '../../' });

const els = {
  dropZone: document.getElementById('drop-zone'),
  inputFile: document.getElementById('input-file'),
  dropEmpty: document.getElementById('drop-empty'),
  thumbPreview: document.getElementById('thumb-preview'),
  btnRotate: document.getElementById('btn-rotate'),
  btnClear: document.getElementById('btn-clear'),
  thresholdRange: document.getElementById('threshold-range'),
  thresholdVal: document.getElementById('threshold-val'),
  thresholdPresets: document.getElementById('threshold-presets'),
  strengthRange: document.getElementById('strength-range'),
  strengthVal: document.getElementById('strength-val'),
  inkColor: document.getElementById('ink-color'),
  optTrim: document.getElementById('opt-trim'),
  exportFormat: document.getElementById('export-format'),
  kbLimitWrap: document.getElementById('kb-limit-wrap'),
  maxKb: document.getElementById('max-kb'),
  btnDownload: document.getElementById('btn-download'),
  exportStatus: document.getElementById('export-status'),
  previewMeta: document.getElementById('preview-meta'),
  btnCompare: document.getElementById('btn-compare'),
  btnReset: document.getElementById('btn-reset'),
  canvasStage: document.getElementById('canvas-stage'),
  stageEmpty: document.getElementById('stage-empty'),
  canvas: document.getElementById('preview-canvas'),
};

let rafId = null;

function syncThresholdPresets(val) {
  els.thresholdPresets.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.threshold) === val);
  });
}

function updateUploadUI() {
  const ready = hasSignature();
  if (ready) {
    els.thumbPreview.src = state.url;
    els.thumbPreview.style.transform = `rotate(${state.rotation}deg)`;
    els.thumbPreview.hidden = false;
    els.dropEmpty.hidden = true;
  } else {
    els.thumbPreview.removeAttribute('src');
    els.thumbPreview.style.transform = '';
    els.thumbPreview.hidden = true;
    els.dropEmpty.hidden = false;
  }

  els.btnRotate.disabled = !ready;
  els.btnClear.disabled = !ready;
  els.btnCompare.disabled = !ready;
  els.btnDownload.disabled = !ready;
}

function updatePreview() {
  const ready = hasSignature();

  if (!ready) {
    els.canvas.hidden = true;
    els.stageEmpty.hidden = false;
    els.canvasStage.classList.add('is-checkerboard');
    els.previewMeta.textContent = 'Waiting for signature photo...';
    els.btnCompare.textContent = 'Show Original';
    els.exportStatus.textContent = 'Upload a signature photo to get started.';
    return;
  }

  const { metaText } = renderSignature(els.canvas, state);
  els.canvas.hidden = false;
  els.stageEmpty.hidden = true;
  els.previewMeta.textContent = metaText;
  els.btnCompare.textContent = state.showOriginal ? 'Show Cleaned' : 'Show Original';

  const showGrid = !state.showOriginal && state.bgMode === 'transparent';
  els.canvasStage.classList.toggle('is-checkerboard', showGrid);
  els.exportStatus.textContent = 'Ready to download. Processed strictly inside your browser.';
}

function scheduleRender() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    rafId = null;
    updatePreview();
  });
}

function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    els.exportStatus.textContent = 'Please select a valid image file (JPG, PNG, or WebP).';
    return;
  }

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    clearSignature();
    state.img = img;
    state.url = url;
    state.rotation = 0;
    state.showOriginal = false;
    updateUploadUI();
    updatePreview();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    els.exportStatus.textContent = 'Could not read that image. Try another JPG or PNG photo.';
  };
  img.src = url;
}

// File picker & drag-and-drop
els.inputFile.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) loadImageFile(file);
  els.inputFile.value = '';
});

els.dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropZone.classList.add('drag-over');
});

els.dropZone.addEventListener('dragleave', () => {
  els.dropZone.classList.remove('drag-over');
});

els.dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropZone.classList.remove('drag-over');
  const file = e.dataTransfer?.files?.[0];
  if (file) loadImageFile(file);
});

// Rotate & Clear
els.btnRotate.addEventListener('click', () => {
  if (!hasSignature()) return;
  state.rotation = (state.rotation + 90) % 360;
  updateUploadUI();
  updatePreview();
});

els.btnClear.addEventListener('click', () => {
  clearSignature();
  updateUploadUI();
  updatePreview();
});

// Background Removal slider & quick presets
els.thresholdRange.addEventListener('input', () => {
  state.threshold = Number(els.thresholdRange.value);
  els.thresholdVal.textContent = `${state.threshold}%`;
  syncThresholdPresets(state.threshold);
  state.showOriginal = false;
  scheduleRender();
});

els.thresholdPresets.addEventListener('click', (e) => {
  const btn = e.target.closest('.preset-chip');
  if (!btn) return;
  const val = Number(btn.dataset.threshold);
  state.threshold = val;
  els.thresholdRange.value = val;
  els.thresholdVal.textContent = `${val}%`;
  syncThresholdPresets(val);
  state.showOriginal = false;
  scheduleRender();
});

// Ink boldness, color & trim
els.strengthRange.addEventListener('input', () => {
  state.strength = Number(els.strengthRange.value);
  els.strengthVal.textContent = `${state.strength.toFixed(1)}x`;
  state.showOriginal = false;
  scheduleRender();
});

els.inkColor.addEventListener('change', () => {
  state.inkColor = els.inkColor.value;
  state.showOriginal = false;
  updatePreview();
});

els.optTrim.addEventListener('change', () => {
  state.autoTrim = els.optTrim.checked;
  state.showOriginal = false;
  updatePreview();
});

// Single Output Format dropdown (controls both file type & background together)
els.exportFormat.addEventListener('change', () => {
  const [format, bgMode] = els.exportFormat.value.split('-');
  state.format = format;
  state.bgMode = bgMode;
  els.kbLimitWrap.hidden = format !== 'jpg';
  state.showOriginal = false;
  updatePreview();
});

els.maxKb.addEventListener('input', () => {
  state.maxKb = els.maxKb.value;
});

// Compare & Reset
els.btnCompare.addEventListener('click', () => {
  if (!hasSignature()) return;
  state.showOriginal = !state.showOriginal;
  updatePreview();
});

els.btnReset.addEventListener('click', () => {
  resetAllState();
  els.thresholdRange.value = state.threshold;
  els.thresholdVal.textContent = `${state.threshold}%`;
  syncThresholdPresets(state.threshold);
  els.strengthRange.value = state.strength;
  els.strengthVal.textContent = `${state.strength.toFixed(1)}x`;
  els.inkColor.value = state.inkColor;
  els.optTrim.checked = state.autoTrim;
  els.exportFormat.value = `${state.format}-${state.bgMode}`;
  els.kbLimitWrap.hidden = true;
  els.maxKb.value = '';
  updateUploadUI();
  updatePreview();
});

// Download (temporarily ensure cleaned output is on canvas if user is viewing original)
els.btnDownload.addEventListener('click', async () => {
  if (!hasSignature()) return;
  els.btnDownload.disabled = true;
  els.exportStatus.textContent = 'Generating file locally...';

  const wasShowingOriginal = state.showOriginal;
  if (wasShowingOriginal) {
    state.showOriginal = false;
    renderSignature(els.canvas, state);
  }

  try {
    const { filename, sizeKb } = await exportSignature(els.canvas, state);
    els.exportStatus.textContent = `Downloaded ${filename} (${sizeKb} KB).`;
  } catch (err) {
    els.exportStatus.textContent = err.message || 'Export failed. Please try again.';
  } finally {
    if (wasShowingOriginal) {
      state.showOriginal = true;
      renderSignature(els.canvas, state);
    }
    els.btnDownload.disabled = !hasSignature();
  }
});

// Initial state
updateUploadUI();
updatePreview();
