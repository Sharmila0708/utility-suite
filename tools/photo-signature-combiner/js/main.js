import { initLayout } from '../../../shared/js/layout.js';
import {
  LAYOUT_PRESETS,
  state,
  hasPhoto,
  hasSig,
  hasBoth,
  clearPhoto,
  clearSig,
  resetSettingsKeepImages,
} from './state.js';
import { exportCombinedImage } from './exporter.js';

initLayout({ activeTool: 'photo-signature-combiner', basePath: '../../' });

const MAX_SOURCE_DIM = 1600;

const SIG_FIT_HINTS = {
  contain: 'Keeps the full signature visible without cutting off letters.',
  cover: 'Zooms in to fill the box — edges may crop if the signature is very wide or tall.',
  stretch: 'Stretches width and height to fill the box (may slightly change letter proportions).',
};

const els = {
  photoDropZone: document.getElementById('photo-drop-zone'),
  photoInput: document.getElementById('photo-input'),
  photoDropEmpty: document.getElementById('photo-drop-empty'),
  photoThumb: document.getElementById('photo-thumb'),
  btnPhotoRotate: document.getElementById('btn-photo-rotate'),
  btnPhotoClear: document.getElementById('btn-photo-clear'),

  sigDropZone: document.getElementById('sig-drop-zone'),
  sigInput: document.getElementById('sig-input'),
  sigDropEmpty: document.getElementById('sig-drop-empty'),
  sigThumb: document.getElementById('sig-thumb'),
  btnSigRotate: document.getElementById('btn-sig-rotate'),
  btnSigClear: document.getElementById('btn-sig-clear'),
  chkCleanSig: document.getElementById('chk-clean-sig'),
  chkTrimSig: document.getElementById('chk-trim-sig'),

  layoutPreset: document.getElementById('layout-preset'),
  customSizeWrap: document.getElementById('custom-size-wrap'),
  customWidth: document.getElementById('custom-width'),
  customHeight: document.getElementById('custom-height'),
  customLayout: document.getElementById('custom-layout'),
  sigShareRange: document.getElementById('sig-share-range'),
  sigShareVal: document.getElementById('sig-share-val'),
  photoFitGroup: document.getElementById('photo-fit-group'),
  sigFitGroup: document.getElementById('sig-fit-group'),
  sigFitHint: document.getElementById('sig-fit-hint'),
  sigZoomRange: document.getElementById('sig-zoom-range'),
  sigZoomVal: document.getElementById('sig-zoom-val'),
  chkBorder: document.getElementById('chk-border'),
  chkDivider: document.getElementById('chk-divider'),
  chkStamp: document.getElementById('chk-stamp'),
  stampFields: document.getElementById('stamp-fields'),
  stampName: document.getElementById('stamp-name'),
  stampDate: document.getElementById('stamp-date'),

  exportFormat: document.getElementById('export-format'),
  kbLimitWrap: document.getElementById('kb-limit-wrap'),
  maxKb: document.getElementById('max-kb'),
  btnDownload: document.getElementById('btn-download'),
  exportStatus: document.getElementById('export-status'),

  previewMeta: document.getElementById('preview-meta'),
  btnReset: document.getElementById('btn-reset'),
  canvas: document.getElementById('preview-canvas'),
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getSheetConfig() {
  const preset = LAYOUT_PRESETS[state.presetKey];
  if (preset) {
    return {
      width: preset.width,
      height: preset.height,
      layout: preset.layout,
      label: preset.label,
    };
  }

  const w = clamp(Math.round(Number(state.customWidth) || 400), 100, 2000);
  const h = clamp(Math.round(Number(state.customHeight) || 600), 100, 2000);
  return {
    width: w,
    height: h,
    layout: state.customLayout,
    label: state.customLayout === 'horizontal' ? 'Side-by-Side' : 'Photo on Top',
  };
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

  // Pure white backing ensures transparent PNGs stay clean in JPG exports
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return canvas;
}

// Adaptive paper-whitening: estimates paper brightness from the image histogram
// so dim or uneven gray backgrounds snap cleanly to white without washing out ink.
function buildCleanSigCanvas(srcCanvas) {
  const canvas = document.createElement('canvas');
  canvas.width = srcCanvas.width;
  canvas.height = srcCanvas.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  const pixelCount = canvas.width * canvas.height;
  const hist = new Uint32Array(256);

  for (let i = 0; i < d.length; i += 4) {
    const lum = clamp(Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]), 0, 255);
    hist[lum]++;
  }

  let cumulative = 0;
  let paperLum = 255;
  const target = pixelCount * 0.65;
  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= target) {
      paperLum = v;
      break;
    }
  }

  const whitePoint = paperLum >= 245 ? 220 : clamp(Math.round(paperLum * 0.78), 80, 220);
  const blackPoint = paperLum >= 245 ? 95 : clamp(Math.round(whitePoint * 0.5), 35, 95);
  const span = Math.max(1, whitePoint - blackPoint);

  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum >= whitePoint) {
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = 255;
    } else if (lum > blackPoint) {
      const t = (lum - blackPoint) / span;
      const curve = t * t * t;
      d[i] = Math.round(d[i] + (255 - d[i]) * curve);
      d[i + 1] = Math.round(d[i + 1] + (255 - d[i + 1]) * curve);
      d[i + 2] = Math.round(d[i + 2] + (255 - d[i + 2]) * curve);
      d[i + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function trimWhitespace(srcCanvas, threshold) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d');
  const d = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x++) {
      const o = rowOffset + x * 4;
      if (d[o] < threshold || d[o + 1] < threshold || d[o + 2] < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return srcCanvas;

  const rawW = maxX - minX + 1;
  const rawH = maxY - minY + 1;
  if (rawW < 4 || rawH < 4) return srcCanvas;

  const pad = clamp(Math.round(Math.max(rawW, rawH) * 0.04), 4, 16);
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const ex = Math.min(w, maxX + 1 + pad);
  const ey = Math.min(h, maxY + 1 + pad);

  const out = document.createElement('canvas');
  out.width = Math.max(1, ex - sx);
  out.height = Math.max(1, ey - sy);
  out.getContext('2d').drawImage(srcCanvas, sx, sy, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function getActiveSigCanvas() {
  if (!state.sigSource) return null;
  if (!state.sigProcessedCanvas) {
    let working = state.cleanSig ? buildCleanSigCanvas(state.sigSource) : state.sigSource;
    if (state.trimSig) {
      working = trimWhitespace(working, state.cleanSig ? 248 : 238);
    }
    state.sigProcessedCanvas = working;
  }
  return state.sigProcessedCanvas;
}

function drawCover(ctx, src, x, y, w, h, alignY) {
  const srcRatio = src.width / src.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = src.width;
  let sh = src.height;

  if (srcRatio > boxRatio) {
    sw = src.height * boxRatio;
    sx = (src.width - sw) / 2;
  } else {
    sh = src.width / boxRatio;
    sy = (src.height - sh) * alignY;
  }

  ctx.drawImage(src, sx, sy, sw, sh, x, y, w, h);
}

function drawContain(ctx, src, x, y, w, h, padPx) {
  const innerW = Math.max(1, w - padPx * 2);
  const innerH = Math.max(1, h - padPx * 2);
  const scale = Math.min(innerW / src.width, innerH / src.height);
  const dw = src.width * scale;
  const dh = src.height * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(src, dx, dy, dw, dh);
}

function drawSignature(ctx, sigCanvas, sigZone) {
  const zoom = clamp(Number(state.sigZoom) || 100, 60, 200) / 100;

  ctx.save();
  ctx.beginPath();
  ctx.rect(sigZone.x, sigZone.y, sigZone.w, sigZone.h);
  ctx.clip();

  let dw;
  let dh;

  if (state.sigFit === 'stretch') {
    dw = sigZone.w * zoom;
    dh = sigZone.h * zoom;
  } else if (state.sigFit === 'cover') {
    const scale = Math.max(sigZone.w / sigCanvas.width, sigZone.h / sigCanvas.height) * zoom;
    dw = sigCanvas.width * scale;
    dh = sigCanvas.height * scale;
  } else {
    const pad = Math.max(4, Math.round(Math.min(sigZone.w, sigZone.h) * 0.05));
    const innerW = Math.max(1, sigZone.w - pad * 2);
    const innerH = Math.max(1, sigZone.h - pad * 2);
    const scale = Math.min(innerW / sigCanvas.width, innerH / sigCanvas.height) * zoom;
    dw = sigCanvas.width * scale;
    dh = sigCanvas.height * scale;
  }

  const dx = sigZone.x + (sigZone.w - dw) / 2;
  const dy = sigZone.y + (sigZone.h - dh) / 2;
  ctx.drawImage(sigCanvas, dx, dy, dw, dh);
  ctx.restore();
}

function drawPlaceholder(ctx, x, y, w, h, label) {
  const pad = Math.max(8, Math.round(Math.min(w, h) * 0.08));
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = Math.max(1, Math.round(Math.min(w, h) * 0.008));
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(x + pad, y + pad, Math.max(1, w - pad * 2), Math.max(1, h - pad * 2));
  ctx.setLineDash([]);

  const fontSize = clamp(Math.round(Math.min(w, h) * 0.09), 11, 20);
  ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2);
  ctx.restore();
}

function getStampLines() {
  if (!state.showStamp) return [];
  const lines = [];
  const name = state.stampName.trim();
  const date = state.stampDate.trim();
  if (name) lines.push(name);
  if (date) lines.push(date);
  return lines;
}

function drawStampStrip(ctx, lines, x, y, w, h) {
  if (!lines.length || h <= 0) return;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);

  const maxTextW = Math.max(20, w - 16);
  let fontSize = clamp(Math.round(h / (lines.length + 0.65)), 9, 26);

  while (fontSize > 9) {
    ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
    const fits = lines.every((line) => ctx.measureText(line).width <= maxTextW);
    if (fits) break;
    fontSize -= 1;
  }

  ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lineStep = h / (lines.length + 0.35);
  const startY = y + h / 2 - ((lines.length - 1) * lineStep) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, x + w / 2, startY + idx * lineStep);
  });
  ctx.restore();
}

function renderSheet(targetCanvas, { showPlaceholders = false } = {}) {
  const { width, height, layout, label } = getSheetConfig();
  targetCanvas.width = width;
  targetCanvas.height = height;

  const ctx = targetCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const share = clamp(Number(state.sigShare) || 26, 18, 55) / 100;
  const stampLines = getStampLines();

  let photoZone;
  let sigZone;
  let dividerLine;

  if (layout === 'horizontal') {
    const splitX = Math.round(width * (1 - share));
    photoZone = { x: 0, y: 0, w: splitX, h: height };
    sigZone = { x: splitX, y: 0, w: width - splitX, h: height };
    dividerLine = [splitX, 0, splitX, height];
  } else {
    const splitY = Math.round(height * (1 - share));
    photoZone = { x: 0, y: 0, w: width, h: splitY };
    sigZone = { x: 0, y: splitY, w: width, h: height - splitY };
    dividerLine = [0, splitY, width, splitY];
  }

  // Reserve space for optional Name & Date stamp below the photo
  const stampLineH = clamp(Math.round(photoZone.w * 0.068), 15, 32);
  const rawStampH = stampLines.length
    ? stampLines.length * stampLineH + Math.round(stampLineH * 0.45)
    : 0;
  const stampH = Math.min(rawStampH, Math.round(photoZone.h * 0.34));
  const photoAreaH = Math.max(20, photoZone.h - stampH);

  // Draw Photo
  if (state.photoSource) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(photoZone.x, photoZone.y, photoZone.w, photoAreaH);
    ctx.clip();

    if (state.photoFit === 'contain') {
      const pad = Math.round(Math.min(photoZone.w, photoAreaH) * 0.025);
      drawContain(ctx, state.photoSource, photoZone.x, photoZone.y, photoZone.w, photoAreaH, pad);
    } else {
      const alignY = state.photoFit === 'top' ? 0.14 : 0.5;
      drawCover(ctx, state.photoSource, photoZone.x, photoZone.y, photoZone.w, photoAreaH, alignY);
    }
    ctx.restore();
  } else if (showPlaceholders) {
    drawPlaceholder(ctx, photoZone.x, photoZone.y, photoZone.w, photoAreaH, 'Photo Area');
  }

  // Draw optional Name & Date strip
  if (stampLines.length) {
    drawStampStrip(
      ctx,
      stampLines,
      photoZone.x,
      photoZone.y + photoAreaH,
      photoZone.w,
      stampH
    );
  }

  // Draw Signature (clipped to signature box; obeys Fit / Fill / Stretch & Size)
  const sigCanvas = getActiveSigCanvas();
  if (sigCanvas) {
    drawSignature(ctx, sigCanvas, sigZone);
  } else if (showPlaceholders) {
    drawPlaceholder(ctx, sigZone.x, sigZone.y, sigZone.w, sigZone.h, 'Signature Area');
  }

  // Divider line
  if (state.showDivider) {
    const lineW = clamp(Math.round(Math.min(width, height) * 0.004), 1, 3);
    ctx.strokeStyle = state.showBorder ? '#334155' : '#cbd5e1';
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(dividerLine[0], dividerLine[1]);
    ctx.lineTo(dividerLine[2], dividerLine[3]);
    ctx.stroke();
  }

  // Outer border
  if (state.showBorder) {
    const lineW = clamp(Math.round(Math.min(width, height) * 0.005), 1, 4);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = lineW;
    ctx.strokeRect(lineW / 2, lineW / 2, width - lineW, height - lineW);
  }

  return { width, height, label };
}

function syncFormControls() {
  els.layoutPreset.value = state.presetKey;
  els.customSizeWrap.hidden = state.presetKey !== 'custom';
  els.customWidth.value = state.customWidth;
  els.customHeight.value = state.customHeight;
  els.customLayout.value = state.customLayout;
  els.sigShareRange.value = state.sigShare;
  els.sigShareVal.textContent = `${state.sigShare}%`;

  els.photoFitGroup.querySelectorAll('.fit-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.fit === state.photoFit);
  });

  els.sigFitGroup.querySelectorAll('.fit-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.sigFit === state.sigFit);
  });
  els.sigFitHint.textContent = SIG_FIT_HINTS[state.sigFit] || SIG_FIT_HINTS.contain;
  els.sigZoomRange.value = state.sigZoom;
  els.sigZoomVal.textContent = `${state.sigZoom}%`;

  els.chkCleanSig.checked = state.cleanSig;
  els.chkTrimSig.checked = state.trimSig;
  els.chkBorder.checked = state.showBorder;
  els.chkDivider.checked = state.showDivider;
  els.chkStamp.checked = state.showStamp;
  els.stampFields.hidden = !state.showStamp;
  els.stampName.value = state.stampName;
  els.stampDate.value = state.stampDate;

  els.exportFormat.value = state.format;
  els.kbLimitWrap.hidden = state.format !== 'jpg';
  els.maxKb.value = state.maxKb;
}

function updateUploadUI() {
  const pReady = hasPhoto();
  if (pReady) {
    els.photoThumb.src = state.photoUrl;
    els.photoThumb.style.transform = `rotate(${state.photoRotation}deg)`;
    els.photoThumb.hidden = false;
    els.photoDropEmpty.hidden = true;
  } else {
    els.photoThumb.removeAttribute('src');
    els.photoThumb.style.transform = '';
    els.photoThumb.hidden = true;
    els.photoDropEmpty.hidden = false;
  }
  els.btnPhotoRotate.disabled = !pReady;
  els.btnPhotoClear.disabled = !pReady;

  const sReady = hasSig();
  if (sReady) {
    els.sigThumb.src = state.sigUrl;
    els.sigThumb.style.transform = `rotate(${state.sigRotation}deg)`;
    els.sigThumb.hidden = false;
    els.sigDropEmpty.hidden = true;
  } else {
    els.sigThumb.removeAttribute('src');
    els.sigThumb.style.transform = '';
    els.sigThumb.hidden = true;
    els.sigDropEmpty.hidden = false;
  }
  els.btnSigRotate.disabled = !sReady;
  els.btnSigClear.disabled = !sReady;

  const ready = hasBoth();
  els.btnDownload.disabled = !ready;
  if (ready) {
    els.exportStatus.textContent = 'Ready to download. Processed locally inside your browser.';
  } else if (pReady && !sReady) {
    els.exportStatus.textContent = 'Upload your signature in Step 2 to enable download.';
  } else if (!pReady && sReady) {
    els.exportStatus.textContent = 'Upload your passport photo in Step 1 to enable download.';
  } else {
    els.exportStatus.textContent = 'Upload both your photo and signature to enable download.';
  }
}

function updatePreview() {
  const { width, height, label } = renderSheet(els.canvas, { showPlaceholders: true });
  els.previewMeta.textContent = `${width} × ${height} px · ${label}`;
}

function loadImage(file, kind) {
  if (!file || !file.type.startsWith('image/')) {
    els.exportStatus.textContent = 'Please select a valid image file (JPG, PNG, or WebP).';
    return;
  }

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    if (kind === 'photo') {
      clearPhoto();
      state.photoImg = img;
      state.photoUrl = url;
      state.photoSource = buildSourceCanvas(img, 0);
    } else {
      clearSig();
      state.sigImg = img;
      state.sigUrl = url;
      state.sigSource = buildSourceCanvas(img, 0);
      state.sigProcessedCanvas = null;
    }
    updateUploadUI();
    updatePreview();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    els.exportStatus.textContent = 'Could not read that image. Try another JPG or PNG file.';
  };
  img.src = url;
}

function bindDropzone(zone, input, kind) {
  input.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadImage(file, kind);
    input.value = '';
  });

  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });

  zone.addEventListener('dragleave', () => {
    zone.classList.remove('drag-over');
  });

  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImage(file, kind);
  });
}

bindDropzone(els.photoDropZone, els.photoInput, 'photo');
bindDropzone(els.sigDropZone, els.sigInput, 'sig');

// Rotate & Clear
els.btnPhotoRotate.addEventListener('click', () => {
  if (!hasPhoto()) return;
  state.photoRotation = (state.photoRotation + 90) % 360;
  state.photoSource = buildSourceCanvas(state.photoImg, state.photoRotation);
  updateUploadUI();
  updatePreview();
});

els.btnPhotoClear.addEventListener('click', () => {
  clearPhoto();
  updateUploadUI();
  updatePreview();
});

els.btnSigRotate.addEventListener('click', () => {
  if (!hasSig()) return;
  state.sigRotation = (state.sigRotation + 90) % 360;
  state.sigSource = buildSourceCanvas(state.sigImg, state.sigRotation);
  state.sigProcessedCanvas = null;
  updateUploadUI();
  updatePreview();
});

els.btnSigClear.addEventListener('click', () => {
  clearSig();
  updateUploadUI();
  updatePreview();
});

els.chkCleanSig.addEventListener('change', () => {
  state.cleanSig = els.chkCleanSig.checked;
  state.sigProcessedCanvas = null;
  updatePreview();
});

els.chkTrimSig.addEventListener('change', () => {
  state.trimSig = els.chkTrimSig.checked;
  state.sigProcessedCanvas = null;
  updatePreview();
});

// Layout presets & custom size
els.layoutPreset.addEventListener('change', () => {
  state.presetKey = els.layoutPreset.value;
  const preset = LAYOUT_PRESETS[state.presetKey];
  if (preset) {
    state.sigShare = preset.sigShare;
    els.sigShareRange.value = state.sigShare;
    els.sigShareVal.textContent = `${state.sigShare}%`;
  }
  els.customSizeWrap.hidden = state.presetKey !== 'custom';
  updatePreview();
});

els.customWidth.addEventListener('input', () => {
  state.customWidth = els.customWidth.value;
  updatePreview();
});

els.customHeight.addEventListener('input', () => {
  state.customHeight = els.customHeight.value;
  updatePreview();
});

els.customLayout.addEventListener('change', () => {
  state.customLayout = els.customLayout.value;
  state.sigShare = state.customLayout === 'horizontal' ? 45 : 26;
  els.sigShareRange.value = state.sigShare;
  els.sigShareVal.textContent = `${state.sigShare}%`;
  updatePreview();
});

els.sigShareRange.addEventListener('input', () => {
  state.sigShare = Number(els.sigShareRange.value);
  els.sigShareVal.textContent = `${state.sigShare}%`;
  updatePreview();
});

els.photoFitGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.fit-btn');
  if (!btn) return;
  state.photoFit = btn.dataset.fit;
  els.photoFitGroup.querySelectorAll('.fit-btn').forEach((b) => {
    b.classList.toggle('is-active', b === btn);
  });
  updatePreview();
});

// Signature Framing & Size
els.sigFitGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.fit-btn');
  if (!btn) return;
  state.sigFit = btn.dataset.sigFit;
  els.sigFitGroup.querySelectorAll('.fit-btn').forEach((b) => {
    b.classList.toggle('is-active', b === btn);
  });
  els.sigFitHint.textContent = SIG_FIT_HINTS[state.sigFit] || SIG_FIT_HINTS.contain;
  updatePreview();
});

els.sigZoomRange.addEventListener('input', () => {
  state.sigZoom = Number(els.sigZoomRange.value);
  els.sigZoomVal.textContent = `${state.sigZoom}%`;
  updatePreview();
});

// Borders & optional Name/Date stamp
els.chkBorder.addEventListener('change', () => {
  state.showBorder = els.chkBorder.checked;
  updatePreview();
});

els.chkDivider.addEventListener('change', () => {
  state.showDivider = els.chkDivider.checked;
  updatePreview();
});

els.chkStamp.addEventListener('change', () => {
  state.showStamp = els.chkStamp.checked;
  els.stampFields.hidden = !state.showStamp;
  updatePreview();
});

els.stampName.addEventListener('input', () => {
  state.stampName = els.stampName.value;
  updatePreview();
});

els.stampDate.addEventListener('input', () => {
  state.stampDate = els.stampDate.value;
  updatePreview();
});

// Output format & Max KB
els.exportFormat.addEventListener('change', () => {
  state.format = els.exportFormat.value;
  els.kbLimitWrap.hidden = state.format !== 'jpg';
});

els.maxKb.addEventListener('input', () => {
  state.maxKb = els.maxKb.value;
});

// Photo-preserving Reset
els.btnReset.addEventListener('click', () => {
  resetSettingsKeepImages();
  if (state.photoImg) state.photoSource = buildSourceCanvas(state.photoImg, 0);
  if (state.sigImg) state.sigSource = buildSourceCanvas(state.sigImg, 0);
  syncFormControls();
  updateUploadUI();
  updatePreview();
});

// Download
els.btnDownload.addEventListener('click', async () => {
  if (!hasBoth()) return;
  els.btnDownload.disabled = true;
  els.exportStatus.textContent = 'Generating combined image locally...';

  try {
    const outCanvas = document.createElement('canvas');
    renderSheet(outCanvas, { showPlaceholders: false });
    const { filename, sizeKb, hitTarget } = await exportCombinedImage(outCanvas, state);
    els.exportStatus.textContent = hitTarget
      ? `Downloaded ${filename} (${sizeKb} KB).`
      : `Downloaded ${filename} (${sizeKb} KB) — use smaller dimensions to go lower.`;
  } catch (err) {
    els.exportStatus.textContent = err?.message || 'Export failed. Please try again.';
  } finally {
    els.btnDownload.disabled = !hasBoth();
  }
});

// Initial render
syncFormControls();
updateUploadUI();
updatePreview();
