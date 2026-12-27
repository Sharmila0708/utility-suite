export const state = {
  img: null,
  url: null,
  rotation: 0,
  threshold: 36,
  strength: 1.4,
  inkColor: 'black',       // 'black' | 'blue' | 'navy' | 'original'
  bgMode: 'transparent',   // 'transparent' | 'white'
  autoTrim: true,
  format: 'png',           // 'png' | 'jpg'
  maxKb: '',
  showOriginal: false,
};

export function hasSignature() {
  return Boolean(state.img);
}

export function clearSignature() {
  if (state.url) {
    URL.revokeObjectURL(state.url);
  }
  state.img = null;
  state.url = null;
  state.rotation = 0;
  state.showOriginal = false;
}

export function resetAllState() {
  state.rotation = 0;
  state.showOriginal = false;
  state.threshold = 36;
  state.strength = 1.4;
  state.inkColor = 'black';
  state.bgMode = 'transparent';
  state.autoTrim = true;
  state.format = 'png';
  state.maxKb = '';
}
