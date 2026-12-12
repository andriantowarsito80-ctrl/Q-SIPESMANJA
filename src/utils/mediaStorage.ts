import type { MediaConfig } from '../types';

export const DEFAULT_LOGO_URL =
  '/assets/aistudio/WhatsApp_Image_2026-12-12_at_16.41.00_b02a7f98.jpeg';
export const DEFAULT_BG_URL = '/src/assets/images/sman1_majalaya_campus_1796469246891.jpg';
export const DEFAULT_LOGIN_IMG_URL =
  '/assets/aistudio/Rapat_Tim_di_Ruang_Kelas_Hijau__1___1__cf68abfc.png';
export const OPENING_VIDEO_URL =
  '/assets/aistudio/WhatsApp_Video_2026-12-12_at_16.41.00_3d6e29f1.mp4';

const LOGO_STORAGE_KEY = 'sman1mjl_custom_logo_v1';
const BG_STORAGE_KEY = 'sman1mjl_custom_bg_v1';
const LOGIN_IMG_STORAGE_KEY = 'sman1mjl_custom_login_img_v1';
const OPENING_ENABLED_KEY = 'qsipesmanja_opening_enabled_v1';

export function loadMediaConfig(): MediaConfig {
  try {
    const customLogo = localStorage.getItem(LOGO_STORAGE_KEY);
    const customBg = localStorage.getItem(BG_STORAGE_KEY);
    const customLoginImg = localStorage.getItem(LOGIN_IMG_STORAGE_KEY);
    return {
      logoDataUrl: customLogo || DEFAULT_LOGO_URL,
      backgroundDataUrl: customBg || DEFAULT_BG_URL,
      loginImageDataUrl: customLoginImg || DEFAULT_LOGIN_IMG_URL,
      isCustomLogo: Boolean(customLogo),
      isCustomBackground: Boolean(customBg),
      isCustomLoginImage: Boolean(customLoginImg),
    };
  } catch {
    return {
      logoDataUrl: DEFAULT_LOGO_URL,
      backgroundDataUrl: DEFAULT_BG_URL,
      loginImageDataUrl: DEFAULT_LOGIN_IMG_URL,
      isCustomLogo: false,
      isCustomBackground: false,
      isCustomLoginImage: false,
    };
  }
}

export function compressImageFile(
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality = 0.8,
  options?: { preserveTransparency?: boolean; maxDataUrlChars?: number }
): Promise<string> {
  const preserveTransparency = options?.preserveTransparency ?? false;
  const maxDataUrlChars = options?.maxDataUrlChars ?? 1_200_000; // ~900KB binary safe for localStorage

  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar (PNG, JPG, atau WEBP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat diproses.'));
      img.onload = () => {
        const render = (scale: number, q: number, mime: 'image/png' | 'image/jpeg') => {
          const baseRatio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
          const ratio = baseRatio * scale;
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas tidak tersedia.');
          }
          if (mime === 'image/jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
          }
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL(mime, q);
        };

        try {
          // Keep PNG only for small transparent logos; backgrounds/login photos always use JPEG
          if (preserveTransparency && file.type === 'image/png') {
            const pngUrl = render(1, 1, 'image/png');
            if (pngUrl.length <= maxDataUrlChars) {
              resolve(pngUrl);
              return;
            }
          }

          // Adaptive JPEG compression so large PNG/JPG files always fit safely in localStorage
          const attempts: [number, number][] = [
            [1, quality],
            [1, Math.min(quality, 0.68)],
            [0.8, 0.62],
            [0.65, 0.55],
            [0.5, 0.5],
          ];
          let best = '';
          for (const [scale, q] of attempts) {
            best = render(scale, q, 'image/jpeg');
            if (best.length <= maxDataUrlChars) {
              resolve(best);
              return;
            }
          }
          resolve(best);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Gagal mengompresi gambar.'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function safeLocalSet(key: string, value: string, label: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    throw new Error(
      `Gagal menyimpan ${label}: kapasitas penyimpanan browser penuh. Gunakan gambar dengan resolusi lebih kecil.`
    );
  }
}

export function saveCustomLogo(dataUrl: string): MediaConfig {
  safeLocalSet(LOGO_STORAGE_KEY, dataUrl, 'logo sekolah');
  return loadMediaConfig();
}

export function resetCustomLogo(): MediaConfig {
  localStorage.removeItem(LOGO_STORAGE_KEY);
  return loadMediaConfig();
}

export function saveCustomBackground(dataUrl: string): MediaConfig {
  safeLocalSet(BG_STORAGE_KEY, dataUrl, 'background aplikasi');
  return loadMediaConfig();
}

export function resetCustomBackground(): MediaConfig {
  localStorage.removeItem(BG_STORAGE_KEY);
  return loadMediaConfig();
}

export function saveCustomLoginImage(dataUrl: string): MediaConfig {
  safeLocalSet(LOGIN_IMG_STORAGE_KEY, dataUrl, 'gambar halaman login');
  return loadMediaConfig();
}

export function resetCustomLoginImage(): MediaConfig {
  localStorage.removeItem(LOGIN_IMG_STORAGE_KEY);
  return loadMediaConfig();
}

export function loadOpeningEnabled(): boolean {
  try {
    const raw = localStorage.getItem(OPENING_ENABLED_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveOpeningEnabled(enabled: boolean): boolean {
  try {
    localStorage.setItem(OPENING_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage restriction
  }
  return enabled;
}

