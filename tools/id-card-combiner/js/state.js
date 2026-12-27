export const state = {
  front: { img: null, url: null, rotation: 0 },
  back: { img: null, url: null, rotation: 0 },
  layout: 'a4-vertical', // 'a4-vertical' | 'stack-vertical' | 'side-by-side'
  fitMode: 'cover',      // 'cover' | 'contain'
  colorMode: 'color',    // 'color' | 'bw'
  gap: 24,
  cutlines: true,
  watermark: false,
  watermarkText: 'FOR VERIFICATION ONLY',
  format: 'pdf',         // 'pdf' | 'jpg' | 'png'
  maxKb: '',
};

export function hasBothSides() {
  return Boolean(state.front.img && state.back.img);
}

export function clearSide(side) {
  if (state[side].url) {
    URL.revokeObjectURL(state[side].url);
  }
  state[side] = { img: null, url: null, rotation: 0 };
}

export function resetAllState() {
  clearSide('front');
  clearSide('back');
  state.layout = 'a4-vertical';
  state.fitMode = 'cover';
  state.colorMode = 'color';
  state.gap = 24;
  state.cutlines = true;
  state.watermark = false;
  state.watermarkText = 'FOR VERIFICATION ONLY';
  state.format = 'pdf';
  state.maxKb = '';
}
