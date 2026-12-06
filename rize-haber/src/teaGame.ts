/**
 * "Çay Hasadı" mini oyunu: kurallar ve durum (saf modül; React içermez, testler doğrudan okur).
 *
 * Teraslı bir yamaçta sıra sıra çay çalıları vardır. Her çalının üstündeki filiz zamanla büyür:
 *   - genç  (büyüme < READY):           kesilirse boşa gider (ürün yok, filiz baştan büyür)
 *   - taze  (READY ≤ büyüme < COARSE):  en değerli ürün; tam olgunlukta en çok kilo
 *   - kaba  (büyüme ≥ COARSE):          sürgün kabalaşmış; az kilo verir
 * Oyuncu parmağını sürükler; parmağın izi bir çalının filiz bölgesinden geçerse çalı kesilir.
 * Tek sürüşte birden çok taze çalı kesmek ürüne ek verir (seri).
 *
 * Bütün ölçüler pikseldir; bahçe, oyun alanının boyutuna göre kurulur.
 */

export const ROUND_SECONDS = 60;
/** Bu büyümeden itibaren filiz tazedir. */
export const READY = 0.6;
/** Bu büyümeden itibaren filiz kabalaşır. */
export const COARSE = 1.45;
/** Büyüme bu değerde durur. */
const MAX_GROWTH = 2;
/** Saniyede büyüme (çalının kendi hızıyla çarpılır). */
const GROWTH_PER_SEC = 0.2;
/** Taze filizin en çok verdiği ürün (kg). */
const FRESH_KG = 0.5;
const COARSE_KG = 0.15;
/** Aynı sürüşte kesilen her ek taze çalı için ürün artışı. */
const STREAK_STEP = 0.1;
const STREAK_MAX = 0.5;

export type Bush = {
  id: number;
  /** Çalının alt ortası değil, gövdesinin merkezi. */
  x: number;
  y: number;
  /** Yarı genişlik. */
  r: number;
  growth: number;
  /** Büyüme hızı çarpanı (0.8–1.25): her çalı aynı anda olgunlaşmasın. */
  speed: number;
  /** Sıra (0 en arkada, en üstte). Uzaktaki sıralar biraz daha küçük çizilir. */
  row: number;
};

export type Stage = 'young' | 'fresh' | 'coarse';

export function stageOf(growth: number): Stage {
  return growth < READY ? 'young' : growth < COARSE ? 'fresh' : 'coarse';
}

/** Tekrarlanabilir rastgele sayı (testler ve aynı bahçe için). */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x100000000;
  };
}

/**
 * Oyun alanına teraslı bahçe kurar: `rows` sıra, sıralar dönüşümlü kaydırılmış. Çalılar alanın içinde
 * kalır ve üst üste binmez. Üstte puan şeridine (`top`) yer bırakılır.
 */
export function makeGarden(width: number, height: number, seed = 1, { rows = 5, top = 0 } = {}): Bush[] {
  const rand = rng(seed);
  const out: Bush[] = [];
  const usable = height - top;
  const rowGap = usable / (rows + 0.4);
  for (let row = 0; row < rows; row++) {
    const scale = 0.82 + (0.18 * row) / Math.max(1, rows - 1);
    const r = Math.min(46, Math.max(26, width / 9)) * scale;
    const count = Math.max(2, Math.floor((width - 16) / (r * 2 + 14)));
    const slot = (width - 16) / count;
    const shift = row % 2 ? slot * 0.25 : -slot * 0.25;
    const y = top + rowGap * (row + 0.85);
    for (let i = 0; i < count; i++) {
      const x = Math.min(width - r - 4, Math.max(r + 4, 8 + slot * (i + 0.5) + shift));
      out.push({ id: out.length, x, y, r, row, growth: 0.25 + rand() * 0.9, speed: 0.8 + rand() * 0.45 });
    }
  }
  return out;
}

/** Filizlerin büyümesi (`dt` saniye). */
export function grow(bushes: readonly Bush[], dt: number): Bush[] {
  if (dt <= 0) return bushes as Bush[];
  return bushes.map((b) => ({ ...b, growth: Math.min(MAX_GROWTH, b.growth + GROWTH_PER_SEC * b.speed * dt) }));
}

/** Filiz bölgesi: çalının üst kısmında, gövdeden biraz dar bir daire. */
export function cutZone(b: Pick<Bush, 'x' | 'y' | 'r'>): { cx: number; cy: number; radius: number } {
  return { cx: b.x, cy: b.y - b.r * 0.35, radius: b.r * 0.85 };
}

type Point = { x: number; y: number };

/** Noktanın [a, b] doğru parçasına uzaklığı. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Bir kesimin ürünü (kg). Taze filizde tam olgunluğa (1.0) yaklaştıkça artar. */
export function yieldOf(growth: number): number {
  const stage = stageOf(growth);
  if (stage === 'young') return 0;
  if (stage === 'coarse') return COARSE_KG;
  const peak = 1 - Math.min(1, Math.abs(growth - 1) / 0.6) * 0.35;
  return FRESH_KG * peak;
}

export type Cut = { id: number; x: number; y: number; stage: Stage; kg: number };

/** Bir sürüş (parmak basılıyken). Aynı sürüşte bir çalı bir kez kesilir. */
export type Stroke = { cut: Set<number>; fresh: number };

export function newStroke(): Stroke {
  return { cut: new Set(), fresh: 0 };
}

/**
 * Parmağın `a` → `b` hareketiyle kesilen çalılar. Kesilen çalının filizi baştan büyür.
 * Seri: aynı sürüşte kesilen her ek taze çalı ürünü %10 artırır (en çok %50).
 */
export function cutAlong(bushes: readonly Bush[], a: Point, b: Point, stroke: Stroke): { bushes: Bush[]; cuts: Cut[] } {
  const cuts: Cut[] = [];
  const next = bushes.map((bush) => {
    if (stroke.cut.has(bush.id)) return bush;
    const z = cutZone(bush);
    if (distanceToSegment({ x: z.cx, y: z.cy }, a, b) > z.radius) return bush;
    stroke.cut.add(bush.id);
    const stage = stageOf(bush.growth);
    let kg = yieldOf(bush.growth);
    if (stage === 'fresh') {
      kg *= 1 + Math.min(STREAK_MAX, stroke.fresh * STREAK_STEP);
      stroke.fresh++;
    }
    cuts.push({ id: bush.id, x: z.cx, y: z.cy, stage, kg });
    return { ...bush, growth: 0 };
  });
  return { bushes: cuts.length ? next : (bushes as Bush[]), cuts };
}

export type Tally = { kg: number; fresh: number; coarse: number; early: number; bestStreak: number };

export const EMPTY_TALLY: Tally = { kg: 0, fresh: 0, coarse: 0, early: 0, bestStreak: 0 };

export function addCuts(t: Tally, cuts: readonly Cut[], stroke: Stroke): Tally {
  if (!cuts.length) return t;
  let { kg, fresh, coarse, early } = t;
  for (const c of cuts) {
    kg += c.kg;
    if (c.stage === 'fresh') fresh++;
    else if (c.stage === 'coarse') coarse++;
    else early++;
  }
  return { kg, fresh, coarse, early, bestStreak: Math.max(t.bestStreak, stroke.fresh) };
}

/** Oyun sonu yorumu (kısa, tek cümle). */
export function verdict(t: Tally): string {
  if (t.kg <= 0) return 'Filizler büyüsün, sonra kes: açık yeşil uçlar hazır demek.';
  const total = t.fresh + t.coarse + t.early;
  if (t.early > t.fresh) return 'Biraz aceleci davrandın: genç filizi kesince ürün boşa gidiyor.';
  if (t.coarse > t.fresh) return 'Filizler kabalaşmış: açık yeşile dönünce hemen kes.';
  if (t.fresh / total >= 0.8 && t.kg >= 12) return 'Usta işi! Hep taze filiz, tam vaktinde.';
  return 'Güzel hasat! Taze filizi zamanında kesmek kiloyu artırır.';
}

/** Kayıtlı en iyi skoru güvenle okur. */
export function sanitizeBest(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 10_000 ? raw : 0;
}
