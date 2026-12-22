export const FRAME_MS_60 = 1000 / 60;

export const getCappedDpr = (): number =>
  typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);

let cachedGrainUrl: string | null = null;

/** Generate a tiny 128x128 monochrome PNG noise texture once, reusing the data URL everywhere. */
export const getPaperGrainDataUrl = (): string => {
  if (cachedGrainUrl !== null) return cachedGrainUrl;
  if (typeof document === 'undefined') return '';
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) {
    c.width = 0;
    c.height = 0;
    cachedGrainUrl = '';
    return '';
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.floor(Math.random() * 256);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  cachedGrainUrl = c.toDataURL('image/png');
  c.width = 0;
  c.height = 0;
  return cachedGrainUrl;
};

export const fmtUsd = (val: number, decimals = 0): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);

export const fmtNum = (val: number): string => new Intl.NumberFormat('en-US').format(val);

export const utcNow = (): string => {
  const d = new Date();
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

export const readStorage = (key: string, fallback: string): string => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
};

export const writeStorage = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
};
