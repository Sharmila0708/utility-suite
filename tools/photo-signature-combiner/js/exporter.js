function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Could not generate image file.'));
        else resolve(blob);
      },
      mime,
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

export async function exportCombinedImage(canvas, state) {
  const isJpg = state.format === 'jpg';
  const mime = isJpg ? 'image/jpeg' : 'image/png';
  const ext = isJpg ? 'jpg' : 'png';
  const filename = `photo-signature-${canvas.width}x${canvas.height}.${ext}`;

  let blob;
  let hitTarget = true;

  if (!isJpg) {
    blob = await canvasToBlob(canvas, mime);
  } else {
    const parsedMax = Number(state.maxKb);
    const hasLimit = Number.isFinite(parsedMax) && parsedMax >= 10;

    if (!hasLimit) {
      blob = await canvasToBlob(canvas, mime, 0.92);
    } else {
      const targetBytes = parsedMax * 1024;
      blob = await canvasToBlob(canvas, mime, 0.92);

      if (blob.size > targetBytes) {
        let lo = 0.08;
        let hi = 0.92;
        let best = null;

        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          const candidate = await canvasToBlob(canvas, mime, mid);
          if (candidate.size <= targetBytes) {
            best = candidate;
            lo = mid;
          } else {
            hi = mid;
          }
        }

        if (best) {
          blob = best;
        } else {
          blob = await canvasToBlob(canvas, mime, 0.08);
          hitTarget = false;
        }
      }
    }
  }

  triggerDownload(blob, filename);
  return {
    filename,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    hitTarget,
  };
}
