/**
 * Shared File Utilities
 * Pure helpers used across Photo Size Prepper, ID Card Combiner, Signature Cleaner, etc.
 */

export const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_RECOMMENDED_BYTES = 25 * 1024 * 1024; // 25 MB

/**
 * Validates whether a File is a supported browser image format.
 */
export function validateImageFile(file) {
  if (!file) {
    return { valid: false, error: 'No file was selected.' };
  }
  if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: "This file format isn't supported yet. Please upload a JPG, PNG, or WEBP photo.",
    };
  }
  const warning =
    file.size > MAX_RECOMMENDED_BYTES
      ? 'Large photo detected (>25 MB). Local processing may take a few seconds on mobile.'
      : null;

  return { valid: true, warning };
}

/**
 * Formats bytes into a clean human-readable KB or MB string.
 */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Triggers a clean browser download for a Blob.
 */
export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Strips file extension safely so users can rename the base filename without breaking the format.
 */
export function stripExtension(filename = 'photo') {
  return filename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
}
