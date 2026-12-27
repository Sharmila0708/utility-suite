/**
 * Interactive HTML5 Canvas Cropper
 */

import { state } from './state.js';

let canvas = null;
let ctx = null;
let stageEl = null;

// Cached geometry for WYSIWYG export
let stageW = 0;
let stageH = 0;
let cropRect = { x: 0, y: 0, w: 200, h: 250 };
let baseScale = 1;

// Pointer drag / pinch state
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let startPanX = 0;
let startPanY = 0;
let pinchStartDist = 0;
let pinchStartZoom = 1;
let onZoomChangedCb = null;

export function initCropper({ onZoomChanged } = {}) {
  canvas = document.getElementById('crop-canvas');
  stageEl = document.getElementById('crop-stage');
  ctx = canvas.getContext('2d');
  onZoomChangedCb = onZoomChanged;

  // Mouse drag
  canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    startPanX = state.panX;
    startPanY = state.panY;
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    state.panX = startPanX + (e.clientX - dragStartX);
    state.panY = startPanY + (e.clientY - dragStartY);
    renderCropper();
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  // Mouse wheel zoom
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!state.image) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      state.zoom = clamp(state.zoom + delta, 0.5, 3);
      if (onZoomChangedCb) onZoomChangedCb(state.zoom);
      renderCropper();
    },
    { passive: false }
  );

  // Touch drag & pinch-to-zoom
  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) {
        isDragging = true;
        dragStartX = e.touches[0].clientX;
        dragStartY = e.touches[0].clientY;
        startPanX = state.panX;
        startPanY = state.panY;
      } else if (e.touches.length === 2) {
        isDragging = false;
        pinchStartDist = getTouchDistance(e.touches);
        pinchStartZoom = state.zoom;
      }
    },
    { passive: true }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (!state.image) return;
      e.preventDefault();
      if (e.touches.length === 1 && isDragging) {
        state.panX = startPanX + (e.touches[0].clientX - dragStartX);
        state.panY = startPanY + (e.touches[0].clientY - dragStartY);
        renderCropper();
      } else if (e.touches.length === 2 && pinchStartDist > 0) {
        const dist = getTouchDistance(e.touches);
        state.zoom = clamp(pinchStartZoom * (dist / pinchStartDist), 0.5, 3);
        if (onZoomChangedCb) onZoomChangedCb(state.zoom);
        renderCropper();
      }
    },
    { passive: false }
  );

  canvas.addEventListener('touchend', () => {
    isDragging = false;
    pinchStartDist = 0;
  });

  window.addEventListener('resize', () => {
    if (state.screen === 'editor') renderCropper();
  });
}

function getTouchDistance(touches) {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

/**
 * Computes crop box size inside the stage and redraws the canvas.
 */
export function renderCropper() {
  if (!canvas || !stageEl || !state.image) return;

  const rect = stageEl.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const dpr = window.devicePixelRatio || 1;
  stageW = rect.width;
  stageH = rect.height;
  canvas.width = Math.round(stageW * dpr);
  canvas.height = Math.round(stageH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Calculate centered crop box matching target aspect ratio
  const aspect = Math.max(0.1, state.widthPx / Math.max(1, state.heightPx));
  const maxBoxW = stageW * 0.78;
  const maxBoxH = stageH * 0.76;

  let boxW = maxBoxW;
  let boxH = boxW / aspect;
  if (boxH > maxBoxH) {
    boxH = maxBoxH;
    boxW = boxH * aspect;
  }

  cropRect = {
    x: (stageW - boxW) / 2,
    y: (stageH - boxH) / 2,
    w: boxW,
    h: boxH,
  };

  // Compute baseScale so zoom=1 cleanly covers the crop box
  const img = state.image;
  const swapped = Math.abs(state.rotate) % 180 === 90;
  const effW = swapped ? img.height : img.width;
  const effH = swapped ? img.width : img.height;
  baseScale = Math.max(boxW / effW, boxH / effH);

  // 1. Fill dark stage background
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, stageW, stageH);

  // 2. Fill crop box background (visible if user zooms out or uses transparent PNG)
  if (state.bgColor !== 'transparent') {
    ctx.fillStyle = state.bgColor;
    ctx.fillRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
  }

  // 3. Draw transformed image
  const totalRad = ((state.rotate + state.straighten) * Math.PI) / 180;
  const drawScale = baseScale * state.zoom;

  ctx.save();
  ctx.translate(stageW / 2 + state.panX, stageH / 2 + state.panY);
  ctx.rotate(totalRad);
  ctx.scale(state.flipH ? -drawScale : drawScale, drawScale);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();

  // 4. Dim area outside the crop box
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
  ctx.beginPath();
  ctx.rect(0, 0, stageW, stageH);
  ctx.rect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
  ctx.fill('evenodd');
  ctx.restore();

  // 5. Draw crisp white crop frame border + subtle helper hint
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);

  ctx.save();
  ctx.font = '500 12px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.textAlign = 'center';
  const hintY = Math.min(stageH - 12, cropRect.y + cropRect.h + 22);
  ctx.fillText('Drag photo to position · Scroll or pinch to zoom', stageW / 2, hintY);
  ctx.restore();

  // 6. Optional visual guide (never exported)
  if (state.showGuide) {
    drawGuideOverlay();
  }
}

function drawGuideOverlay() {
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';

  if (state.guideType === 'oval') {
    const cx = cropRect.x + cropRect.w / 2;
    const cy = cropRect.y + cropRect.h * 0.44;
    const rx = cropRect.w * 0.31;
    const ry = cropRect.h * 0.34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle eye-level dashed line
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cropRect.x + cropRect.w * 0.2, cy - ry * 0.12);
    ctx.lineTo(cropRect.x + cropRect.w * 0.8, cy - ry * 0.12);
    ctx.stroke();
  } else if (state.guideType === 'line') {
    // Horizontal handwriting baseline for signatures
    const y = cropRect.y + cropRect.h * 0.65;
    ctx.beginPath();
    ctx.moveTo(cropRect.x + 12, y);
    ctx.lineTo(cropRect.x + cropRect.w - 12, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders the exact cropped region to an offscreen canvas at targetWidth x targetHeight.
 */
export function renderCroppedCanvas(targetW = state.widthPx, targetH = state.heightPx) {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(targetW));
  out.height = Math.max(1, Math.round(targetH));
  const octx = out.getContext('2d');

  // Fill background unless transparent PNG
  const shouldFill = state.format !== 'image/png' || state.bgColor !== 'transparent';
  if (shouldFill) {
    octx.fillStyle = state.bgColor === 'transparent' ? '#FFFFFF' : state.bgColor;
    octx.fillRect(0, 0, out.width, out.height);
  }

  const exportScale = out.width / Math.max(1, cropRect.w);
  const drawScale = baseScale * state.zoom * exportScale;
  const totalRad = ((state.rotate + state.straighten) * Math.PI) / 180;

  octx.save();
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.translate(out.width / 2 + state.panX * exportScale, out.height / 2 + state.panY * exportScale);
  octx.rotate(totalRad);
  octx.scale(state.flipH ? -drawScale : drawScale, drawScale);
  octx.drawImage(state.image, -state.image.width / 2, -state.image.height / 2);
  octx.restore();

  return out;
}
