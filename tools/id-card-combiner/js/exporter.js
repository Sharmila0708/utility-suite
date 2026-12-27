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

  // If even quality 0.1 exceeds maxKb, downscale gently and retry
  let scale = 0.8;
  while (scale >= 0.3) {
    const tmp = document.createElement('canvas');
    tmp.width = Math.round(canvas.width * scale);
    tmp.height = Math.round(canvas.height * scale);
    tmp.getContext('2d').drawImage(canvas, 0, 0, tmp.width, tmp.height);

    const blob = await canvasToBlob(tmp, 'image/jpeg', 0.6);
    if (blob.size <= maxBytes) return blob;
    scale -= 0.15;
  }

  return canvasToBlob(canvas, 'image/jpeg', 0.1);
}

export async function exportCombined(canvas, state) {
  const timestamp = new Date().toISOString().slice(0, 10);

  if (state.format === 'png') {
    const blob = await canvasToBlob(canvas, 'image/png');
    const filename = `id-card-combined-${timestamp}.png`;
    triggerDownload(blob, filename);
    return { filename, sizeKb: Math.round(blob.size / 1024) };
  }

  if (state.format === 'jpg') {
    const targetKb = Number(state.maxKb);
    const blob =
      targetKb >= 20
        ? await compressJpgToTarget(canvas, targetKb)
        : await canvasToBlob(canvas, 'image/jpeg', 0.92);

    const filename = `id-card-combined-${timestamp}.jpg`;
    triggerDownload(blob, filename);
    return { filename, sizeKb: Math.round(blob.size / 1024) };
  }

  // PDF Export via jsPDF
  const jsPDF = window.jspdf?.jsPDF;
  if (!jsPDF) {
    throw new Error('PDF library failed to load. Check your internet connection or export as JPG.');
  }

  const imgData = canvas.toDataURL('image/jpeg', 0.92);
  let doc;

  if (state.layout === 'a4-vertical') {
    doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    doc.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  } else {
    // Exact physical size in mm at 300 DPI
    const wMm = (canvas.width / 300) * 25.4;
    const hMm = (canvas.height / 300) * 25.4;
    const orientation = wMm >= hMm ? 'l' : 'p';
    doc = new jsPDF({ orientation, unit: 'mm', format: [wMm, hMm] });
    doc.addImage(imgData, 'JPEG', 0, 0, wMm, hMm);
  }

  const filename = `id-card-combined-${timestamp}.pdf`;
  const pdfBlob = doc.output('blob');
  triggerDownload(pdfBlob, filename);
  return { filename, sizeKb: Math.round(pdfBlob.size / 1024) };
}
