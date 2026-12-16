export const accents = {
  original: { name: '原有外观', light: '#F39C12', dark: '#FAFAF9' },
  bay: { name: '海湾蓝', light: '#205BBD', dark: '#85B9FF' },
  jade: { name: '松石青', light: '#006F64', dark: '#66DDC6' },
  iris: { name: '鸢尾紫', light: '#6844BD', dark: '#BFA6FF' },
  rose: { name: '玫瑰粉', light: '#B12D62', dark: '#FF96BB' },
  slate: { name: '石墨灰', light: '#465268', dark: '#B6C3D8' },
} as const;

export type Accent = keyof typeof accents;
const key = 'openfox:ui-accent';
const eventName = 'openfox:accent-changed';

export function currentAccent(): Accent {
  const value = typeof document !== 'undefined' && document.documentElement.dataset.openfoxAccent;
  return value && Object.prototype.hasOwnProperty.call(accents, value) ? value as Accent : 'original';
}

export function subscribeAccent(update: () => void) {
  window.addEventListener(eventName, update);
  return () => window.removeEventListener(eventName, update);
}

function applyAccent(value: string | null) {
  const root = document.documentElement;
  if (value && value !== 'original' && Object.prototype.hasOwnProperty.call(accents, value)) {
    const preset = accents[value as Accent];
    root.style.setProperty('--fox-light', preset.light);
    root.style.setProperty('--fox-dark', preset.dark);
    root.dataset.openfoxAccent = value;
  } else {
    delete root.dataset.openfoxAccent;
    root.style.removeProperty('--fox-light');
    root.style.removeProperty('--fox-dark');
  }
  window.dispatchEvent(new Event(eventName));
}

export function restoreAccent() {
  let value = null;
  try { value = localStorage.getItem(key); } catch { /* Storage may be blocked. */ }
  applyAccent(value);
}

export function chooseAccent(value: Accent) {
  applyAccent(value);
  try {
    if (value === 'original') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
