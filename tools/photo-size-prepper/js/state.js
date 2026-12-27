/**
 * Central Application State
 */

import { getPresetById } from './presets.js';

export const state = {
  screen: 'landing', // 'landing' | 'editor' | 'preview' | 'success'
  activeTab: 'presets', // 'presets' | 'custom' | 'adjust'

  // Original Uploaded Image
  file: null,
  fileName: 'photo.jpg',
  fileSizeBytes: 0,
  image: null, // HTMLImageElement
  imageUrl: null,

  // Active Configuration
  presetId: 'passport',
  widthPx: 413,
  heightPx: 531,
  unit: 'px', // 'px' | 'mm' | 'cm' | 'in'
  dpi: 300,
  lockRatio: true,
  limitKB: true,
  minKB: null,
  maxKB: 50,
  format: 'image/jpeg', // 'image/jpeg' | 'image/png' | 'image/webp'
  bgColor: '#FFFFFF',

  // Crop & Adjust Transforms
  zoom: 1,
  rotate: 0, // 0, 90, 180, 270
  straighten: 0, // -15 to +15
  flipH: false,
  panX: 0,
  panY: 0,
  showGuide: true,
  guideType: 'oval',

  // Generated Output (Screen 4 & 6)
  output: {
    blob: null,
    dataUrl: null,
    sizeBytes: 0,
    sizeKB: 0,
    quality: 85,
    padded: false,
    impossibleMaxKB: false,
    belowMinKB: false,
    lowestPossibleKB: null,
    downloadName: 'passport_photo_35x45mm',
  },

  // Preview Comparison View
  compareMode: 'side-by-side', // 'side-by-side' | 'split'
  padToMinKB: false,
};

/**
 * Applies a preset object cleanly into state.
 */
export function applyPresetToState(presetId) {
  const preset = getPresetById(presetId);
  state.presetId = preset.id;
  state.widthPx = preset.widthPx;
  state.heightPx = preset.heightPx;
  state.unit = 'px';
  state.dpi = preset.dpi;
  state.lockRatio = preset.lockRatio;
  state.limitKB = preset.limitKB;
  state.minKB = preset.minKB;
  state.maxKB = preset.maxKB;
  state.format = preset.format;
  state.bgColor = preset.bgColor;
  state.guideType = preset.guideType;
  state.showGuide = preset.guideType !== 'none';
  state.output.downloadName = preset.defaultFilename;
  state.padToMinKB = false;
}

/**
 * Resets only the crop/framing transforms.
 */
export function resetCropTransforms() {
  state.zoom = 1;
  state.rotate = 0;
  state.straighten = 0;
  state.flipH = false;
  state.panX = 0;
  state.panY = 0;
}

/**
 * Converts physical units (mm, cm, in) to pixels using current DPI.
 */
export function unitToPx(value, unit, dpi) {
  const num = Number(value) || 0;
  if (unit === 'px') return Math.round(num);
  if (unit === 'in') return Math.round(num * dpi);
  if (unit === 'cm') return Math.round((num / 2.54) * dpi);
  if (unit === 'mm') return Math.round((num / 25.4) * dpi);
  return Math.round(num);
}

/**
 * Converts pixels to physical units for display inside inputs.
 */
export function pxToUnit(px, unit, dpi) {
  if (unit === 'px') return Math.round(px);
  if (unit === 'in') return Number((px / dpi).toFixed(2));
  if (unit === 'cm') return Number(((px / dpi) * 2.54).toFixed(2));
  if (unit === 'mm') return Number(((px / dpi) * 25.4).toFixed(1));
  return Math.round(px);
}

export function getExtensionForFormat(format) {
  if (format === 'image/png') return '.png';
  if (format === 'image/webp') return '.webp';
  return '.jpg';
}
