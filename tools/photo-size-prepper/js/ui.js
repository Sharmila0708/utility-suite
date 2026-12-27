/**
 * UI Rendering & DOM Synchronization
 */

import { PRESETS } from './presets.js';
import { state, pxToUnit, getExtensionForFormat } from './state.js';
import { formatBytes } from '../../../shared/js/file-utils.js';

/**
 * Switches the visible screen cleanly.
 */
export function showScreen(screenName) {
  state.screen = screenName;
  document.getElementById('screen-landing').classList.toggle('hidden', screenName !== 'landing');
  document.getElementById('screen-editor').classList.toggle('hidden', screenName !== 'editor');
  document.getElementById('screen-preview').classList.toggle('hidden', screenName !== 'preview');
  document.getElementById('screen-success').classList.toggle('hidden', screenName !== 'success');
  window.scrollTo({ top: 0, behavior: 'instant' });
}

export function showProcessingOverlay(show, message = 'Finding the sharpest quality...') {
  const overlay = document.getElementById('overlay-processing');
  document.getElementById('processing-status-text').textContent = message;
  overlay.classList.toggle('hidden', !show);
}

export function showLandingAlert(message, type = 'error') {
  const banner = document.getElementById('landing-alert');
  if (!message) {
    banner.classList.add('hidden');
    return;
  }
  banner.className = `alert-banner is-${type}`;
  document.getElementById('landing-alert-text').textContent = message;
  banner.classList.remove('hidden');
}

/**
 * Renders the 5 Quick-Start Preset Pills on Screen 1.
 */
export function renderQuickPresetPills(onSelect) {
  const row = document.getElementById('quick-presets-row');
  row.innerHTML = '';

  PRESETS.filter((p) => p.quickStart).forEach((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-pill ${state.presetId === preset.id ? 'is-selected' : ''}`;
    btn.textContent = preset.shortLabel;
    btn.dataset.presetId = preset.id;
    btn.addEventListener('click', () => onSelect(preset.id));
    row.appendChild(btn);
  });
}

/**
 * Renders searchable Preset Cards inside Screen 2 (Portal Presets tab).
 */
export function renderPresetCards(filterQuery = '', onSelect) {
  const list = document.getElementById('preset-list');
  const q = filterQuery.trim().toLowerCase();
  list.innerHTML = '';

  const filtered = PRESETS.filter((p) => {
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.specsLabel.toLowerCase().includes(q) ||
      p.tags.toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    list.innerHTML = `<p class="text-secondary" style="font-size:0.85rem;padding:12px;">No presets found. Switch to <strong>Custom Size</strong> to type exact rules.</p>`;
    return;
  }

  filtered.forEach((preset) => {
    const card = document.createElement('button');
    card.type = 'button';
    const selected = state.presetId === preset.id;
    card.className = `preset-card ${selected ? 'is-selected' : ''}`;
    card.innerHTML = `
      <div class="preset-card-title">
        <span>${preset.name}</span>
        <span>${selected ? '✓' : ''}</span>
      </div>
      <div class="preset-card-specs mono">${preset.specsLabel}</div>
    `;
    card.addEventListener('click', () => onSelect(preset.id));
    list.appendChild(card);
  });
}

/**
 * Switches between Portal Presets, Custom Size, and Mobile Adjust tabs.
 */
export function setActiveEditorTab(tabName) {
  state.activeTab = tabName;
  const tabs = ['presets', 'custom', 'adjust'];
  tabs.forEach((t) => {
    const btn = document.getElementById(`tab-btn-${t}`);
    const panel = document.getElementById(t === 'adjust' ? 'panel-adjust-mobile' : `panel-${t}`);
    const active = t === tabName;
    if (btn) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    if (panel) panel.classList.toggle('hidden', !active);
  });
}

/**
 * Synchronizes all right-panel inputs and bottom summary pill with current state.
 */
export function syncControlsFromState() {
  document.getElementById('input-width').value = pxToUnit(state.widthPx, state.unit, state.dpi);
  document.getElementById('input-height').value = pxToUnit(state.heightPx, state.unit, state.dpi);
  document.getElementById('select-unit').value = state.unit;
  document.getElementById('select-dpi').value = String(state.dpi);

  // Show converted pixel hint when using cm/mm/in
  const hint = document.getElementById('unit-px-hint');
  if (state.unit !== 'px') {
    hint.textContent = `= ${state.widthPx} × ${state.heightPx} px at ${state.dpi} DPI`;
    hint.classList.remove('hidden');
  } else {
    hint.classList.add('hidden');
  }

  document.getElementById('btn-lock-ratio').classList.toggle('is-locked', state.lockRatio);
  document.getElementById('toggle-limit-kb').checked = state.limitKB;
  document.getElementById('kb-inputs-group').classList.toggle('hidden', !state.limitKB);
  document.getElementById('input-min-kb').value = state.minKB ?? '';
  document.getElementById('input-max-kb').value = state.maxKB ?? '';

  // Format pills
  document.querySelectorAll('#format-pills .seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.format === state.format);
  });

  // Background swatches
  document.querySelectorAll('#bg-swatches .bg-swatch').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.bg === state.bgColor);
  });

  // Adjust sliders
  document.getElementById('zoom-slider').value = String(state.zoom);
  document.getElementById('zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  document.getElementById('straighten-slider').value = String(state.straighten);
  document.getElementById('straighten-value').textContent = `${state.straighten}°`;
  document.getElementById('btn-toggle-guide').classList.toggle('is-active', state.showGuide);

  // Live bottom summary pill
  const fmtLabel = state.format.replace('image/', '').toUpperCase().replace('JPEG', 'JPG');
  let kbText = 'Max Quality';
  if (state.limitKB) {
    kbText = state.minKB ? `Target ${state.minKB}–${state.maxKB} KB` : `Target ≤ ${state.maxKB} KB`;
  }
  document.getElementById('live-summary-pill').textContent =
    `Output: ${state.widthPx} × ${state.heightPx} px · ${kbText} · ${fmtLabel}`;
}

/**
 * Updates Screen 4 (Compliance Preview) with latest compression result.
 */
export function renderPreviewScreen({ onAutoFixDimensions, onEnablePadding }) {
  const out = state.output;
  const fmtLabel = state.format.replace('image/', '').toUpperCase().replace('JPEG', 'JPG');

  // 1. Update 3 Compliance Pills
  const pillFmt = document.getElementById('pill-format');
  pillFmt.className = 'status-pill is-success';
  pillFmt.textContent = `✓ Format: ${fmtLabel}`;

  const pillDim = document.getElementById('pill-dimensions');
  pillDim.className = 'status-pill is-success';
  pillDim.textContent = `✓ Dimensions: ${state.widthPx} × ${state.heightPx} px`;

  const pillSize = document.getElementById('pill-filesize');
  if (out.impossibleMaxKB || (state.limitKB && state.maxKB && out.sizeKB > state.maxKB)) {
    pillSize.className = 'status-pill is-error';
    pillSize.textContent = `✕ File Size: ${out.sizeKB} KB (Limit: ${state.maxKB} KB)`;
  } else if (out.belowMinKB) {
    pillSize.className = 'status-pill is-warning';
    pillSize.textContent = `! File Size: ${out.sizeKB} KB (Below Min ${state.minKB} KB)`;
  } else {
    const rangeNote = state.limitKB
      ? state.minKB
        ? ` (Within ${state.minKB}–${state.maxKB} KB)`
        : ` (Under ${state.maxKB} KB)`
      : '';
    pillSize.className = 'status-pill is-success';
    pillSize.textContent = `✓ File Size: ${out.sizeKB} KB${rangeNote}`;
  }

  // 2. Edge-case Recovery Banner
  const edgeBanner = document.getElementById('preview-edge-banner');
  const edgeText = document.getElementById('preview-edge-text');
  const edgeBtn = document.getElementById('btn-edge-action');

  if (out.impossibleMaxKB) {
    edgeBanner.className = 'alert-banner is-warning';
    edgeText.textContent = `${state.maxKB} KB is too small for ${state.widthPx}×${state.heightPx} px without heavy blur. Lowest possible is ~${out.lowestPossibleKB} KB.`;
    edgeBtn.textContent = `Auto-adjust dimensions to fit ${state.maxKB} KB`;
    edgeBtn.onclick = onAutoFixDimensions;
    edgeBanner.classList.remove('hidden');
  } else if (out.belowMinKB && state.format === 'image/jpeg') {
    edgeBanner.className = 'alert-banner is-info';
    edgeText.textContent = `Your photo is ${out.sizeKB} KB, slightly below the ${state.minKB} KB minimum. We can safely pad metadata to pass portal checks.`;
    edgeBtn.textContent = `Pad to meet ${state.minKB} KB minimum`;
    edgeBtn.onclick = onEnablePadding;
    edgeBanner.classList.remove('hidden');
  } else {
    edgeBanner.classList.add('hidden');
  }

  // 3. Images & Metadata Labels
  document.getElementById('img-orig-preview').src = state.imageUrl;
  document.getElementById('img-out-preview').src = out.dataUrl;
  document.getElementById('split-orig-img').src = state.imageUrl;
  document.getElementById('split-out-img').src = out.dataUrl;

  document.getElementById('orig-meta-label').textContent =
    `Original · ${state.image.width}×${state.image.height} px · ${formatBytes(state.fileSizeBytes)}`;
  document.getElementById('out-meta-label').textContent =
    `Portal-Ready · ${state.widthPx}×${state.heightPx} px · ${out.sizeKB} KB`;

  // 4. Fine-Tune Strip & Download CTA
  const isLossy = state.format === 'image/jpeg' || state.format === 'image/webp';
  document.getElementById('quality-control-row').classList.toggle('hidden', !isLossy);
  document.getElementById('quality-slider').value = String(out.quality);
  document.getElementById('quality-value').textContent = `${out.quality}%`;

  const padNote = out.padded ? ' (safely padded to meet minimum KB)' : '';
  document.getElementById('auto-fit-summary').textContent = isLossy
    ? `Optimized at ${out.quality}% quality${padNote}.`
    : 'Lossless PNG output.';

  document.getElementById('btn-download-ready').textContent =
    `Download Ready Photo (${out.sizeKB} KB)`;
}

/**
 * Updates Screen 6 (Download & Success Screen).
 */
export function renderSuccessScreen() {
  const out = state.output;
  const fmtLabel = state.format.replace('image/', '').toUpperCase().replace('JPEG', 'JPG');
  const savedPct =
    state.fileSizeBytes > 0
      ? Math.max(0, Math.round((1 - out.sizeBytes / state.fileSizeBytes) * 100))
      : 0;

  document.getElementById('success-thumb').src = out.dataUrl;
  document.getElementById('input-filename').value = out.downloadName;
  document.getElementById('filename-ext').textContent = getExtensionForFormat(state.format);
  document.getElementById('success-meta-row').textContent =
    `${state.widthPx} × ${state.heightPx} px · ${out.sizeKB} KB · ${fmtLabel} · Saved ${savedPct}%`;
}

/**
 * Moves the Adjust controls bar into the Mobile Adjust Tab on small screens (<640px).
 */
export function syncResponsiveAdjustBar() {
  const bar = document.getElementById('adjust-controls-bar');
  const canvasPane = document.querySelector('.canvas-pane');
  const mobileHost = document.getElementById('panel-adjust-mobile');
  const isMobile = window.innerWidth <= 640;

  if (isMobile && bar.parentElement !== mobileHost) {
    mobileHost.appendChild(bar);
  } else if (!isMobile && bar.parentElement !== canvasPane) {
    canvasPane.appendChild(bar);
    if (state.activeTab === 'adjust') setActiveEditorTab('presets');
  }
}
