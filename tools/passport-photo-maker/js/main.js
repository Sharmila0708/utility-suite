import { initLayout } from '../../../shared/js/layout.js';
import {
  PASSPORT_SIZES,
  BG_COLORS,
  state,
  hasPhoto,
  hasResult,
  clearResult,
  clearPhoto,
  resetSettingsKeepPhoto,
} from './state.js';
import { extractForegroundMask } from './segmenter.js';
import { exportPassportPhoto } from './exporter.js';

initLayout({ activeTool: 'passport-photo-maker', basePath: '../../' });

const MAX_SOURCE_DIM = 2000;
const MAX_UNDO_STEPS = 12;

const BRUSH_HINTS = {
  view: 'Pick Erase to remove stray spots, or Restore to bring back missing parts.',
  erase: 'Drag over stray spots near hair, ears, or shoulders to erase them.',
  restore: 'Drag over missing hair or clothes to bring them back.',
};

const els = {
  dropZone: document.getElementById('drop-zone'),
  inputFile: document.getElementById('input-file'),
  dropEmpty: document.getElementById('drop-empty'),
  thumbPreview: document.getElementById('thumb-preview'),
  btnRotate: document.getElementById('btn-rotate'),
  btnClear: document.getElementById('btn-clear'),
  btnCenter: document.getElementById('btn-center'),
  passportSize: document.getElementById('passport-size'),
  zoomRange: document.getElementById('zoom-range'),
  zoomVal: document.getElementById('zoom-val'),
  btnRemoveBg: document.getElementById('btn-remove-bg'),
  aiStatus: document.getElementById('ai-status'),
  resultControls: document.getElementById('result-controls'),
  edgeRange: document.getElementById('edge-range'),
  edgeVal: document.getElementById('edge-val'),
  brightnessRange: document.getElementById('brightness-range'),
  brightnessVal: document.getElementById('brightness-val'),
  brushModeGroup: document.getElementById('brush-mode-group'),
  brushHint: document.getElementById('brush-hint'),
  brushSizeWrap: document.getElementById('brush-size-wrap'),
  brushSizeRange: document.getElementById('brush-size-range'),
  brushSizeVal: document.getElementById('brush-size-val'),
  btnUndo: document.getElementById('btn-undo'),
  btnClearEdits: document.getElementById('btn-clear-edits'),
  exportFormat: document.getElementById('export-format'),
  kbLimitWrap: document.getElementById('kb-limit-wrap'),
  maxKb: document.getElementById('max-kb'),
  btnDownload: document.getElementById('btn-download'),
  exportStatus: document.getElementById('export-status'),
  previewMeta: document.getElementById('preview-meta'),
  btnModeToggle: document.getElementById('btn-mode-toggle'),
  btnReset: document.getElementById('btn-reset'),
  canvasStage: document.getElementById('canvas-stage'),
  stageEmpty: document.getElementById('stage-empty'),
  previewFrame: document.getElementById('preview-frame'),
  canvas: document.getElementById('preview-canvas'),
  guideOverlay: document.getElementById('guide-overlay'),
  brushCursor: document.getElementById('brush-cursor'),
};

let cropDrag = null;
let brushDrag = null;
let rafId = null;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getTargetSize() {
  return PASSPORT_SIZES[state.sizeKey] || PASSPORT_SIZES['35x45'];
}

function createTouchupCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

function buildSourceCanvas(img, rotation) {
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;
  const scale = Math.min(1, MAX_SOURCE_DIM / Math.max(origW, origH));

  const drawW = Math.max(1, Math.round(origW * scale));
  const drawH = Math.max(1, Math.round(origH * scale));
  const isRotated = rotation % 180 !== 0;

  const w = isRotated ? drawH : drawW;
  const h = isRotated ? drawW : drawH;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return canvas;
}

function drawCropToCanvas(targetCanvas) {
  const { width: outW, height: outH } = getTargetSize();
  targetCanvas.width = outW;
  targetCanvas.height = outH;

  const ctx = targetCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  const src = state.sourceCanvas;
  const srcW = src.width;
  const srcH = src.height;

  const baseScale = Math.max(outW / srcW, outH / srcH);
  const scale = baseScale * state.zoom;
  const drawW = srcW * scale;
  const drawH = srcH * scale;

  const maxPanX = Math.max(0, (drawW - outW) / 2);
  const maxPanY = Math.max(0, (drawH - outH) / 2);
  state.panX = clamp(state.panX, -maxPanX, maxPanX);
  state.panY = clamp(state.panY, -maxPanY, maxPanY);

  const dx = (outW - drawW) / 2 + state.panX;
  const dy = (outH - drawH) / 2 + state.panY;

  ctx.drawImage(src, dx, dy, drawW, drawH);

  const visibleSrcW = outW / scale;
  const visibleSrcH = outH / scale;
  const isLowRes = visibleSrcW < outW * 0.55 || visibleSrcH < outH * 0.55;
  return { outW, outH, isLowRes };
}

function renderComposite(targetCanvas) {
  const { width: outW, height: outH } = state.croppedCanvas;
  targetCanvas.width = outW;
  targetCanvas.height = outH;

  const ctx = targetCanvas.getContext('2d');
  const bgHex = BG_COLORS[state.bgMode];

  if (bgHex) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, outW, outH);
  } else {
    ctx.clearRect(0, 0, outW, outH);
  }

  // Apply brightness only to the person layer, leaving pure white/blue BG clean
  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = outW;
  fgCanvas.height = outH;
  const fgCtx = fgCanvas.getContext('2d');

  if ('filter' in fgCtx) {
    fgCtx.filter = `brightness(${state.brightness}%)`;
  }
  fgCtx.drawImage(state.croppedCanvas, 0, 0);
  if ('filter' in fgCtx) {
    fgCtx.filter = 'none';
  }

  // Build smoothed alpha mask from AI foreground probabilities
  const { data, width: mw, height: mh } = state.fgMask;
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = mw;
  maskCanvas.height = mh;
  const maskCtx = maskCanvas.getContext('2d');
  const maskImg = maskCtx.createImageData(mw, mh);

  // Higher edge slider trims more faint background halo around hair/shoulders
  const cutoff = 0.40 + (state.edge / 100) * 0.50;
  const feather = 0.08;
  const lo = Math.max(0, cutoff - feather);
  const hi = Math.min(1, cutoff + feather);
  const range = Math.max(0.001, hi - lo);

  for (let i = 0; i < data.length; i++) {
    let t = (data[i] - lo) / range;
    t = clamp(t, 0, 1);
    const alpha = t * t * (3 - 2 * t);
    const o = i * 4;
    maskImg.data[o] = 255;
    maskImg.data[o + 1] = 255;
    maskImg.data[o + 2] = 255;
    maskImg.data[o + 3] = Math.round(alpha * 255);
  }
  maskCtx.putImageData(maskImg, 0, 0);

  // Combine AI mask with manual Erase and Restore layers
  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = outW;
  alphaCanvas.height = outH;
  const alphaCtx = alphaCanvas.getContext('2d');
  alphaCtx.imageSmoothingEnabled = true;
  alphaCtx.imageSmoothingQuality = 'high';
  alphaCtx.drawImage(maskCanvas, 0, 0, mw, mh, 0, 0, outW, outH);

  if (state.eraseCanvas) {
    alphaCtx.globalCompositeOperation = 'destination-out';
    alphaCtx.drawImage(state.eraseCanvas, 0, 0);
  }
  if (state.restoreCanvas) {
    alphaCtx.globalCompositeOperation = 'source-over';
    alphaCtx.drawImage(state.restoreCanvas, 0, 0);
  }
  alphaCtx.globalCompositeOperation = 'source-over';

  fgCtx.globalCompositeOperation = 'destination-in';
  fgCtx.drawImage(alphaCanvas, 0, 0);
  fgCtx.globalCompositeOperation = 'source-over';

  ctx.drawImage(fgCanvas, 0, 0);
  return { outW, outH };
}

function scheduleCompositeRender() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    if (hasResult() && state.viewMode === 'result') {
      renderComposite(els.canvas);
    }
  });
}

function pushUndoSnapshot() {
  if (!state.eraseCanvas || !state.restoreCanvas) return;
  const eCtx = state.eraseCanvas.getContext('2d', { willReadFrequently: true });
  const rCtx = state.restoreCanvas.getContext('2d', { willReadFrequently: true });
  const w = state.eraseCanvas.width;
  const h = state.eraseCanvas.height;

  state.undoStack.push({
    eraseData: eCtx.getImageData(0, 0, w, h),
    restoreData: rCtx.getImageData(0, 0, w, h),
    hasEdits: state.hasEdits,
  });

  if (state.undoStack.length > MAX_UNDO_STEPS) {
    state.undoStack.shift();
  }
}

function paintDab(targetCtx, oppositeCtx, x, y, radius) {
  const innerR = radius * 0.45;
  const grad = targetCtx.createRadialGradient(x, y, innerR, x, y, radius);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.fillStyle = grad;
  targetCtx.beginPath();
  targetCtx.arc(x, y, radius, 0, Math.PI * 2);
  targetCtx.fill();

  oppositeCtx.globalCompositeOperation = 'destination-out';
  oppositeCtx.fillStyle = grad;
  oppositeCtx.beginPath();
  oppositeCtx.arc(x, y, radius, 0, Math.PI * 2);
  oppositeCtx.fill();
  oppositeCtx.globalCompositeOperation = 'source-over';
}

function paintSegment(x0, y0, x1, y1) {
  if (!state.eraseCanvas || !state.restoreCanvas) return;
  const isErase = state.brushMode === 'erase';
  const targetCtx = (isErase ? state.eraseCanvas : state.restoreCanvas).getContext('2d', {
    willReadFrequently: true,
  });
  const oppositeCtx = (isErase ? state.restoreCanvas : state.eraseCanvas).getContext('2d', {
    willReadFrequently: true,
  });

  const radius = state.brushSize / 2;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);

  if (dist === 0) {
    paintDab(targetCtx, oppositeCtx, x0, y0, radius);
    return;
  }

  const stepSize = Math.max(1.5, radius * 0.25);
  const steps = Math.ceil(dist / stepSize);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    paintDab(targetCtx, oppositeCtx, x0 + dx * t, y0 + dy * t, radius);
  }
}

function getCanvasPoint(e) {
  const rect = els.canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * els.canvas.width,
    y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * els.canvas.height,
    rect,
  };
}

function updateBrushCursor(e) {
  const activeBrush =
    hasResult() &&
    state.viewMode === 'result' &&
    state.brushMode !== 'view' &&
    !state.isProcessing;

  if (!activeBrush || e.pointerType === 'touch') {
    els.brushCursor.hidden = true;
    return;
  }

  const rect = els.canvas.getBoundingClientRect();
  const displayDiameter = state.brushSize * (rect.width / Math.max(1, els.canvas.width));
  els.brushCursor.style.width = `${displayDiameter}px`;
  els.brushCursor.style.height = `${displayDiameter}px`;
  els.brushCursor.style.left = `${e.clientX - rect.left}px`;
  els.brushCursor.style.top = `${e.clientY - rect.top}px`;
  els.brushCursor.classList.toggle('is-erase', state.brushMode === 'erase');
  els.brushCursor.classList.toggle('is-restore', state.brushMode === 'restore');
  els.brushCursor.hidden = false;
}

function syncBrushUI() {
  els.brushModeGroup.querySelectorAll('.brush-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mode === state.brushMode);
  });
  els.brushHint.textContent = BRUSH_HINTS[state.brushMode] || BRUSH_HINTS.view;
  els.brushSizeWrap.hidden = state.brushMode === 'view';
  els.brushSizeRange.value = state.brushSize;
  els.brushSizeVal.textContent = `${state.brushSize} px`;
  els.btnUndo.disabled = !hasResult() || state.undoStack.length === 0 || state.isProcessing;
  els.btnClearEdits.disabled = !hasResult() || !state.hasEdits || state.isProcessing;

  const isBrushing = hasResult() && state.viewMode === 'result' && state.brushMode !== 'view';
  els.canvas.classList.toggle('is-brushing', isBrushing);
  if (!isBrushing) {
    els.brushCursor.hidden = true;
  }
}

function syncFormControls() {
  els.passportSize.value = state.sizeKey;
  els.zoomRange.value = state.zoom;
  els.zoomVal.textContent = `${state.zoom.toFixed(1)}x`;
  els.edgeRange.value = state.edge;
  els.edgeVal.textContent = `${state.edge}%`;
  els.brightnessRange.value = state.brightness;
  els.brightnessVal.textContent = `${state.brightness}%`;
  els.exportFormat.value = `${state.format}-${state.bgMode}`;
  els.kbLimitWrap.hidden = state.format !== 'jpg';
  els.maxKb.value = state.maxKb;
  syncBrushUI();
}

function updateUploadUI() {
  const ready = hasPhoto();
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

  els.btnRotate.disabled = !ready || state.isProcessing;
  els.btnClear.disabled = !ready || state.isProcessing;
  els.btnCenter.disabled = !ready || state.isProcessing;
  els.zoomRange.disabled = !ready || state.isProcessing;
  els.btnRemoveBg.disabled = !ready || state.isProcessing;
}

function updatePreview() {
  const ready = hasPhoto();
  const resultReady = hasResult();

  els.resultControls.hidden = !resultReady;
  els.btnDownload.disabled = !resultReady || state.isProcessing;
  els.btnModeToggle.hidden = !resultReady;

  if (!ready) {
    els.stageEmpty.hidden = false;
    els.previewFrame.hidden = true;
    els.brushCursor.hidden = true;
    els.canvasStage.classList.add('is-checkerboard');
    els.canvas.classList.remove('is-draggable', 'is-dragging', 'is-brushing');
    els.previewMeta.textContent = 'Waiting for photo...';
    els.aiStatus.textContent = 'Frame your face first, then click Remove Background.';
    els.exportStatus.textContent = 'Remove the background first to enable download.';
    syncBrushUI();
    return;
  }

  els.stageEmpty.hidden = true;
  els.previewFrame.hidden = false;

  const sizeInfo = getTargetSize();
  els.guideOverlay.setAttribute('viewBox', `0 0 ${sizeInfo.width} ${sizeInfo.height}`);

  // Scale oval guide neatly for both square and portrait frames
  const cx = sizeInfo.width / 2;
  const cy = sizeInfo.height * 0.43;
  const rx = sizeInfo.width * 0.27;
  const ry = sizeInfo.height * 0.30;
  const eyeY = sizeInfo.height * 0.40;
  els.guideOverlay.innerHTML = `
    <line x1="${sizeInfo.width * 0.08}" y1="${eyeY}" x2="${sizeInfo.width * 0.92}" y2="${eyeY}" stroke="rgba(255,255,255,0.65)" stroke-width="${sizeInfo.width * 0.006}" stroke-dasharray="${sizeInfo.width * 0.025} ${sizeInfo.width * 0.025}" />
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="${sizeInfo.width * 0.009}" stroke-dasharray="${sizeInfo.width * 0.035} ${sizeInfo.width * 0.025}" />
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="rgba(37,99,235,0.7)" stroke-width="${sizeInfo.width * 0.005}" stroke-dasharray="${sizeInfo.width * 0.035} ${sizeInfo.width * 0.025}" />
  `;

  if (state.viewMode === 'result' && resultReady) {
    const { outW, outH } = renderComposite(els.canvas);
    els.guideOverlay.style.display = 'none';
    els.canvas.classList.remove('is-draggable', 'is-dragging');
    els.canvasStage.classList.toggle('is-checkerboard', state.bgMode === 'transparent');
    els.btnModeToggle.textContent = 'Adjust Crop';

    const bgLabel =
      state.bgMode === 'white'
        ? 'White BG'
        : state.bgMode === 'blue'
          ? 'Light Blue BG'
          : 'Transparent';
    els.previewMeta.textContent = `Cleaned · ${outW} × ${outH} px · ${bgLabel}`;
    els.exportStatus.textContent = 'Ready to download. Processed strictly inside your browser.';
  } else {
    const { outW, outH, isLowRes } = drawCropToCanvas(els.canvas);
    els.guideOverlay.style.display = '';
    els.canvas.classList.add('is-draggable');
    els.canvasStage.classList.remove('is-checkerboard');
    els.btnModeToggle.textContent = 'Show Cutout';

    els.previewMeta.textContent = isLowRes
      ? `Crop ${outW} × ${outH} px · Zoomed far in (may look soft)`
      : `Crop frame · ${outW} × ${outH} px (${sizeInfo.label})`;
    els.exportStatus.textContent = resultReady
      ? 'Ready to download your cutout.'
      : 'Remove the background first to enable download.';
  }

  syncBrushUI();
}

function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    els.aiStatus.textContent = 'Please select a valid image file (JPG, PNG, or WebP).';
    return;
  }

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    clearPhoto();
    state.img = img;
    state.url = url;
    state.rotation = 0;
    state.sourceCanvas = buildSourceCanvas(img, 0);
    syncFormControls();
    updateUploadUI();
    updatePreview();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    els.aiStatus.textContent = 'Could not read that image. Try another JPG or PNG photo.';
  };
  img.src = url;
}

// Invalidate existing cutout whenever crop geometry changes
function onCropChanged() {
  if (hasResult()) {
    clearResult();
    els.aiStatus.textContent = 'Crop changed — click Remove Background again.';
  }
  state.viewMode = 'crop';
  updatePreview();
}

// Upload handlers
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

// Rotate, Clear & Center
els.btnRotate.addEventListener('click', () => {
  if (!hasPhoto()) return;
  state.rotation = (state.rotation + 90) % 360;
  state.sourceCanvas = buildSourceCanvas(state.img, state.rotation);
  state.panX = 0;
  state.panY = 0;
  updateUploadUI();
  onCropChanged();
});

els.btnClear.addEventListener('click', () => {
  clearPhoto();
  updateUploadUI();
  updatePreview();
});

els.btnCenter.addEventListener('click', () => {
  if (!hasPhoto()) return;
  state.panX = 0;
  state.panY = 0;
  onCropChanged();
});

// Size & Zoom
els.passportSize.addEventListener('change', () => {
  state.sizeKey = els.passportSize.value;
  if (!hasPhoto()) return;
  onCropChanged();
});

els.zoomRange.addEventListener('input', () => {
  state.zoom = Number(els.zoomRange.value);
  els.zoomVal.textContent = `${state.zoom.toFixed(1)}x`;
  if (!hasPhoto()) return;
  onCropChanged();
});

// Pointer interactions: pan in crop mode, paint in Erase/Restore mode
els.canvas.addEventListener('pointerdown', (e) => {
  if (!hasPhoto() || state.isProcessing) return;

  // Crop panning
  if (state.viewMode === 'crop') {
    const rect = els.canvas.getBoundingClientRect();
    cropDrag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: state.panX,
      startPanY: state.panY,
      scaleToCanvas: els.canvas.width / Math.max(1, rect.width),
    };
    els.canvas.setPointerCapture(e.pointerId);
    els.canvas.classList.add('is-dragging');
    return;
  }

  // Touch-up brushing
  if (state.viewMode === 'result' && hasResult() && state.brushMode !== 'view') {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const { x, y } = getCanvasPoint(e);
    pushUndoSnapshot();
    paintSegment(x, y, x, y);
    state.hasEdits = true;
    brushDrag = { pointerId: e.pointerId, lastX: x, lastY: y };
    els.canvas.setPointerCapture(e.pointerId);
    renderComposite(els.canvas);
    syncBrushUI();
    updateBrushCursor(e);
  }
});

els.canvas.addEventListener('pointermove', (e) => {
  updateBrushCursor(e);

  if (cropDrag && e.pointerId === cropDrag.pointerId) {
    state.panX = cropDrag.startPanX + (e.clientX - cropDrag.startX) * cropDrag.scaleToCanvas;
    state.panY = cropDrag.startPanY + (e.clientY - cropDrag.startY) * cropDrag.scaleToCanvas;
    if (hasResult()) {
      clearResult();
      els.aiStatus.textContent = 'Crop changed — click Remove Background again.';
    }
    updatePreview();
    return;
  }

  if (brushDrag && e.pointerId === brushDrag.pointerId) {
    const { x, y } = getCanvasPoint(e);
    paintSegment(brushDrag.lastX, brushDrag.lastY, x, y);
    brushDrag.lastX = x;
    brushDrag.lastY = y;
    scheduleCompositeRender();
  }
});

function endPointer(e) {
  if (cropDrag && (!e || e.pointerId === cropDrag.pointerId)) {
    cropDrag = null;
    els.canvas.classList.remove('is-dragging');
  }
  if (brushDrag && (!e || e.pointerId === brushDrag.pointerId)) {
    brushDrag = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (hasResult() && state.viewMode === 'result') {
      renderComposite(els.canvas);
    }
  }
}

els.canvas.addEventListener('pointerup', endPointer);
els.canvas.addEventListener('pointercancel', (e) => {
  endPointer(e);
  els.brushCursor.hidden = true;
});
els.canvas.addEventListener('pointerleave', () => {
  els.brushCursor.hidden = true;
});

// Background Removal (runs locally on cropped passport frame only)
els.btnRemoveBg.addEventListener('click', async () => {
  if (!hasPhoto() || state.isProcessing) return;

  state.isProcessing = true;
  updateUploadUI();
  els.btnDownload.disabled = true;

  try {
    const cropCanvas = document.createElement('canvas');
    drawCropToCanvas(cropCanvas);

    const fgMask = await extractForegroundMask(cropCanvas, (msg) => {
      els.aiStatus.textContent = msg;
    });

    state.croppedCanvas = cropCanvas;
    state.fgMask = fgMask;
    state.eraseCanvas = createTouchupCanvas(cropCanvas.width, cropCanvas.height);
    state.restoreCanvas = createTouchupCanvas(cropCanvas.width, cropCanvas.height);
    state.undoStack = [];
    state.hasEdits = false;
    state.brushMode = 'view';
    state.viewMode = 'result';
    els.aiStatus.textContent = 'Background removed! Fine-tune edges, brightness, or use the brush below.';
  } catch (err) {
    els.aiStatus.textContent =
      err?.message || 'Could not remove background. Check your internet connection for first-time model load.';
  } finally {
    state.isProcessing = false;
    updateUploadUI();
    updatePreview();
  }
});

// Edge cleanup & brightness (instant re-composite, brush edits stay intact)
els.edgeRange.addEventListener('input', () => {
  state.edge = Number(els.edgeRange.value);
  els.edgeVal.textContent = `${state.edge}%`;
  if (hasResult()) {
    state.viewMode = 'result';
    updatePreview();
  }
});

els.brightnessRange.addEventListener('input', () => {
  state.brightness = Number(els.brightnessRange.value);
  els.brightnessVal.textContent = `${state.brightness}%`;
  if (hasResult()) {
    state.viewMode = 'result';
    updatePreview();
  }
});

// Touch-up brush mode, size, undo & clear edits
els.brushModeGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.brush-btn');
  if (!btn || !hasResult()) return;
  state.brushMode = btn.dataset.mode;
  state.viewMode = 'result';
  updatePreview();
});

els.brushSizeRange.addEventListener('input', () => {
  state.brushSize = Number(els.brushSizeRange.value);
  els.brushSizeVal.textContent = `${state.brushSize} px`;
});

els.btnUndo.addEventListener('click', () => {
  if (!hasResult() || state.undoStack.length === 0) return;
  const snapshot = state.undoStack.pop();
  state.eraseCanvas.getContext('2d', { willReadFrequently: true }).putImageData(snapshot.eraseData, 0, 0);
  state.restoreCanvas.getContext('2d', { willReadFrequently: true }).putImageData(snapshot.restoreData, 0, 0);
  state.hasEdits = snapshot.hasEdits;
  state.viewMode = 'result';
  updatePreview();
});

els.btnClearEdits.addEventListener('click', () => {
  if (!hasResult() || !state.hasEdits) return;
  pushUndoSnapshot();
  state.eraseCanvas.getContext('2d', { willReadFrequently: true }).clearRect(
    0,
    0,
    state.eraseCanvas.width,
    state.eraseCanvas.height
  );
  state.restoreCanvas.getContext('2d', { willReadFrequently: true }).clearRect(
    0,
    0,
    state.restoreCanvas.width,
    state.restoreCanvas.height
  );
  state.hasEdits = false;
  state.viewMode = 'result';
  updatePreview();
});

// Output format & Max KB
els.exportFormat.addEventListener('change', () => {
  const [format, bgMode] = els.exportFormat.value.split('-');
  state.format = format;
  state.bgMode = bgMode;
  els.kbLimitWrap.hidden = format !== 'jpg';
  if (hasResult()) {
    state.viewMode = 'result';
    updatePreview();
  }
});

els.maxKb.addEventListener('input', () => {
  state.maxKb = els.maxKb.value;
});

// Toggle between Cutout & Crop
els.btnModeToggle.addEventListener('click', () => {
  if (!hasResult()) return;
  state.viewMode = state.viewMode === 'result' ? 'crop' : 'result';
  updatePreview();
});

// Photo-preserving Reset
els.btnReset.addEventListener('click', () => {
  resetSettingsKeepPhoto();
  if (state.img) {
    state.sourceCanvas = buildSourceCanvas(state.img, 0);
  }
  syncFormControls();
  els.aiStatus.textContent = hasPhoto()
    ? 'Settings reset. Frame your face, then click Remove Background.'
    : 'Frame your face first, then click Remove Background.';
  updateUploadUI();
  updatePreview();
});

// Download
els.btnDownload.addEventListener('click', async () => {
  if (!hasResult() || state.isProcessing) return;
  els.btnDownload.disabled = true;
  els.exportStatus.textContent = 'Generating file locally...';

  try {
    const outCanvas = document.createElement('canvas');
    renderComposite(outCanvas);
    const { filename, sizeKb } = await exportPassportPhoto(outCanvas, state);
    els.exportStatus.textContent = `Downloaded ${filename} (${sizeKb} KB).`;
  } catch (err) {
    els.exportStatus.textContent = err?.message || 'Export failed. Please try again.';
  } finally {
    els.btnDownload.disabled = !hasResult();
  }
});

// Initial render
syncFormControls();
updateUploadUI();
updatePreview();
