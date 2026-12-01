/** Renk paletleri ve yazı ölçekleri (React'ten bağımsız; Node ile test edilir). */
import { cachedMonoTint, sceneTone, uiTone, type MonoTint } from './mono.ts';

export type AccentId = 'cay' | 'deniz' | 'kackar' | 'bordo' | 'gurgen' | 'firtina' | 'grafit';
export type TextSize = 'normal' | 'large' | 'xlarge';

/** Rize'den esinlenen vurgu renkleri. `light`/`dark`: açık ve koyu temadaki ana renk. */
export const ACCENTS: Record<AccentId, { name: string; short: string; light: string; dark: string }> = {
  cay: { name: 'Çay Yeşili', short: 'Çay', light: '#1B6B3A', dark: '#4CAF73' },
  deniz: { name: 'Karadeniz Mavisi', short: 'Karadeniz', light: '#0B5C7A', dark: '#4FB3D9' },
  kackar: { name: 'Kaçkar Laciverti', short: 'Kaçkar', light: '#25336B', dark: '#8C9EEB' },
  bordo: { name: 'Rize Bezi Bordosu', short: 'Rize Bezi', light: '#8A1E2D', dark: '#E07A86' },
  gurgen: { name: 'Gürgen Kahvesi', short: 'Gürgen', light: '#6B4423', dark: '#C9976B' },
  firtina: { name: 'Fırtına Deresi', short: 'Fırtına', light: '#0E6B66', dark: '#4DC2B8' },
  /** Nötr gri: "Tek renk" düzeniyle birlikte uygulama tamamen siyah-beyaz olur. */
  grafit: { name: 'Grafit', short: 'Grafit', light: '#36393C', dark: '#B9BDC1' },
};

export const TEXT_SCALES: Record<TextSize, { name: string; scale: number }> = {
  normal: { name: 'Normal', scale: 1 },
  large: { name: 'Büyük', scale: 1.15 },
  xlarge: { name: 'Çok büyük', scale: 1.3 },
};

export type Colors = {
  primary: string; // vurgu rengi (metin, simge, seçili öğe)
  onPrimary: string; // vurgu zemininde metin
  header: string; // üst çubuk ve dolu kartların zemini
  primarySoft: string; // vurgunun çok açık tonu (seçili satır, basılı durum)
  background: string;
  card: string;
  text: string;
  textMuted: string;
  border: string;
  error: string;
  isDark: boolean;
  /** "Tek renk" düzeni açıksa seçilen rengin tonlama ayarları; kapalıysa null. */
  mono: MonoTint | null;
};

/**
 * Arayüz vurgusunu (kulüp yeşili, altın sarısı, sahne bağlantı rengi…) etkin renk düzenine uyarlar:
 * "Tek renk" kapalıyken rengi olduğu gibi, açıkken seçilen rengin tonunda döndürür.
 */
export function tint(colors: Pick<Colors, 'mono'>, color: string): string {
  return colors.mono ? uiTone(colors.mono, color) : color;
}

/** Sahne rengini (üst başlık / alt sekme çubuğu) sahne filtresiyle aynı tona çevirir. */
export function sceneTint(colors: Pick<Colors, 'mono'>, color: string): string {
  return colors.mono ? sceneTone(colors.mono, color) : color;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** İki rengi `t` oranında karıştırır (0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

type Surface = { background: string; card: string; text: string; textMuted: string; border: string; error: string };

/** Zemin, kart, metin ve çizgi tonları (açık ve koyu görünüm); vurgu renginden bağımsızdır. */
const SURFACES: { light: Surface; dark: Surface } = {
  light: { background: '#F4F6F5', card: '#FFFFFF', text: '#16201A', textMuted: '#5E6B63', border: '#DCE3DE', error: '#B3261E' },
  dark: { background: '#0F1311', card: '#1A201C', text: '#E8EDEA', textMuted: '#9AA79F', border: '#2C3530', error: '#FF8A80' },
};

export function buildColors(accent: AccentId, isDark: boolean, monochrome = false): Colors {
  const a = ACCENTS[accent] ?? ACCENTS.cay;
  const mono = monochrome ? cachedMonoTint(a.light) : null;
  if (isDark) {
    const primary = a.dark;
    return {
      ...SURFACES.dark,
      primary,
      onPrimary: '#FFFFFF',
      header: mix(a.light, '#000000', 0.35),
      primarySoft: mix(primary, '#121614', 0.82),
      isDark,
      mono,
    };
  }
  const primary = a.light;
  return {
    ...SURFACES.light,
    primary,
    onPrimary: '#FFFFFF',
    header: primary,
    primarySoft: mix(primary, SURFACES.light.card, 0.88),
    isDark,
    mono,
  };
}
