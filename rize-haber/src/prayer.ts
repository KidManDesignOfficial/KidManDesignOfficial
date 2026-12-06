/**
 * Namaz vakitleri (imsakiye): Diyanet İşleri Başkanlığı'nın Rize için yayımladığı resmî vakitler.
 *
 * Saf modüldür (React ve ağ içermez); uygulama ve testler kullanır. Ağdan okuma ve önbellek
 * `prayerData.ts` içindedir.
 *
 * Doğruluk ilkeleri:
 * - Yalnızca Diyanet'in yayımladığı vakitler gösterilir; uygulama hiçbir vakti kendisi hesaplamaz
 *   (hesaplanan vakit resmî vakitten 1–2 dakika sapabilir; oruç ve namaz için bu kabul edilemez).
 * - Tüm saat hesapları Türkiye saatine (UTC+3, yaz saati uygulaması yok) göre yapılır. Telefon başka
 *   bir saat dilimine ayarlı olsa da (ör. gurbetten bakan Rizeli) vakitler ve geri sayım doğru kalır.
 * - Kaynaktan gelen veri sıkı doğrulanır: tek bir bozuk gün bile varsa yanıtın tamamı reddedilir.
 */

export type PrayerKey = 'imsak' | 'gunes' | 'ogle' | 'ikindi' | 'aksam' | 'yatsi';
export const PRAYER_KEYS: readonly PrayerKey[] = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];
export const PRAYER_NAMES: Record<PrayerKey, string> = {
  imsak: 'İmsak',
  gunes: 'Güneş',
  ogle: 'Öğle',
  ikindi: 'İkindi',
  aksam: 'Akşam',
  yatsi: 'Yatsı',
};

export type Hijri = { day: number; month: number; year: number };

export type PrayerDay = {
  /** Türkiye tarihine göre gün (YYYY-MM-DD). */
  date: string;
  /** Gece yarısından itibaren dakika, `PRAYER_KEYS` sırasıyla (6 değer, artan). */
  times: readonly number[];
  /** Diyanet'in o güne verdiği hicri tarih. */
  hijri: Hijri;
};

/** Tarihe göre günler (gömülü, önbellek ve indirilen veri birleşimi). */
export type PrayerDays = ReadonlyMap<string, PrayerDay>;

// ——— İlçeler ———

export type PrayerDistrict = {
  /** Diyanet'in ilçe kimliği (namazvakitleri.diyanet.gov.tr/tr-TR/<kimlik>). */
  id: string;
  name: string;
  /** Diyanet sayfa adresindeki ad. */
  slug: string;
  /**
   * Diyanet'in ayrı hesaplamadığı ilçelerde vakitlerin alındığı ilçe (Derepazarı, Güneysu, Kalkandere:
   * Diyanet bu ilçeler için Rize Merkez vaktini yayımlar; kaynaklar da birebir aynı vakti verir).
   */
  timesFrom?: string;
};

/**
 * Rize'nin 12 ilçesi: merkez başta, diğerleri alfabetik. Diyanet 9'u için ayrı vakit yayımlar (resmî
 * listeyle doğrulanmıştır); Derepazarı, Güneysu ve Kalkandere'de Rize Merkez vakti geçerlidir.
 */
export const PRAYER_DISTRICTS: readonly PrayerDistrict[] = [
  { id: '9799', name: 'Rize Merkez', slug: 'rize' },
  { id: '9791', name: 'Ardeşen', slug: 'ardesen' },
  { id: '9792', name: 'Çamlıhemşin', slug: 'camlihemsin' },
  { id: '9793', name: 'Çayeli', slug: 'cayeli' },
  { id: '100108', name: 'Derepazarı', slug: 'derepazari', timesFrom: '9799' },
  { id: '9794', name: 'Fındıklı', slug: 'findikli' },
  { id: '100109', name: 'Güneysu', slug: 'guneysu', timesFrom: '9799' },
  { id: '9795', name: 'Hemşin', slug: 'hemsin' },
  { id: '9796', name: 'İkizdere', slug: 'ikizdere' },
  { id: '9797', name: 'İyidere', slug: 'iyidere' },
  { id: '100110', name: 'Kalkandere', slug: 'kalkandere', timesFrom: '9799' },
  { id: '9798', name: 'Pazar', slug: 'pazar' },
];
export const DEFAULT_PRAYER_DISTRICT = '9799';

/** Vakit verisinin okunduğu ilçe kimliği (gömülü veri, önbellek ve ağ). */
export function timesId(d: PrayerDistrict): string {
  return d.timesFrom ?? d.id;
}

export function prayerDistrict(id: string | null | undefined): PrayerDistrict {
  return PRAYER_DISTRICTS.find((d) => d.id === id) ?? PRAYER_DISTRICTS[0];
}

/** İlçenin Diyanet'teki resmî vakit sayfası. */
export function diyanetUrl(district: PrayerDistrict): string {
  const d = prayerDistrict(timesId(district));
  return `https://namazvakitleri.diyanet.gov.tr/tr-TR/${d.id}/${d.slug}-icin-namaz-vakti`;
}

// ——— Türkiye saati ve tarih ———

/** Türkiye saati UTC+3'tür (2016'dan beri yaz saati uygulaması yok). */
export const TR_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Verilen andaki Türkiye tarihi (YYYY-MM-DD). */
export function trDate(nowMs: number): string {
  return new Date(nowMs + TR_OFFSET_MS).toISOString().slice(0, 10);
}

/** Tarihe gün ekler (YYYY-MM-DD, saat diliminden bağımsız). */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * DAY_MS).toISOString().slice(0, 10);
}

/** İki tarih arasındaki gün farkı (b − a). */
export function daysBetween(a: string, b: string): number {
  const ms = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / DAY_MS);
}

/** Türkiye tarihindeki bir dakikanın gerçek anı (ms). */
export function epochOf(date: string, minute: number): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 0, minute) - TR_OFFSET_MS;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
/** Diyanet'in kendi yazımıyla hicri aylar (1 = Muharrem, 9 = Ramazan). */
export const HIJRI_MONTHS = [
  'Muharrem',
  'Safer',
  'Rebiulevvel',
  'Rebiulahir',
  'Cemaziyelevvel',
  'Cemaziyelahir',
  'Recep',
  'Şaban',
  'Ramazan',
  'Şevval',
  'Zilkade',
  'Zilhicce',
];

function weekdayIndex(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-12-03" → "3 Aralık 2026 Perşembe" */
export function formatDateLong(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y} ${WEEKDAYS[weekdayIndex(iso)]}`;
}

/** "2026-12-03" → "3 Aralık" */
export function formatDayMonth(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "2026-12-03" → "Per" */
export function weekdayShort(iso: string): string {
  return WEEKDAYS_SHORT[weekdayIndex(iso)];
}

export function isFriday(iso: string): boolean {
  return weekdayIndex(iso) === 5;
}

/** "2026-12" → "Aralık 2026" */
export function monthTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** { 24, 6, 1448 } → "24 Cemaziyelahir 1448" */
export function formatHijri(h: Hijri): string {
  return `${h.day} ${HIJRI_MONTHS[h.month - 1]} ${h.year}`;
}

/** 345 → "05:45" */
export function formatClock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Kalan süre: 4365 sn → "01:12:45" (eksi değer 0 sayılır). */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

/** Ekran okuyucu için: 4365 sn → "1 saat 12 dakika"; 50 sn → "1 dakikadan az". */
export function spokenDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  if (total === 0) return '1 dakikadan az';
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h ? `${h} saat` : '', m ? `${m} dakika` : ''].filter(Boolean).join(' ');
}

// ——— Çözümleme ve doğrulama ———

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** "05:45" ya da "0545" → 345; geçersizse null. */
export function parseClock(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = v.match(/^(\d{2}):?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * Altı vakit akla yatkın mı: hepsi gün içinde ve artan sırada; öğle 11:30–13:30 arasında.
 * Öğle denetimi, yanlış saat diliminde (ör. UTC) verilmiş bir yanıtı yakalar: Rize'de öğle her
 * zaman 12:00–12:40 civarıdır.
 */
export function validTimes(times: readonly (number | null)[]): times is readonly number[] {
  if (times.length !== 6) return false;
  for (let i = 0; i < 6; i++) {
    const t = times[i];
    if (t == null || !Number.isInteger(t) || t < 0 || t >= 1440) return false;
    if (i > 0 && t <= (times[i - 1] as number)) return false;
  }
  return (times[2] as number) >= 11 * 60 + 30 && (times[2] as number) <= 13 * 60 + 30;
}

function hijriOf(day: unknown, month: unknown, year: unknown): Hijri | null {
  const [d, m, y] = [day, month, year].map(Number);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  if (d < 1 || d > 30 || m < 1 || m > 12 || y < 1400 || y > 1600) return null;
  return { day: d, month: m, year: y };
}

/** "24.6.1448" → { 24, 6, 1448 } */
export function parseHijriCode(v: unknown): Hijri | null {
  if (typeof v !== 'string') return null;
  const m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m ? hijriOf(m[1], m[2], m[3]) : null;
}

export function hijriCode(h: Hijri): string {
  return `${h.day}.${h.month}.${h.year}`;
}

/** "0545 0716 1212 1436 1658 1823" → dakikalar; geçersizse null. */
export function parseTimesCode(v: unknown): number[] | null {
  if (typeof v !== 'string') return null;
  const parts = v.split(' ');
  if (parts.length !== 6) return null;
  const times = parts.map(parseClock);
  return validTimes(times) ? (times as number[]) : null;
}

export function timesCode(times: readonly number[]): string {
  return times.map((t) => formatClock(t).replace(':', '')).join(' ');
}

/**
 * Uygulamaya gömülü veri (`data/namaz-vakitleri.json`, `scripts/prayer-times.py` üretir).
 * Biçim bozuksa ya da ilçe yoksa boş liste döner.
 */
export function parseBundle(input: unknown, districtId: string): PrayerDay[] {
  if (!isObj(input) || input.schemaVersion !== 1 || typeof input.start !== 'string' || !ISO_DATE.test(input.start)) return [];
  const hijri = input.hijri;
  const days = isObj(input.districts) ? input.districts[districtId] : null;
  if (!Array.isArray(hijri) || !Array.isArray(days) || hijri.length !== days.length) return [];
  const out: PrayerDay[] = [];
  for (let i = 0; i < days.length; i++) {
    const times = parseTimesCode(days[i]);
    const h = parseHijriCode(hijri[i]);
    if (!times || !h) return [];
    out.push({ date: addDays(input.start, i), times, hijri: h });
  }
  return out;
}

/**
 * ezanvakti.imsakiyem.com yanıtı (`/api/prayer-times/<ilçe>/range`). Yanıt başka bir ilçeye aitse
 * ya da tek bir gün bile bozuksa `null`.
 */
export function parseImsakiyem(input: unknown, districtId: string): PrayerDay[] | null {
  if (!isObj(input) || input.success !== true || !Array.isArray(input.data) || input.data.length === 0) return null;
  const out: PrayerDay[] = [];
  for (const x of input.data) {
    if (!isObj(x) || typeof x.date !== 'string' || !isObj(x.times) || !isObj(x.hijri_date)) return null;
    const owner = isObj(x.district_id) ? x.district_id._id : x.district_id;
    if (String(owner) !== districtId) return null;
    const date = x.date.slice(0, 10);
    if (!ISO_DATE.test(date)) return null;
    const t = x.times;
    const times = PRAYER_KEYS.map((k) => parseClock(t[k]));
    const h = hijriOf(x.hijri_date.day, x.hijri_date.month, x.hijri_date.year);
    if (!validTimes(times) || !h) return null;
    out.push({ date, times, hijri: h });
  }
  return out;
}

const EMUSHAF_KEYS = ['Imsak', 'Gunes', 'Ogle', 'Ikindi', 'Aksam', 'Yatsi'] as const;

/** ezanvakti.emushaf.net yanıtı (`/vakitler/<ilçe>`, ~30 gün). Bozuksa `null`. */
export function parseEmushaf(input: unknown): PrayerDay[] | null {
  if (!Array.isArray(input) || input.length === 0) return null;
  const out: PrayerDay[] = [];
  for (const x of input) {
    if (!isObj(x) || typeof x.MiladiTarihKisa !== 'string') return null;
    // Türkiye saatiyle verilmemiş bir yanıtı (başka ülke/dilim) kabul etme.
    if (x.GreenwichOrtalamaZamani != null && Number(x.GreenwichOrtalamaZamani) !== 3) return null;
    const m = x.MiladiTarihKisa.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (!m) return null;
    const times = EMUSHAF_KEYS.map((k) => parseClock(x[k]));
    const h = parseHijriCode(x.HicriTarihKisa);
    if (!validTimes(times) || !h) return null;
    out.push({ date: `${m[3]}-${m[2]}-${m[1]}`, times, hijri: h });
  }
  return out;
}

/** Günleri tarihe göre birleştirir; aynı gün birden çok listede varsa sonraki liste geçerlidir. */
export function mergeDays(...lists: readonly (readonly PrayerDay[] | null | undefined)[]): Map<string, PrayerDay> {
  const map = new Map<string, PrayerDay>();
  for (const list of lists) for (const d of list ?? []) map.set(d.date, d);
  return map;
}

/** Önbellek kaydı (AsyncStorage): yer kazanmak için sıkıştırılmış. */
export type StoredPrayerDays = { v: 1; district: string; savedAt: number; days: [string, string, string][] };

export function serializeDays(district: string, days: readonly PrayerDay[], savedAt: number): StoredPrayerDays {
  return { v: 1, district, savedAt, days: days.map((d) => [d.date, timesCode(d.times), hijriCode(d.hijri)]) };
}

/** Önbellek kaydını okur; başka ilçeye aitse ya da bozuksa `null`. */
export function deserializeDays(input: unknown, district: string): { savedAt: number; days: PrayerDay[] } | null {
  if (!isObj(input) || input.v !== 1 || input.district !== district || typeof input.savedAt !== 'number') return null;
  if (!Array.isArray(input.days)) return null;
  const days: PrayerDay[] = [];
  for (const row of input.days) {
    if (!Array.isArray(row) || typeof row[0] !== 'string' || !ISO_DATE.test(row[0])) return null;
    const times = parseTimesCode(row[1]);
    const h = parseHijriCode(row[2]);
    if (!times || !h) return null;
    days.push({ date: row[0], times, hijri: h });
  }
  return { savedAt: input.savedAt, days };
}

// ——— Sorgular ———

export type PrayerMoment = { key: PrayerKey; date: string; /** Gerçek an (ms). */ at: number };

/** Bir günün altı vakti, gerçek anlarıyla. */
export function momentsOf(day: PrayerDay | undefined): PrayerMoment[] {
  if (!day) return [];
  return PRAYER_KEYS.map((key, i) => ({ key, date: day.date, at: epochOf(day.date, day.times[i]) }));
}

export type PrayerState = {
  /** Bugünün (Türkiye tarihi) vakitleri; veri yoksa null. */
  today: PrayerDay | null;
  /** İçinde bulunulan vakit (imsakten önce: dünün yatsısı). */
  current: PrayerMoment | null;
  /** Sıradaki vakit (yatsıdan sonra: yarının imsakı). */
  next: PrayerMoment | null;
};

export function prayerState(days: PrayerDays, nowMs: number): PrayerState {
  const today = trDate(nowMs);
  const list = [
    ...momentsOf(days.get(addDays(today, -1))),
    ...momentsOf(days.get(today)),
    ...momentsOf(days.get(addDays(today, 1))),
  ];
  let current: PrayerMoment | null = null;
  let next: PrayerMoment | null = null;
  for (const m of list) {
    if (m.at <= nowMs) current = m;
    else {
      next = m;
      break;
    }
  }
  // Arada gün eksikse (veri boşluğu) "içinde bulunulan vakit" uydurulmaz.
  if (current && next && next.at - current.at > 20 * 60 * 60 * 1000) current = null;
  return { today: days.get(today) ?? null, current, next };
}

export function isRamadan(day: PrayerDay | null | undefined): boolean {
  return day?.hijri.month === 9;
}

/** Geri sayımın başlığı: "Öğle vaktine kalan"; Ramazan'da "İftara kalan" / "İmsaka (sahurun sonuna) kalan". */
export function countdownLabel(next: PrayerMoment, days: PrayerDays): string {
  const fasting = isRamadan(days.get(next.date));
  if (fasting && next.key === 'aksam') return 'İftara kalan';
  if (fasting && next.key === 'imsak') return 'Sahurun bitmesine (imsak) kalan';
  if (next.key === 'gunes') return 'Güneşin doğmasına kalan';
  return `${PRAYER_NAMES[next.key]} vaktine kalan`;
}

/** Günün dinî özelliği (Ramazan günü, bayram, arefe); yoksa null. */
export function occasionOf(days: PrayerDays, date: string): string | null {
  const d = days.get(date);
  if (!d) return null;
  const { day, month } = d.hijri;
  const tomorrow = days.get(addDays(date, 1));
  if (month === 9) {
    const eve = tomorrow?.hijri.month === 10 && tomorrow.hijri.day === 1;
    return `Ramazan’ın ${day}. günü${eve ? ' · Arefe' : ''}`;
  }
  if (month === 10 && day <= 3) return `Ramazan Bayramı ${day}. gün`;
  if (month === 12 && day === 9) return 'Kurban Bayramı arefesi';
  if (month === 12 && day >= 10 && day <= 13) return `Kurban Bayramı ${day - 9}. gün`;
  return null;
}

/** Ramazan'ın günleri (1 Ramazan'dan başlayarak, veri olduğu kadar; en çok 30). */
export function ramadanDays(days: PrayerDays, start: string): PrayerDay[] {
  const out: PrayerDay[] = [];
  for (let i = 0; i < 30; i++) {
    const d = days.get(addDays(start, i));
    if (!d || d.hijri.month !== 9) break;
    out.push(d);
  }
  return out;
}

export type RamadanInfo =
  | { phase: 'during'; day: number; start: string; days: PrayerDay[] }
  | { phase: 'upcoming'; daysLeft: number; start: string; days: PrayerDay[] };

/** Bugün Ramazan'daysa ya da Ramazan'a `horizon` günden az kaldıysa bilgisi; yoksa null. */
export function ramadanInfo(days: PrayerDays, today: string, horizon = 120): RamadanInfo | null {
  const t = days.get(today);
  if (t && t.hijri.month === 9) {
    const start = addDays(today, -(t.hijri.day - 1));
    return { phase: 'during', day: t.hijri.day, start, days: ramadanDays(days, start) };
  }
  for (let i = 1; i <= horizon; i++) {
    const date = addDays(today, i);
    const d = days.get(date);
    if (d && d.hijri.month === 9 && d.hijri.day === 1) return { phase: 'upcoming', daysLeft: i, start: date, days: ramadanDays(days, date) };
  }
  return null;
}

/** Verisi olan aylar ("YYYY-MM"), eskiden yeniye. */
export function monthKeys(days: PrayerDays): string[] {
  return [...new Set([...days.keys()].map((d) => d.slice(0, 7)))].sort();
}

/** Bir ayın verisi olan günleri, tarih sırasıyla. */
export function monthDays(days: PrayerDays, ym: string): PrayerDay[] {
  return [...days.values()].filter((d) => d.date.startsWith(`${ym}-`)).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** `from` tarihinden başlayan `count` günün hepsinin verisi var mı? */
export function covers(days: PrayerDays, from: string, count: number): boolean {
  for (let i = 0; i < count; i++) if (!days.has(addDays(from, i))) return false;
  return true;
}

// ——— Güncelleme kuralları ———

/** Son indirmeden bu kadar sonra yeniden denetlenir (Diyanet nadiren düzeltme yayımlar). */
export const REFRESH_AFTER_MS = 30 * DAY_MS;
/** Dünden itibaren bu kadar günün verisi elde olmalı (ay tablosu ve yaklaşan Ramazan için). */
export const AHEAD_DAYS = 46;

/** İndirme gerekli mi: önümüzdeki günlerde boşluk var ya da son indirme eski (veya hiç yok). */
export function shouldRefresh(days: PrayerDays, today: string, savedAt: number | null, nowMs: number): boolean {
  if (!covers(days, addDays(today, -1), AHEAD_DAYS)) return true;
  return savedAt == null || nowMs - savedAt > REFRESH_AFTER_MS || savedAt > nowMs;
}

/** İndirilecek aralık: bu ayın başından ~5 ay sonrasına (ay tablosu + yaklaşan Ramazan). */
export function fetchWindow(today: string): { start: string; end: string } {
  return { start: `${today.slice(0, 7)}-01`, end: addDays(today, 150) };
}

/** Önbellekte tutulacak günler: geçen ayın başından itibaren (eski günler yer kaplamasın). */
export function pruneDays(days: Iterable<PrayerDay>, today: string): PrayerDay[] {
  const [y, m] = today.split('-').map(Number);
  const from = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
  return [...days].filter((d) => d.date >= from).sort((a, b) => (a.date < b.date ? -1 : 1));
}
