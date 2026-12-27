// 300 DPI print constants (ISO CR80 = 85.6 × 54 mm, A4 = 210 × 297 mm)
const CARD_W = 1011;
const CARD_H = 638;
const A4_W = 2480;
const A4_H = 3508;
const OUTER_PAD = 80;
const CARD_RADIUS = 24;

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function applyPhotocopyFilter(ctx, x, y, w, h) {
  const imageData = ctx.getImageData(x, y, w, h);
  const data = imageData.data;
  const contrast = 1.25;
  const brightness = 10;

  for (let i = 0; i < data.length; i += 4) {
    let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray = (gray - 128) * contrast + 128 + brightness;
    gray = Math.max(0, Math.min(255, gray));
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
  }

  ctx.putImageData(imageData, x, y);
}

function drawWatermark(ctx, x, y, w, h, text) {
  const cleanText = (text || '').trim();
  if (!cleanText) return;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, CARD_RADIUS);
  ctx.clip();

  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((-24 * Math.PI) / 180);
  ctx.font = '700 42px Inter, Arial, sans-serif';
  ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillText(cleanText, 0, -140);
  ctx.fillText(cleanText, 0, 0);
  ctx.fillText(cleanText, 0, 140);
  ctx.restore();
}

function drawCardSlot(ctx, slotData, label, x, y, w, h, state) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, CARD_RADIUS);
  ctx.clip();

  // Base white card background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);

  if (slotData.img) {
    const img = slotData.img;
    const isRotated = slotData.rotation % 180 !== 0;
    const effW = isRotated ? img.naturalHeight : img.naturalWidth;
    const effH = isRotated ? img.naturalWidth : img.naturalHeight;

    const scale =
      state.fitMode === 'cover'
        ? Math.max(w / effW, h / effH)
        : Math.min(w / effW, h / effH);

    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;

    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((slotData.rotation * Math.PI) / 180);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    if (state.colorMode === 'bw') {
      applyPhotocopyFilter(ctx, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }
  } else {
    // Clean placeholder before image upload
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 36px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 - 18);

    ctx.font = '400 24px Inter, Arial, sans-serif';
    ctx.fillText('85.6 × 54 mm (CR80)', x + w / 2, y + h / 2 + 28);
  }

  ctx.restore();

  if (state.watermark && slotData.img) {
    drawWatermark(ctx, x, y, w, h, state.watermarkText);
  }

  // Optional dashed cut guide (or light border for empty placeholders)
  if (state.cutlines || !slotData.img) {
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, CARD_RADIUS);
    ctx.setLineDash([14, 10]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = slotData.img ? '#64748b' : '#cbd5e1';
    ctx.stroke();
    ctx.restore();
  }
}

export function renderSheet(canvas, state) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const gapPx = Math.round(state.gap * 2.5);

  let width = A4_W;
  let height = A4_H;
  let frontPos = { x: 0, y: 0 };
  let backPos = { x: 0, y: 0 };
  let metaText = '';

  if (state.layout === 'a4-vertical') {
    width = A4_W;
    height = A4_H;
    const x = Math.round((A4_W - CARD_W) / 2);
    const topMargin = 320;
    frontPos = { x, y: topMargin };
    backPos = { x, y: topMargin + CARD_H + gapPx };
    metaText = `A4 Sheet (${width} × ${height} px) · CR80 Standard`;
  } else if (state.layout === 'stack-vertical') {
    width = CARD_W + OUTER_PAD * 2;
    height = CARD_H * 2 + gapPx + OUTER_PAD * 2;
    frontPos = { x: OUTER_PAD, y: OUTER_PAD };
    backPos = { x: OUTER_PAD, y: OUTER_PAD + CARD_H + gapPx };
    metaText = `Vertical Stack (${width} × ${height} px)`;
  } else {
    width = CARD_W * 2 + gapPx + OUTER_PAD * 2;
    height = CARD_H + OUTER_PAD * 2;
    frontPos = { x: OUTER_PAD, y: OUTER_PAD };
    backPos = { x: OUTER_PAD + CARD_W + gapPx, y: OUTER_PAD };
    metaText = `Side-by-Side (${width} × ${height} px)`;
  }

  canvas.width = width;
  canvas.height = height;

  // Solid white paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  drawCardSlot(ctx, state.front, 'Front Side', frontPos.x, frontPos.y, CARD_W, CARD_H, state);
  drawCardSlot(ctx, state.back, 'Back Side', backPos.x, backPos.y, CARD_W, CARD_H, state);

  return { width, height, metaText };
}
