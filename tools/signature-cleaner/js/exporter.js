function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to generate image file.'));
      },
      type,
      quality
    );
  });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// JPG does not support transparency; composite onto solid white so transparent areas do not turn black
function flattenOnWhite(sourceCanvas) {
  const flat = document.createElement('canvas');
  flat.width = sourceCanvas.width;
  flat.height = sourceCanvas.height;
  const ctx = flat.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(sourceCanvas, 0, 0);
  return flat;
}

async function compressJpgToTarget(canvas, maxKb) {
  const maxBytes = maxKb * 1024;
  let low = 0.1;
  let high = 0.95;
  let bestBlob = null;

  for (let i = 0; i < 7; i++) {
    const mid = (low + high) / 2;
    const blob = await canvasToBlob(canvas, 'image/jpeg', mid);
    if (blob.size <= maxBytes) {
      bestBlob = blob;
      low = mid;
    } else {
      high = mid;
    }
  }

  if (bestBlob) return bestBlob;

  let scale = 0.8;
  while (scale >= 0.3) {
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(canvas.width * scale));
    tmp.height = Math.max(1, Math.round(canvas.height * scale));
    const ctx = tmp.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);

    const blob = await canvasToBlob(tmp, 'image/jpeg', 0.6);
    if (blob.size <= maxBytes) return blob;
    scale -= 0.15;
  }

  return canvasToBlob(canvas, 'image/jpeg', 0.1);
}

export async function exportSignature(canvas, state) {
  const timestamp = new Date().toISOString().slice(0, 10);

  if (state.format === 'png') {
    const blob = await canvasToBlob(canvas, 'image/png');
    const filename = `signature-clean-${timestamp}.png`;
    triggerDownload(blob, filename);
    return { filename, sizeKb: Math.max(1, Math.round(blob.size / 1024)) };
  }

  const whiteCanvas = flattenOnWhite(canvas);
  const targetKb = Number(state.maxKb);
  const blob =
    targetKb >= 10
      ? await compressJpgToTarget(whiteCanvas, targetKb)
      : await canvasToBlob(whiteCanvas, 'image/jpeg', 0.92);

  const filename = `signature-clean-${timestamp}.jpg`;
  triggerDownload(blob, filename);
  return { filename, sizeKb: Math.max(1, Math.round(blob.size / 1024)) };
}
