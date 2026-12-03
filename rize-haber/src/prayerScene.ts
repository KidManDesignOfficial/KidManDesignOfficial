/**
 * İmsakiye sekmesinin sahnesi: "vakit göğü". Gökyüzü içinde bulunulan vakte göre değişir
 * (seher, sabah, öğle, ikindi, akşam, gece); önde Kaçkar sırtları ve kıyıda bir cami silueti durur.
 * Sahur ve iftar saatlerinde (seher, akşam, gece) caminin pencereleri yanar.
 *
 * Saf modüldür (React içermez); sahneler `components/Backdrop.tsx` katmanlarıyla çizilir ve
 * testlerde okunurluk kurallarıyla denetlenir (beyaz yazı, koyu çerçeve).
 */
import type { BackdropScene, Effect } from './backdrops.ts';
import type { PrayerKey } from './prayer.ts';

export type SkyPhase = 'seher' | 'sabah' | 'ogle' | 'ikindi' | 'aksam' | 'gece';
export const SKY_PHASES: readonly SkyPhase[] = ['seher', 'sabah', 'ogle', 'ikindi', 'aksam', 'gece'];

/** İçinde bulunulan vakitten gökyüzü: imsak → seher, güneş → sabah, … yatsı → gece. */
export function phaseOf(key: PrayerKey): SkyPhase {
  switch (key) {
    case 'imsak':
      return 'seher';
    case 'gunes':
      return 'sabah';
    case 'ogle':
      return 'ogle';
    case 'ikindi':
      return 'ikindi';
    case 'aksam':
      return 'aksam';
    case 'yatsi':
      return 'gece';
  }
}

/**
 * Vakit verisi yokken (ilk karede, Ayarlar önizlemesinde) Türkiye saatine göre kaba gökyüzü.
 * Rize'de yıl boyunca vakitlerin düştüğü saatlerin ortalamasıdır; yalnızca görünüm içindir.
 */
export function clockPhase(nowMs: number): SkyPhase {
  const d = new Date(nowMs + 3 * 60 * 60 * 1000);
  const h = d.getUTCHours() + d.getUTCMinutes() / 60;
  if (h < 5) return 'gece';
  if (h < 6.5) return 'seher';
  if (h < 12.25) return 'sabah';
  if (h < 15) return 'ogle';
  if (h < 17.5) return 'ikindi';
  if (h < 19) return 'aksam';
  return 'gece';
}

/**
 * Güneşin ve hilalin dikey yeri (sahne yüksekliğine oranla). Üstteki ilçe çipleri ~0.02–0.08
 * aralığındadır; vakit kartı ~0.09'dan başlar.
 */
export const BODY_BAND = { min: 0.12, max: 0.22 } as const;

/** Cami penceresi ve kandil ışığı. */
export const LAMP = '#F5C86A';

/** Sahnenin ön planı: uzakta karlı Kaçkarlar, yakında sırt, kıyıda cami ve zemin. */
function ground(far: string, near: string, mosque: string, lit: boolean): Effect[] {
  return [
    { type: 'ridge', color: far, base: 0.47, snow: true, peaks: [[0.06, 0.11, 0.5], [0.34, 0.18, 0.62], [0.64, 0.13, 0.52], [0.95, 0.16, 0.56]] },
    { type: 'fog', y: 0.4, count: 2, alpha: 0.05 },
    { type: 'ridge', color: near, base: 0.56, peaks: [[-0.04, 0.07, 0.5], [0.3, 0.05, 0.46], [0.6, 0.08, 0.56], [0.92, 0.06, 0.5]] },
    { type: 'mosque', x: 0.7, base: 0.6, size: 0.11, color: mosque, window: lit ? LAMP : undefined },
    { type: 'ridge', color: mosque, base: 0.6, fill: true, peaks: [[0.15, 0.015, 0.6], [0.5, 0.01, 0.5], [0.88, 0.02, 0.6]] },
  ];
}

/**
 * Her vaktin göğü. Renkler beyaz yazının okunacağı kadar koyudur (test/prayer-scene.test.ts).
 * Güneş ve hilal, ekran en üstteyken koyu vakit kartının arkasında durur (`BODY_BAND`): ilçe
 * çiplerinin ya da başlıkların ardına düşmez. Güneş çekirdeği yarı saydamdır; içerik kayarken
 * cam kartların ardından geçtiğinde rakamları soldurmaz.
 */
export const PRAYER_SKY: Record<SkyPhase, BackdropScene> = {
  seher: {
    sky: ['#0B1030', '#24264F', '#4A3B66'],
    stops: [0, 0.36, 0.58],
    chrome: { header: '#0B1030', footer: '#0A0A18' },
    veil: 0.28,
    effects: [
      { type: 'stars', count: 28, bottom: 0.3 },
      // Sabah yıldızı (Zühre) ve ufuktaki şafak tülü.
      { type: 'glow', x: 0.22, y: 0.16, size: 70, rgb: '255,240,220' },
      { type: 'band', colors: ['rgba(255,170,140,0)', 'rgba(255,170,140,0.18)', 'rgba(255,210,170,0.12)', 'rgba(255,170,140,0)'], y: 0.4, height: 0.1, angle: 0 },
      ...ground('#2C2B4C', '#1A1932', '#0C0C1E', true),
    ],
  },
  sabah: {
    sky: ['#0E2E57', '#1E5486', '#3A78A8'],
    stops: [0, 0.38, 0.6],
    chrome: { header: '#0E2E57', footer: '#0A1A28' },
    veil: 0.3,
    effects: [
      { type: 'glow', x: 0.14, y: 0.16, size: 220, rgb: '255,214,150', core: 'rgba(255,227,168,0.62)' },
      ...ground('#2D5878', '#1B3C55', '#0B1C2C', false),
    ],
  },
  ogle: {
    sky: ['#0A3566', '#17548F', '#2E6EA6'],
    stops: [0, 0.38, 0.6],
    chrome: { header: '#0A3566', footer: '#0A1C2C' },
    veil: 0.32,
    effects: [
      { type: 'glow', x: 0.86, y: 0.15, size: 260, rgb: '255,241,201', core: 'rgba(255,241,201,0.62)' },
      ...ground('#2A5A80', '#1A3D5A', '#0B1D2E', false),
    ],
  },
  ikindi: {
    sky: ['#18304F', '#3B4F6E', '#7A6A5E'],
    stops: [0, 0.34, 0.58],
    chrome: { header: '#18304F', footer: '#10161F' },
    veil: 0.3,
    effects: [
      { type: 'glow', x: 0.86, y: 0.17, size: 240, rgb: '255,190,110', core: 'rgba(255,208,138,0.62)' },
      ...ground('#3A4560', '#262D42', '#121826', false),
    ],
  },
  aksam: {
    sky: ['#120C2A', '#3A1E48', '#7A3446'],
    stops: [0, 0.32, 0.56],
    chrome: { header: '#120C2A', footer: '#0E0A16' },
    veil: 0.28,
    effects: [
      { type: 'stars', count: 12, bottom: 0.2 },
      // Batmış güneşin ufukta bıraktığı kızıllık.
      { type: 'glow', x: 0.32, y: 0.5, size: 320, rgb: '255,120,80' },
      ...ground('#2E2140', '#1D1529', '#0D0A16', true),
    ],
  },
  gece: {
    sky: ['#040A1C', '#0B1836', '#172A4F'],
    stops: [0, 0.4, 0.6],
    chrome: { header: '#040A1C', footer: '#070D1A' },
    veil: 0.3,
    effects: [
      { type: 'stars', count: 60, bottom: 0.46 },
      { type: 'crescent', x: 0.84, y: 0.16, size: 40, color: '#F4EBC8', rgb: '230,225,200' },
      ...ground('#1A2B4A', '#101D35', '#081022', true),
    ],
  },
};

/**
 * Cam yüzeyler ve yazı tonları (İmsakiye ekranı). Kartlar diğer sekmelerden koyu camdır: sahne
 * sabit durur, içerik üstünden kayar; tablo rakamları güneşin ya da hilalin önünden geçerken de
 * okunaklı kalmalı.
 */
export const PRAYER_GLASS = {
  surface: 'rgba(6,12,30,0.58)',
  surfaceStrong: 'rgba(255,255,255,0.16)',
  border: 'rgba(255,255,255,0.17)',
  divider: 'rgba(255,255,255,0.11)',
  text: '#FFFFFF',
  soft: 'rgba(255,255,255,0.76)',
  faint: 'rgba(255,255,255,0.55)',
  /** Kandil altını: sıradaki vakit, bugün, seçili ilçe. */
  accent: '#F2C46B',
  /** Geçmiş vakitlerin sönük yazısı. */
  past: 'rgba(255,255,255,0.45)',
} as const;
