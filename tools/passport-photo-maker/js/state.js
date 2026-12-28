export const PASSPORT_SIZES = {
  '35x45': { width: 413, height: 531, label: '35 × 45 mm' },
  '2x2': { width: 600, height: 600, label: '2 × 2 in' },
  '35x35': { width: 413, height: 413, label: '35 × 35 mm' },
};

export const BG_COLORS = {
  white: '#ffffff',
  blue: '#d4e6f9',
  transparent: null,
};

export const state = {
  img: null,
  url: null,
  sourceCanvas: null, // Rotated, downscaled copy of uploaded photo
  croppedCanvas: null, // Snapshot of the exact cropped passport frame sent to AI
  fgMask: null, // { data: Float32Array (1 = person, 0 = bg), width, height }

  // Touch-up brush layers (separate from AI mask so sliders keep working live)
  eraseCanvas: null,
  restoreCanvas: null,
  undoStack: [],
  hasEdits: false,
  brushMode: 'view', // 'view' | 'erase' | 'restore'
  brushSize: 26, // Brush diameter in output pixels

  rotation: 0,
  sizeKey: '35x45',
  zoom: 1.0,
  panX: 0,
  panY: 0,

  viewMode: 'crop', // 'crop' | 'result'
  isProcessing: false,

  edge: 75, // 0..100 (higher = trims faint background halo tighter)
  brightness: 100, // 80..130 (%)

  format: 'jpg', // 'jpg' | 'png'
  bgMode: 'white', // 'white' | 'blue' | 'transparent'
  maxKb: '',
};

export function hasPhoto() {
  return Boolean(state.img && state.sourceCanvas);
}

export function hasResult() {
  return Boolean(state.croppedCanvas && state.fgMask);
}

export function clearResult() {
  state.croppedCanvas = null;
  state.fgMask = null;
  state.eraseCanvas = null;
  state.restoreCanvas = null;
  state.undoStack = [];
  state.hasEdits = false;
  state.brushMode = 'view';
  state.viewMode = 'crop';
}

export function clearPhoto() {
  if (state.url) {
    URL.revokeObjectURL(state.url);
  }
  state.img = null;
  state.url = null;
  state.sourceCanvas = null;
  state.rotation = 0;
  state.zoom = 1.0;
  state.panX = 0;
  state.panY = 0;
  clearResult();
}

// Photo-preserving Reset: keeps the uploaded photo on screen while restoring defaults
export function resetSettingsKeepPhoto() {
  state.rotation = 0;
  state.sizeKey = '35x45';
  state.zoom = 1.0;
  state.panX = 0;
  state.panY = 0;
  state.edge = 75;
  state.brightness = 100;
  state.brushSize = 26;
  state.format = 'jpg';
  state.bgMode = 'white';
  state.maxKb = '';
  clearResult();
}
