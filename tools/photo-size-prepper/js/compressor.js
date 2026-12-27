/**
 * Smart Size-Fitting Compression Engine
 * Pure browser-side math (no DOM dependencies).
 */

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Embeds standard JFIF DPI metadata (e.g. 300 DPI) into a JPEG Blob.
 */
async function setJpegDpi(blob, dpi) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // Check JPEG SOI (FF D8) and JFIF APP0 (FF E0)
  if (bytes.length > 18 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[3] === 0xe0) {
    bytes[13] = 1; // Units: dots per inch
    bytes[14] = (dpi >> 8) & 0xff;
    bytes[15] = dpi & 0xff;
    bytes[16] = (dpi >> 8) & 0xff;
    bytes[17] = dpi & 0xff;
    return new Blob([bytes], { type: 'image/jpeg' });
  }
  return blob;
}

/**
 * Safely pads a JPEG file with benign comment (COM 0xFF 0xFE) bytes
 * so it crosses a strict portal Min-KB threshold without altering pixels.
 */
async function padJpegToMinBytes(blob, targetMinBytes) {
  if (blob.size >= targetMinBytes) return { blob, padded: false };

  const buffer = await blob.arrayBuffer();
  const src = new Uint8Array(buffer);
  // Ensure valid JPEG ending with EOI (FF D9)
  if (src.length < 4 || src[src.length - 2] !== 0xff || src[src.length - 1] !== 0xd9) {
    return { blob, padded: false };
  }

  const chunks = [];
  let remaining = targetMinBytes - src.length;

  // Each JPEG COM segment has a 4-byte header (FF FE + 2-byte length) + payload
  while (remaining > 0) {
    const payloadLen = Math.min(Math.max(0, remaining - 4), 60000);
    const segLen = payloadLen + 2;
    const seg = new Uint8Array(2 + segLen);
    seg[0] = 0xff;
    seg[1] = 0xfe; // COM marker
    seg[2] = (segLen >> 8) & 0xff;
    seg[3] = segLen & 0xff;
    // Remaining bytes default to 0x00 (safe padding)
    chunks.push(seg);
    remaining -= seg.length;
  }

  const beforeEOI = src.slice(0, src.length - 2);
  const eoi = src.slice(src.length - 2);
  const paddedBlob = new Blob([beforeEOI, ...chunks, eoi], { type: 'image/jpeg' });
  return { blob: paddedBlob, padded: true };
}

/**
 * Runs automatic binary-search quality fitting (or manual quality override).
 */
export async function compressCanvas(
  canvas,
  {
    format = 'image/jpeg',
    limitKB = true,
    minKB = null,
    maxKB = 50,
    dpi = 300,
    manualQuality = null, // 10..100 or null for Auto
    padToMinKB = false,
  }
) {
  const isLossy = format === 'image/jpeg' || format === 'image/webp';
  let bestBlob = null;
  let chosenQuality = 95;
  let impossibleMaxKB = false;
  let lowestPossibleKB = null;

  if (!isLossy) {
    // PNG is lossless (quality parameter ignored by browsers)
    bestBlob = await canvasToBlob(canvas, format);
    chosenQuality = 100;
    if (limitKB && maxKB && bestBlob.size > maxKB * 1024) {
      impossibleMaxKB = true;
      lowestPossibleKB = Number((bestBlob.size / 1024).toFixed(1));
    }
  } else if (manualQuality !== null) {
    chosenQuality = manualQuality;
    bestBlob = await canvasToBlob(canvas, format, manualQuality / 100);
  } else if (!limitKB || !maxKB) {
    chosenQuality = 95;
    bestBlob = await canvasToBlob(canvas, format, 0.95);
  } else {
    // Smart binary search for sharpest quality <= maxKB
    const maxBytes = maxKB * 1024;
    let low = 0.1;
    let high = 0.98;

    // First check highest quality
    const topBlob = await canvasToBlob(canvas, format, high);
    if (topBlob.size <= maxBytes) {
      bestBlob = topBlob;
      chosenQuality = Math.round(high * 100);
    } else {
      // Binary search (8 steps -> ~0.3% precision)
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) / 2;
        const candidate = await canvasToBlob(canvas, format, mid);
        if (candidate.size <= maxBytes) {
          bestBlob = candidate;
          chosenQuality = Math.round(mid * 100);
          low = mid;
        } else {
          high = mid;
        }
      }

      // If even 10% quality is still above maxKB
      if (!bestBlob) {
        bestBlob = await canvasToBlob(canvas, format, 0.1);
        chosenQuality = 10;
        impossibleMaxKB = true;
        lowestPossibleKB = Number((bestBlob.size / 1024).toFixed(1));
      }
    }
  }

  // Embed DPI for JPEG
  if (format === 'image/jpeg') {
    bestBlob = await setJpegDpi(bestBlob, dpi);
  }

  // Handle Min-KB check & optional safe padding (capped strictly under maxKB)
  let padded = false;
  const minBytes = minKB ? Math.ceil(minKB * 1024) : 0;
  let belowMinKB = Boolean(limitKB && minKB && bestBlob.size < minBytes);

  if (belowMinKB && padToMinKB && format === 'image/jpeg') {
    const maxBytes = maxKB ? Math.floor(maxKB * 1024) : Infinity;
    const idealBytes = Math.round((minKB + 1) * 1024);
    const targetBytes = Math.max(minBytes, Math.min(idealBytes, maxBytes - 128));
    const padRes = await padJpegToMinBytes(bestBlob, targetBytes);
    bestBlob = padRes.blob;
    padded = padRes.padded;
    belowMinKB = bestBlob.size < minBytes;
  }

  const sizeBytes = bestBlob.size;
  const sizeKB = Number((sizeBytes / 1024).toFixed(1));
  const dataUrl = URL.createObjectURL(bestBlob);

  return {
    blob: bestBlob,
    dataUrl,
    sizeBytes,
    sizeKB,
    quality: chosenQuality,
    width: canvas.width,
    height: canvas.height,
    format,
    padded,
    impossibleMaxKB,
    belowMinKB,
    lowestPossibleKB,
  };
}

/**
 * Generates a clean synthetic studio portrait file so users can test without uploading.
 */
export function generateSamplePortraitBlob() {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 1100;
  const ctx = c.getContext('2d');

  // Clean studio light-gray backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#E2E8F0');
  grad.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  // Shoulders / jacket
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.ellipse(450, 1080, 320, 260, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Shirt collar
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(370, 830);
  ctx.lineTo(450, 960);
  ctx.lineTo(530, 830);
  ctx.closePath();
  ctx.fill();

  // Neck
  ctx.fillStyle = '#E5B293';
  ctx.fillRect(405, 710, 90, 140);

  // Head
  ctx.fillStyle = '#F1C2A4';
  ctx.beginPath();
  ctx.ellipse(450, 520, 165, 215, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.ellipse(450, 420, 175, 140, 0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(390, 515, 13, 0, Math.PI * 2);
  ctx.arc(510, 515, 13, 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = '#9A5B47';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(450, 585, 48, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  return canvasToBlob(c, 'image/jpeg', 0.94);
}
