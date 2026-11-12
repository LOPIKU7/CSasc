const KEY = 'duelo.settings.v1';

export const DEFAULTS = {
  name: '',
  sens: 2.5,
  zoomSens: 1.0,
  fov: 74,
  volume: 0.7,
  quality: 'medium',
  chColor: '#3cff6e',
  chSize: 6,
  chGap: 3,
  chDot: false,
  raw: true,
  invert: false,
  showFps: false,
};

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento */ }
}
