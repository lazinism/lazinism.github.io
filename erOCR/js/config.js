const STORAGE_KEY = 'erOCR_settings_v2';
const HISTORY_KEY = 'erOCR_history_v1';

/**
 * Default settings tuned for Eternal Return player card captures
 * (bottom-right white nickname bar above the team color stripe).
 */
export const DEFAULT_SETTINGS = {
  globalLang: 'kor+eng+jpn+chi_sim',
  autoRun: true,
  autoSplitFullscreen: true,
  roiWidth: 54,        // % of image width from right
  roiHeight: 24,       // % of image height from bottom
  roiRightMargin: 3,   // % excluded from right edge
  roiBottomMargin: 8,  // % excluded from bottom edge (keeps y/g/j/p/q descenders intact)
  whiteThreshold: 165, // 0~255 luminance cutoff for white text
  maxSaturation: 28,   // 0~100% max saturation to exclude colored UI bars
  scaleFactor: 4       // upscaling multiplier before OCR
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}
