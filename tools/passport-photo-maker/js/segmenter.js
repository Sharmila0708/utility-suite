const TASKS_VISION_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const WASM_BASE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

let segmenterPromise = null;

async function getSegmenter(onStatus) {
  if (segmenterPromise) return segmenterPromise;

  segmenterPromise = (async () => {
    onStatus?.('Downloading AI model (first time only)...');
    const { FilesetResolver, ImageSegmenter } = await import(TASKS_VISION_URL);
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE_URL);

    const baseOptions = { modelAssetPath: MODEL_URL };

    try {
      return await ImageSegmenter.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch {
      return await ImageSegmenter.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    }
  })();

  try {
    return await segmenterPromise;
  } catch (err) {
    segmenterPromise = null;
    throw err;
  }
}

function shouldInvertSingleMask(data, width, height, labels) {
  const firstLabel = (labels[0] || '').toLowerCase();
  if (firstLabel.includes('background')) return true;
  if (firstLabel.includes('person') || firstLabel.includes('selfie') || firstLabel.includes('foreground')) {
    return false;
  }

  // Fallback for unlabeled single-channel masks: in a passport crop,
  // the center is usually the face and the top corners are background.
  let centerSum = 0;
  let centerCount = 0;
  let cornerSum = 0;
  let cornerCount = 0;

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const val = data[y * width + x];

      if (nx >= 0.3 && nx <= 0.7 && ny >= 0.25 && ny <= 0.6) {
        centerSum += val;
        centerCount++;
      } else if (ny <= 0.18 && (nx <= 0.18 || nx >= 0.82)) {
        cornerSum += val;
        cornerCount++;
      }
    }
  }

  const centerAvg = centerCount ? centerSum / centerCount : 0;
  const cornerAvg = cornerCount ? cornerSum / cornerCount : 0;
  return cornerAvg > centerAvg;
}

export async function extractForegroundMask(cropCanvas, onStatus) {
  const segmenter = await getSegmenter(onStatus);
  onStatus?.('Removing background...');

  // Let the browser paint the updated status message before blocking briefly
  await new Promise((resolve) => requestAnimationFrame(resolve));

  const result = segmenter.segment(cropCanvas);
  try {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) {
      throw new Error('AI model did not return a cutout mask. Try a clearer photo.');
    }

    const labels = segmenter.getLabels ? segmenter.getLabels() : [];

    if (masks.length > 1) {
      let bgIndex = labels.findIndex((l) => l.toLowerCase().includes('background'));
      if (bgIndex < 0) bgIndex = 0;

      const bgMask = masks[bgIndex];
      const raw = bgMask.getAsFloat32Array();
      const fg = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        fg[i] = 1 - raw[i];
      }
      return { data: fg, width: bgMask.width, height: bgMask.height };
    }

    const singleMask = masks[0];
    const raw = singleMask.getAsFloat32Array();
    const invert = shouldInvertSingleMask(raw, singleMask.width, singleMask.height, labels);
    const fg = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      fg[i] = invert ? 1 - raw[i] : raw[i];
    }
    return { data: fg, width: singleMask.width, height: singleMask.height };
  } finally {
    result.close?.();
  }
}
