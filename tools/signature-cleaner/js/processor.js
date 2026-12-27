const MAX_WORKING_DIM = 1800;

const INK_COLORS = {
  black: [0, 0, 0],
  blue: [29, 78, 216],
  navy: [15, 38, 102],
};

function createWorkingCanvas(img, rotation) {
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;
  const scale = Math.min(1, MAX_WORKING_DIM / Math.max(origW, origH));

  const drawW = Math.max(1, Math.round(origW * scale));
  const drawH = Math.max(1, Math.round(origH * scale));
  const isRotated = rotation % 180 !== 0;

  const w = isRotated ? drawH : drawW;
  const h = isRotated ? drawW : drawH;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Fill white first so PNGs with transparency start on a clean paper base
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return { canvas, ctx, w, h };
}

function getPercentileFromHist(hist, total, percentile) {
  const target = total * percentile;
  let sum = 0;
  for (let v = 0; v < 256; v++) {
    sum += hist[v];
    if (sum >= target) return v;
  }
  return 255;
}

// Estimate local paper brightness across the photo so dim lighting and shadows
// are removed cleanly instead of turning into a black box at low slider values
function buildBackgroundMap(data, w, h) {
  const cellSize = Math.max(64, Math.round(Math.max(w, h) / 14));
  const cols = Math.max(1, Math.ceil(w / cellSize));
  const rows = Math.max(1, Math.ceil(h / cellSize));

  const cellBg = new Uint8Array(cols * rows);
  const globalHist = new Uint32Array(256);
  const hist = new Uint32Array(256);
  let globalCount = 0;

  for (let gy = 0; gy < rows; gy++) {
    const y0 = gy * cellSize;
    const y1 = Math.min(h, y0 + cellSize);
    for (let gx = 0; gx < cols; gx++) {
      const x0 = gx * cellSize;
      const x1 = Math.min(w, x0 + cellSize);

      hist.fill(0);
      let count = 0;
      for (let y = y0; y < y1; y += 3) {
        const rowOffset = y * w;
        for (let x = x0; x < x1; x += 3) {
          const i = (rowOffset + x) * 4;
          const lum = Math.min(
            255,
            Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
          );
          hist[lum]++;
          globalHist[lum]++;
          count++;
        }
      }
      globalCount += count;
      cellBg[gy * cols + gx] = count > 0 ? getPercentileFromHist(hist, count, 0.9) : 255;
    }
  }

  const globalPaper = globalCount > 0 ? getPercentileFromHist(globalHist, globalCount, 0.9) : 255;
  const minPaper = Math.round(globalPaper * 0.55);

  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = cols;
  smallCanvas.height = rows;
  const smallCtx = smallCanvas.getContext('2d');
  const smallImg = smallCtx.createImageData(cols, rows);

  for (let idx = 0; idx < cols * rows; idx++) {
    const val = Math.max(minPaper, cellBg[idx]);
    const o = idx * 4;
    smallImg.data[o] = val;
    smallImg.data[o + 1] = val;
    smallImg.data[o + 2] = val;
    smallImg.data[o + 3] = 255;
  }
  smallCtx.putImageData(smallImg, 0, 0);

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext('2d');
  bgCtx.imageSmoothingEnabled = true;
  bgCtx.imageSmoothingQuality = 'high';
  bgCtx.drawImage(smallCanvas, 0, 0, cols, rows, 0, 0, w, h);

  return bgCtx.getImageData(0, 0, w, h).data;
}

export function renderSignature(targetCanvas, state) {
  if (!state.img) {
    return { width: 0, height: 0, metaText: 'Waiting for signature photo...' };
  }

  const { canvas: workCanvas, ctx: workCtx, w, h } = createWorkingCanvas(
    state.img,
    state.rotation
  );
  const outCtx = targetCanvas.getContext('2d');

  // Compare view: show rotated original photo without cleaning
  if (state.showOriginal) {
    targetCanvas.width = w;
    targetCanvas.height = h;
    outCtx.clearRect(0, 0, w, h);
    outCtx.drawImage(workCanvas, 0, 0);
    return { width: w, height: h, metaText: `Original photo · ${w} × ${h} px` };
  }

  const imageData = workCtx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const bgData = buildBackgroundMap(data, w, h);

  // Compare each pixel against local paper brightness (1.0 = paper)
  // Higher % = stronger cleanup (removes shadows, grain, and faint page lines)
  const cutoff = 0.92 - (state.threshold / 100) * 0.50;
  const falloff = 0.18;
  const strength = state.strength;
  const isWhiteBg = state.bgMode === 'white';
  const solidInk = state.inkColor === 'original' ? null : INK_COLORS[state.inkColor];

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const bgLum = Math.max(20, bgData[i]);
    const relLum = lum / bgLum;

    let alpha = 0;
    if (relLum < cutoff) {
      const normalized = (cutoff - relLum) / falloff;
      alpha = Math.min(1, normalized * strength);
    }

    if (alpha > 0.08) {
      const p = i / 4;
      const px = p % w;
      const py = (p - px) / w;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }

    const inkR = solidInk ? solidInk[0] : r;
    const inkG = solidInk ? solidInk[1] : g;
    const inkB = solidInk ? solidInk[2] : b;

    if (isWhiteBg) {
      data[i] = Math.round(inkR * alpha + 255 * (1 - alpha));
      data[i + 1] = Math.round(inkG * alpha + 255 * (1 - alpha));
      data[i + 2] = Math.round(inkB * alpha + 255 * (1 - alpha));
      data[i + 3] = 255;
    } else {
      data[i] = inkR;
      data[i + 1] = inkG;
      data[i + 2] = inkB;
      data[i + 3] = Math.round(alpha * 255);
    }
  }

  workCtx.putImageData(imageData, 0, 0);

  const inkFound = maxX >= minX && maxY >= minY;
  const bgLabel = isWhiteBg ? 'White BG' : 'Transparent';

  if (state.autoTrim && inkFound) {
    const span = Math.max(maxX - minX, maxY - minY);
    const pad = Math.min(40, Math.max(16, Math.round(span * 0.05)));

    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(w, maxX + pad + 1) - sx;
    const sh = Math.min(h, maxY + pad + 1) - sy;

    targetCanvas.width = sw;
    targetCanvas.height = sh;

    if (isWhiteBg) {
      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, sw, sh);
    } else {
      outCtx.clearRect(0, 0, sw, sh);
    }

    outCtx.drawImage(workCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return { width: sw, height: sh, metaText: `Trimmed · ${sw} × ${sh} px · ${bgLabel}` };
  }

  targetCanvas.width = w;
  targetCanvas.height = h;
  if (isWhiteBg) {
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, w, h);
  } else {
    outCtx.clearRect(0, 0, w, h);
  }
  outCtx.drawImage(workCanvas, 0, 0);

  if (!inkFound) {
    return {
      width: w,
      height: h,
      metaText: 'No ink detected — slide Background Removal lower',
    };
  }

  return { width: w, height: h, metaText: `Full frame · ${w} × ${h} px · ${bgLabel}` };
}
