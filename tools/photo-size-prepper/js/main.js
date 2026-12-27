/**
 * Photo Size Prepper — Main Entry Module
 */

import { initLayout } from '../../../shared/js/layout.js';
import {
  validateImageFile,
  formatBytes,
  triggerBlobDownload,
  stripExtension,
} from '../../../shared/js/file-utils.js';

import {
  state,
  applyPresetToState,
  resetCropTransforms,
  unitToPx,
  getExtensionForFormat,
} from './state.js';
import { initCropper, renderCropper, renderCroppedCanvas } from './cropper.js';
import { compressCanvas, generateSamplePortraitBlob } from './compressor.js';
import {
  showScreen,
  showProcessingOverlay,
  showLandingAlert,
  renderQuickPresetPills,
  renderPresetCards,
  setActiveEditorTab,
  syncControlsFromState,
  renderPreviewScreen,
  renderSuccessScreen,
  syncResponsiveAdjustBar,
} from './ui.js';

let processingCancelled = false;

// --- 1. Initialize Shared Header/Footer & Default Preset ---
initLayout({
  activeTool: 'photo-size-prepper',
  basePath: '../../',
  onBrandClick: () => {
    if (state.screen === 'editor' || state.screen === 'preview') {
      return window.confirm('Discard your current photo and return to the home page?');
    }
    return true;
  },
});

applyPresetToState('passport');
initCropper({
  onZoomChanged: (z) => {
    document.getElementById('zoom-slider').value = String(z);
    document.getElementById('zoom-value').textContent = `${Math.round(z * 100)}%`;
  },
});

renderQuickPresetPills(handleQuickPresetClick);
syncResponsiveAdjustBar();
window.addEventListener('resize', syncResponsiveAdjustBar);

// --- 2. Screen 1: Upload, Drag & Drop, Paste & Sample Photo ---
const fileInput = document.getElementById('file-input');
const dropZone = document.getElementById('drop-zone');

document.getElementById('btn-choose-photo').addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});

dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

document.getElementById('btn-retry-file').addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('is-dragover');
});

dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-dragover'));

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('is-dragover');
  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
    loadImageFile(e.dataTransfer.files[0]);
  }
});

fileInput.addEventListener('change', () => {
  if (fileInput.files && fileInput.files[0]) {
    loadImageFile(fileInput.files[0]);
    fileInput.value = '';
  }
});

// Global Ctrl+V / Cmd+V screenshot paste
window.addEventListener('paste', (e) => {
  if (state.screen !== 'landing') return;
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) loadImageFile(file);
      break;
    }
  }
});

// Sample Portrait button
document.getElementById('btn-load-sample').addEventListener('click', async (e) => {
  e.stopPropagation();
  const blob = await generateSamplePortraitBlob();
  const sampleFile = new File([blob], 'sample_portrait.jpg', { type: 'image/jpeg' });
  loadImageFile(sampleFile);
});

function handleQuickPresetClick(presetId) {
  applyPresetToState(presetId);
  renderQuickPresetPills(handleQuickPresetClick);
}

function loadImageFile(file) {
  const check = validateImageFile(file);
  if (!check.valid) {
    showLandingAlert(check.error, 'error');
    return;
  }
  showLandingAlert(check.warning, 'warning');

  if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
  const url = URL.createObjectURL(file);
  const img = new Image();

  img.onload = () => {
    state.file = file;
    state.fileName = file.name || 'photo.jpg';
    state.fileSizeBytes = file.size;
    state.image = img;
    state.imageUrl = url;
    resetCropTransforms();

    document.getElementById('orig-file-info').textContent =
      `${state.fileName} · ${img.width} × ${img.height} px · ${formatBytes(file.size)}`;

    showScreen('editor');
    setActiveEditorTab(state.presetId === 'custom' ? 'custom' : 'presets');
    renderPresetCards('', handleEditorPresetSelect);
    syncControlsFromState();
    requestAnimationFrame(() => renderCropper());
  };

  img.onerror = () => {
    showLandingAlert('Could not read this image file. Please try another JPG, PNG, or WEBP photo.', 'error');
  };

  img.src = url;
}

// --- 3. Screen 2 & 3: Editor Controls ---
document.getElementById('btn-replace-photo').addEventListener('click', () => fileInput.click());

document.getElementById('tab-btn-presets').addEventListener('click', () => setActiveEditorTab('presets'));
document.getElementById('tab-btn-custom').addEventListener('click', () => setActiveEditorTab('custom'));
document.getElementById('tab-btn-adjust').addEventListener('click', () => setActiveEditorTab('adjust'));

// Preset Search
const presetSearch = document.getElementById('preset-search');
const searchClear = document.getElementById('preset-search-clear');

presetSearch.addEventListener('input', () => {
  searchClear.classList.toggle('hidden', !presetSearch.value);
  renderPresetCards(presetSearch.value, handleEditorPresetSelect);
});

searchClear.addEventListener('click', () => {
  presetSearch.value = '';
  searchClear.classList.add('hidden');
  renderPresetCards('', handleEditorPresetSelect);
});

function handleEditorPresetSelect(presetId) {
  applyPresetToState(presetId);
  if (presetId === 'custom') setActiveEditorTab('custom');
  renderPresetCards(presetSearch.value, handleEditorPresetSelect);
  syncControlsFromState();
  renderCropper();
}

// Custom Dimensions & Units
const inputWidth = document.getElementById('input-width');
const inputHeight = document.getElementById('input-height');
const selectUnit = document.getElementById('select-unit');

inputWidth.addEventListener('input', () => {
  const newW = Math.max(20, unitToPx(inputWidth.value, state.unit, state.dpi));
  if (state.lockRatio && state.widthPx > 0) {
    const ratio = state.heightPx / state.widthPx;
    state.heightPx = Math.max(20, Math.round(newW * ratio));
  }
  state.widthPx = newW;
  syncControlsFromState();
  renderCropper();
});

inputHeight.addEventListener('input', () => {
  const newH = Math.max(20, unitToPx(inputHeight.value, state.unit, state.dpi));
  if (state.lockRatio && state.heightPx > 0) {
    const ratio = state.widthPx / state.heightPx;
    state.widthPx = Math.max(20, Math.round(newH * ratio));
  }
  state.heightPx = newH;
  syncControlsFromState();
  renderCropper();
});

document.getElementById('btn-lock-ratio').addEventListener('click', () => {
  state.lockRatio = !state.lockRatio;
  syncControlsFromState();
});

selectUnit.addEventListener('change', () => {
  state.unit = selectUnit.value;
  syncControlsFromState();
});

document.getElementById('select-dpi').addEventListener('change', (e) => {
  state.dpi = Number(e.target.value);
  syncControlsFromState();
});

// KB Limit Controls
document.getElementById('toggle-limit-kb').addEventListener('change', (e) => {
  state.limitKB = e.target.checked;
  syncControlsFromState();
});

document.getElementById('input-min-kb').addEventListener('input', (e) => {
  const val = Number(e.target.value);
  state.minKB = val > 0 ? val : null;
  syncControlsFromState();
});

document.getElementById('input-max-kb').addEventListener('input', (e) => {
  const val = Number(e.target.value);
  state.maxKB = val > 0 ? val : 50;
  syncControlsFromState();
});

document.querySelectorAll('.kb-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    state.maxKB = Number(chip.dataset.kb);
    state.limitKB = true;
    syncControlsFromState();
  });
});

// Format & Background Swatches
document.querySelectorAll('#format-pills .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.format = btn.dataset.format;
    syncControlsFromState();
    renderCropper();
  });
});

document.querySelectorAll('#bg-swatches .bg-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.bgColor = btn.dataset.bg;
    syncControlsFromState();
    renderCropper();
  });
});

// Canvas Adjust Bar
document.getElementById('zoom-slider').addEventListener('input', (e) => {
  state.zoom = Number(e.target.value);
  document.getElementById('zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  renderCropper();
});

document.getElementById('btn-zoom-in').addEventListener('click', () => {
  state.zoom = Math.min(3, Number((state.zoom + 0.15).toFixed(2)));
  syncControlsFromState();
  renderCropper();
});

document.getElementById('btn-zoom-out').addEventListener('click', () => {
  state.zoom = Math.max(0.5, Number((state.zoom - 0.15).toFixed(2)));
  syncControlsFromState();
  renderCropper();
});

function rotateBy(deg) {
  state.rotate = (state.rotate + deg + 360) % 360;
  state.panX = 0;
  state.panY = 0;
  renderCropper();
}

document.getElementById('btn-rotate-left').addEventListener('click', () => rotateBy(-90));
document.getElementById('btn-rotate-right').addEventListener('click', () => rotateBy(90));
document.getElementById('btn-mobile-rotate').addEventListener('click', () => rotateBy(90));

document.getElementById('btn-flip-h').addEventListener('click', () => {
  state.flipH = !state.flipH;
  renderCropper();
});

document.getElementById('straighten-slider').addEventListener('input', (e) => {
  state.straighten = Number(e.target.value);
  document.getElementById('straighten-value').textContent = `${state.straighten}°`;
  renderCropper();
});

document.getElementById('btn-toggle-guide').addEventListener('click', () => {
  state.showGuide = !state.showGuide;
  if (state.showGuide && state.guideType === 'none') state.guideType = 'oval';
  syncControlsFromState();
  renderCropper();
});

document.getElementById('btn-reset-crop').addEventListener('click', () => {
  resetCropTransforms();
  syncControlsFromState();
  renderCropper();
});

// --- 4. Screen 4 & 5: Compression & Compliance Preview ---
document.getElementById('btn-preview-compliance').addEventListener('click', () => {
  state.padToMinKB = false;
  runCompressionAndPreview(null);
});

document.getElementById('btn-cancel-processing').addEventListener('click', () => {
  processingCancelled = true;
  showProcessingOverlay(false);
});

async function runCompressionAndPreview(manualQuality = null) {
  processingCancelled = false;

  // Show local processing overlay only if compression takes > 300ms
  const overlayTimer = setTimeout(() => {
    const label = state.limitKB
      ? `Finding the sharpest quality under ${state.maxKB} KB...`
      : 'Preparing your photo locally...';
    showProcessingOverlay(true, label);
  }, 300);

  const croppedCanvas = renderCroppedCanvas(state.widthPx, state.heightPx);
  const result = await compressCanvas(croppedCanvas, {
    format: state.format,
    limitKB: state.limitKB,
    minKB: state.minKB,
    maxKB: state.maxKB,
    dpi: state.dpi,
    manualQuality,
    padToMinKB: state.padToMinKB,
  });

  clearTimeout(overlayTimer);
  showProcessingOverlay(false);

  if (processingCancelled) return;

  if (state.output.dataUrl) URL.revokeObjectURL(state.output.dataUrl);
  state.output = {
    ...result,
    downloadName:
      state.output.downloadName || `${stripExtension(state.fileName)}_${state.widthPx}x${state.heightPx}`,
  };

  showScreen('preview');
  renderPreviewScreen({
    onAutoFixDimensions: handleAutoFixDimensions,
    onEnablePadding: () => {
      state.padToMinKB = true;
      runCompressionAndPreview(null);
    },
  });
}

async function handleAutoFixDimensions() {
  // Proportionally scale dimensions down until the file fits under maxKB
  const ratio = Math.sqrt((state.maxKB * 0.85) / Math.max(1, state.output.lowestPossibleKB || state.output.sizeKB));
  state.widthPx = Math.max(40, Math.round(state.widthPx * ratio));
  state.heightPx = Math.max(40, Math.round(state.heightPx * ratio));
  syncControlsFromState();
  await runCompressionAndPreview(null);
}

// Preview Comparison Toggle & Manual Quality Slider
document.getElementById('view-side-by-side').addEventListener('click', () => {
  document.getElementById('view-side-by-side').classList.add('is-active');
  document.getElementById('view-split-slider').classList.remove('is-active');
  document.getElementById('compare-side-by-side').classList.remove('hidden');
  document.getElementById('compare-split').classList.add('hidden');
});

document.getElementById('view-split-slider').addEventListener('click', () => {
  document.getElementById('view-split-slider').classList.add('is-active');
  document.getElementById('view-side-by-side').classList.remove('is-active');
  document.getElementById('compare-split').classList.remove('hidden');
  document.getElementById('compare-side-by-side').classList.add('hidden');
});

document.getElementById('split-range').addEventListener('input', (e) => {
  const pct = Number(e.target.value);
  document.getElementById('split-clip-wrapper').style.width = `${pct}%`;
  document.getElementById('split-orig-img').style.width = `${pct > 0 ? (10000 / pct) : 100}%`;
});

let qualityTimer = null;
document.getElementById('quality-slider').addEventListener('input', (e) => {
  const q = Number(e.target.value);
  document.getElementById('quality-value').textContent = `${q}%`;
  clearTimeout(qualityTimer);
  qualityTimer = setTimeout(() => runCompressionAndPreview(q), 120);
});

const goBackToCrop = () => {
  showScreen('editor');
  requestAnimationFrame(() => renderCropper());
};
document.getElementById('btn-back-to-crop-top').addEventListener('click', goBackToCrop);
document.getElementById('btn-back-to-crop').addEventListener('click', goBackToCrop);

// --- 5. Screen 6: Real Download & Success Actions ---
function performDownload() {
  if (!state.output.blob) return;
  const base = stripExtension(document.getElementById('input-filename').value || state.output.downloadName);
  state.output.downloadName = base || 'portal_photo';
  const ext = getExtensionForFormat(state.format);
  triggerBlobDownload(state.output.blob, `${state.output.downloadName}${ext}`);
}

document.getElementById('btn-download-ready').addEventListener('click', () => {
  renderSuccessScreen();
  performDownload();
  showScreen('success');
});

document.getElementById('btn-download-again').addEventListener('click', performDownload);

document.getElementById('btn-prep-signature').addEventListener('click', () => {
  applyPresetToState('signature');
  renderQuickPresetPills(handleQuickPresetClick);
  showScreen('landing');
  fileInput.click();
});

document.getElementById('btn-resize-another').addEventListener('click', () => {
  showScreen('landing');
  showLandingAlert(null);
});
