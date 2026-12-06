/**
 * 3B Rize — şehir verisinin biçimi ve doğrulaması (saf; testlerde Node'da çalışır).
 * Biçimin ayrıntısı: `scripts/rize-city-data.py` başındaki açıklama.
 */
export type CityData = {
  v: 1;
  generated: string;
  origin: [number, number];
  bbox: [number, number, number, number];
  size: [number, number];
  sources: { osm: string; dem: string };
  stats: { buildings: number; levelsKnown: number; roads: number; areas: number; seaArea: number };
  roadClasses: string[];
  areaKinds: string[];
  dem: { nx: number; ny: number; cell: number; data: string };
  b: (number | string)[][];
  r: number[][];
  sea: number[][];
  a: number[][];
  p: (string | number)[][];
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumArr = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Şehir verisini doğrular; biçim bozuksa `null` (bozuk veri sahneyi asla kırmaz). */
export function parseCityData(input: unknown): CityData | null {
  if (!isObj(input) || input.v !== 1) return null;
  if (typeof input.generated !== 'string' || !ISO_DATE.test(input.generated)) return null;
  if (!isNumArr(input.origin, 2) || !isNumArr(input.bbox, 4) || !isNumArr(input.size, 2)) return null;
  const dem = input.dem;
  if (!isObj(dem) || typeof dem.nx !== 'number' || typeof dem.ny !== 'number' || typeof dem.cell !== 'number' || typeof dem.data !== 'string') return null;
  if (dem.nx < 2 || dem.ny < 2 || dem.nx * dem.ny > 2_000_000) return null;
  // base64: 2 bayt / hücre.
  if (Math.floor((dem.data.replace(/=+$/, '').length * 3) / 4) !== dem.nx * dem.ny * 2) return null;
  for (const k of ['b', 'r', 'sea', 'a', 'p', 'roadClasses', 'areaKinds'] as const) if (!Array.isArray(input[k])) return null;
  const roadClasses = input.roadClasses as unknown[];
  const areaKinds = input.areaKinds as unknown[];
  if (!roadClasses.every((c) => typeof c === 'string') || !areaKinds.every((c) => typeof c === 'string')) return null;
  const b = input.b as unknown[];
  if (b.length === 0) return null;
  for (const rec of b) {
    if (!Array.isArray(rec) || rec.length < 10 || (rec.length - 4) % 2 !== 0) return null;
    if (typeof rec[0] !== 'number' || typeof rec[1] !== 'string' || typeof rec[2] !== 'number' || rec[2] < 1 || rec[2] > 200) return null;
  }
  for (const rec of input.r as unknown[]) {
    if (!Array.isArray(rec) || rec.length < 8 || rec.length % 2 !== 0 || typeof rec[0] !== 'number' || rec[0] < 0 || rec[0] >= roadClasses.length) return null;
  }
  if (!isObj(input.stats) || !isObj(input.sources)) return null;
  return input as unknown as CityData;
}

export function newerCityData(a: CityData | null, b: CityData | null): CityData | null {
  if (!a) return b;
  if (!b) return a;
  return b.generated > a.generated ? b : a;
}
