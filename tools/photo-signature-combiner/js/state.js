export const LAYOUT_PRESETS = {
  'vertical-400x600': {
    width: 400,
    height: 600,
    layout: 'vertical',
    sigShare: 26,
    label: 'Photo on Top',
  },
  'vertical-350x550': {
    width: 350,
    height: 550,
    layout: 'vertical',
    sigShare: 26,
    label: 'Photo on Top',
  },
  'vertical-250x350': {
    width: 250,
    height: 350,
    layout: 'vertical',
    sigShare: 28,
    label: 'Photo on Top',
  },
  'horizontal-600x400': {
    width: 600,
    height: 400,
    layout: 'horizontal',
    sigShare: 45,
    label: 'Side-by-Side',
  },
};

export const state = {
  photoImg: null,
  photoUrl: null,
  photoSource: null,
  photoRotation: 0,

  sigImg: null,
  sigUrl: null,
  sigSource: null,
  sigProcessedCanvas: null,
  sigRotation: 0,

  cleanSig: false,
  trimSig: true,

  presetKey: 'vertical-400x600',
  customWidth: 400,
  customHeight: 600,
  customLayout: 'vertical',
  sigShare: 26, // % reserved for signature zone
  photoFit: 'top', // 'top' | 'center' | 'contain'
  sigFit: 'contain', // 'contain' | 'cover' | 'stretch'
  sigZoom: 100, // 60..200 (%)

  showBorder: true,
  showDivider: true,
  showStamp: false,
  stampName: '',
  stampDate: '',

  format: 'jpg', // 'jpg' | 'png'
  maxKb: '',
};

export function hasPhoto() {
  return Boolean(state.photoImg && state.photoSource);
}

export function hasSig() {
  return Boolean(state.sigImg && state.sigSource);
}

export function hasBoth() {
  return hasPhoto() && hasSig();
}

export function clearPhoto() {
  if (state.photoUrl) URL.revokeObjectURL(state.photoUrl);
  state.photoImg = null;
  state.photoUrl = null;
  state.photoSource = null;
  state.photoRotation = 0;
}

export function clearSig() {
  if (state.sigUrl) URL.revokeObjectURL(state.sigUrl);
  state.sigImg = null;
  state.sigUrl = null;
  state.sigSource = null;
  state.sigProcessedCanvas = null;
  state.sigRotation = 0;
}

// Photo-preserving Reset: keeps both uploaded images while restoring default settings
export function resetSettingsKeepImages() {
  state.photoRotation = 0;
  state.sigRotation = 0;
  state.cleanSig = false;
  state.trimSig = true;
  state.sigProcessedCanvas = null;

  state.presetKey = 'vertical-400x600';
  state.customWidth = 400;
  state.customHeight = 600;
  state.customLayout = 'vertical';
  state.sigShare = 26;
  state.photoFit = 'top';
  state.sigFit = 'contain';
  state.sigZoom = 100;

  state.showBorder = true;
  state.showDivider = true;
  state.showStamp = false;
  state.stampName = '';
  state.stampDate = '';

  state.format = 'jpg';
  state.maxKb = '';
}
