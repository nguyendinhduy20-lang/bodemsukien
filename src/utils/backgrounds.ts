import type { EventBackgroundPreset } from '../types/countdown';

export interface BackgroundPresetOption {
  id: Exclude<EventBackgroundPreset, '' | 'custom'>;
  label: string;
  src: string;
  fallbackGradient: string;
}

export const BACKGROUND_PRESETS: BackgroundPresetOption[] = [
  {
    id: 'architectural',
    label: 'Kiến trúc sáng',
    src: '/src/assets/images/bg_concrete_light_1798079604612.jpg',
    fallbackGradient: 'linear-gradient(135deg, #404040 0%, #171717 100%)',
  },
  {
    id: 'horizon',
    label: 'Sương sớm',
    src: '/src/assets/images/bg_mist_horizon_1798079605065.jpg',
    fallbackGradient: 'linear-gradient(135deg, #334155 0%, #0f172a 100%)',
  },
  {
    id: 'botanical',
    label: 'Bóng lá',
    src: '/src/assets/images/bg_botanical_shadow_1798079604849.jpg',
    fallbackGradient: 'linear-gradient(135deg, #44403c 0%, #1c1917 100%)',
  },
  {
    id: 'nocturne',
    label: 'Đêm tĩnh',
    src: '/src/assets/images/bg_night_architecture_1798079605586.jpg',
    fallbackGradient: 'linear-gradient(135deg, #262626 0%, #0a0a0a 100%)',
  },
];

export const VALID_BACKGROUND_PRESETS: ReadonlySet<EventBackgroundPreset> = new Set([
  '',
  'architectural',
  'horizon',
  'botanical',
  'nocturne',
  'custom',
]);

export function sanitizeBackgroundPreset(value: unknown): EventBackgroundPreset {
  if (typeof value === 'string' && VALID_BACKGROUND_PRESETS.has(value as EventBackgroundPreset)) {
    return value as EventBackgroundPreset;
  }
  return '';
}

export function resolveEventBackground(
  preset: EventBackgroundPreset,
  eventId: string,
  customBackgrounds: Record<string, string>
): { src: string; label: string; fallbackGradient: string } | null {
  if (!preset) return null;
  if (preset === 'custom') {
    const dataUrl = customBackgrounds[eventId];
    if (!dataUrl) return null;
    return {
      src: dataUrl,
      label: 'Ảnh nền tùy chỉnh',
      fallbackGradient: 'linear-gradient(135deg, #262626 0%, #0a0a0a 100%)',
    };
  }
  const found = BACKGROUND_PRESETS.find((item) => item.id === preset);
  if (!found) return null;
  return {
    src: found.src,
    label: found.label,
    fallbackGradient: found.fallbackGradient,
  };
}

/**
 * Resizes and compresses a user-selected image file to a lightweight JPEG Data URL
 * stored strictly in browser localStorage (never as a base64 blob in Firestore).
 */
export function compressImageFileToDataUrl(
  file: File,
  maxWidth = 960,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Hình ảnh không hợp lệ.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Không thể xử lý hình ảnh trên trình duyệt này.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
