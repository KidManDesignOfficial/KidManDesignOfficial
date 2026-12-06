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

export type Tally = {
  /** Sepetteki net kilo (işçi yevmiyeleri düşülmüş). */
  kg: number;
  fresh: number;
  coarse: number;
  early: number;
  bestStreak: number;
  /** Alınan işçi sayısı. */
  workers: number;
  /** İşçilerin topladığı kilo. */
  crewKg: number;
  /** Yevmiye olarak sepetten düşülen kilo. */
  wages: number;
};

export const EMPTY_TALLY: Tally = { kg: 0, fresh: 0, coarse: 0, early: 0, bestStreak: 0, workers: 0, crewKg: 0, wages: 0 };

/** Oyuncunun kendi kesimleri. */
export function addCuts(t: Tally, cuts: readonly Cut[], stroke: Stroke): Tally {
  if (!cuts.length) return t;
  let { kg, fresh, coarse, early } = t;
  for (const c of cuts) {
    kg += c.kg;
    if (c.stage === 'fresh') fresh++;
    else if (c.stage === 'coarse') coarse++;
    else early++;
  }
  return { ...t, kg, fresh, coarse, early, bestStreak: Math.max(t.bestStreak, stroke.fresh) };
}

// ——— İşçiler ———
//
// Sepette yeterli kilo birikince işçi alınır; yevmiyesi peşin olarak sepetten düşer. İşçi en yakın
// olgun filize yürür, makasla keser ve ürünün bir kısmını sepete katar (işçi eli oyuncu kadar özenli
// değildir, seri de yapmaz). Erken alınan işçi kendini çıkarır; son saniyelerde almak zarardır.

export const MAX_WORKERS = 3;
/** İşçinin kestiği filizden sepete giren pay. */
export const WORKER_SHARE = 0.7;
/** Kesim süresi (saniye). */
export const WORKER_CUT_SECONDS = 0.7;
/** İşçi taze filizi bu büyümeye ulaşınca hedefler (tam olgunluğa yakın). */
const WORKER_PICK = 0.75;
const WAGES = [1.5, 3, 5] as const;

/** `hired` işçi alınmışken bir sonrakinin yevmiyesi (kg); en çoğa ulaşıldıysa null. */
export function hireCost(hired: number): number | null {
  return hired >= 0 && hired < MAX_WORKERS ? WAGES[hired] : null;
}

export type WorkerMode = 'wait' | 'walk' | 'cut';

export type Worker = {
  id: number;
  /** Ayakların bulunduğu nokta. */
  x: number;
  y: number;
  target: number | null;
  mode: WorkerMode;
  /** Kesimde kalan süre. */
  timer: number;
  /** Baktığı yön: 1 sağ, -1 sol. */
  facing: 1 | -1;
};

/** Yeni işçi bahçenin altından girer; işçiler yan yana dağılır. */
export function spawnWorker(id: number, width: number, height: number): Worker {
  const x = width * (0.3 + 0.2 * (id % 3));
  return { id, x, y: height - 8, target: null, mode: 'wait', timer: 0, facing: id % 2 ? -1 : 1 };
}

/** Yürüme hızı (piksel/saniye): geniş ekranda orantılı. */
export function workerSpeed(width: number): number {
  return Math.max(90, width * 0.28);
}

/** İşçinin çalının önünde durduğu nokta (gelen taraftan). */
export function workerSpot(b: Pick<Bush, 'x' | 'y' | 'r'>, fromX: number): Point {
  return { x: b.x + (fromX < b.x ? -1 : 1) * b.r * 0.6, y: b.y + b.r * 0.55 };
}

/**
 * İşçi bu çalıyı hedefleyebilir mi? (uzaklığa eklenen ceza ya da null) `eta`: varıp kesmeyi bitirene
 * kadar geçecek süre. Filiz o anda hâlâ taze olacaksa hedeflenir; yolda kabalaşacak filize gidilmez.
 * Bahçede uygun taze filiz yoksa kabalaşmış filizi temizler.
 */
function pickPenalty(b: Bush, eta: number): number | null {
  const stage = stageOf(b.growth);
  if (stage === 'coarse') return 10_000;
  if (stage !== 'fresh' || b.growth < WORKER_PICK) return null;
  return b.growth + GROWTH_PER_SEC * b.speed * eta < COARSE ? 0 : null;
}

/**
 * İşçileri `dt` saniye ilerletir: hedef seçer, yürür, keser. Aynı çalıyı iki işçi hedeflemez; oyuncu
 * hedefteki filizi önce keserse işçi yeni hedef seçer. Kesilen çalı baştan büyür.
 */
export function stepWorkers(
  workers: readonly Worker[],
  bushes: readonly Bush[],
  dt: number,
  speed: number,
): { workers: Worker[]; bushes: Bush[]; cuts: Cut[] } {
  if (!workers.length || dt <= 0) return { workers: workers as Worker[], bushes: bushes as Bush[], cuts: [] };
  let field = bushes as Bush[];
  const cuts: Cut[] = [];
  const byId = (id: number | null) => (id === null ? undefined : field.find((b) => b.id === id));
  const taken = new Set<number>();
  for (const w of workers) if (w.target !== null) taken.add(w.target);

  const next = workers.map((w0) => {
    let w = { ...w0 };
    const t = byId(w.target);
    // Hedef kaybolduysa (oyuncu kesti ya da bahçe yenilendi) yeniden seç.
    if (w.target !== null && (!t || stageOf(t.growth) === 'young')) {
      taken.delete(w.target);
      w = { ...w, target: null, mode: 'wait', timer: 0 };
    }
    if (w.target === null) {
      let best: Bush | null = null;
      let bestCost = Infinity;
      for (const b of field) {
        if (taken.has(b.id)) continue;
        const s = workerSpot(b, w.x);
        const dist = Math.hypot(s.x - w.x, s.y - w.y);
        const penalty = pickPenalty(b, dist / speed + WORKER_CUT_SECONDS);
        if (penalty === null) continue;
        const cost = dist + penalty;
        if (cost < bestCost) {
          bestCost = cost;
          best = b;
        }
      }
      if (!best) return w;
      taken.add(best.id);
      w = { ...w, target: best.id, mode: 'walk' };
    }
    const bush = byId(w.target)!;
    if (w.mode === 'walk') {
      const spot = workerSpot(bush, w.x);
      const dx = spot.x - w.x;
      const dy = spot.y - w.y;
      const dist = Math.hypot(dx, dy);
      const step = speed * dt;
      if (Math.abs(dx) > 0.5) w.facing = dx > 0 ? 1 : -1;
      if (dist <= step) {
        w = { ...w, x: spot.x, y: spot.y, mode: 'cut', timer: WORKER_CUT_SECONDS, facing: bush.x >= spot.x ? 1 : -1 };
      } else {
        w.x += (dx / dist) * step;
        w.y += (dy / dist) * step;
      }
      return w;
    }
    // Kesim
    w.timer -= dt;
    if (w.timer > 0) return w;
    const stage = stageOf(bush.growth);
    const z = cutZone(bush);
    cuts.push({ id: bush.id, x: z.cx, y: z.cy, stage, kg: yieldOf(bush.growth) * WORKER_SHARE });
    field = field.map((b) => (b.id === bush.id ? { ...b, growth: 0 } : b));
    taken.delete(bush.id);
    return { ...w, target: null, mode: 'wait' as const, timer: 0 };
  });
  return { workers: next, bushes: field, cuts };
}

/** İşçi kesimlerini sepete ekler (oyuncunun taze/kaba sayılarına karışmaz). */
export function addCrewCuts(t: Tally, cuts: readonly Cut[]): Tally {
  if (!cuts.length) return t;
  const kg = cuts.reduce((s, c) => s + c.kg, 0);
  return { ...t, kg: t.kg + kg, crewKg: t.crewKg + kg };
}

/** İşçi alır: yevmiye sepetten düşer. Yeterli kilo yoksa ya da en çoğa ulaşıldıysa null. */
export function hire(t: Tally): Tally | null {
  const cost = hireCost(t.workers);
  if (cost === null || t.kg + 1e-9 < cost) return null;
  return { ...t, kg: Math.max(0, t.kg - cost), wages: t.wages + cost, workers: t.workers + 1 };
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
