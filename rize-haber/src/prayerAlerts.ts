/**
 * Vakit bildirimleri (ezan vakti girince sesli bildirim): ayarlar, bildirim metinleri ve zamanlama planı.
 *
 * Saf modüldür (React ve Expo içermez); testler doğrudan okur. Telefona kurma işi
 * `prayerNotifications.ts` içindedir.
 *
 * İlkeler:
 * - Bildirim anı Diyanet'in resmî vaktidir (`prayer.ts`); uygulama vakit hesaplamaz.
 * - Bildirimler önümüzdeki `ALERT_HORIZON_DAYS` gün için telefona kurulur; uygulama her açıldığında
 *   ve arka plan görevi çalıştığında pencere ileri kaydırılır. Telefon günlerce açılmasa da çalar.
 * - Kimlik; ilçeyi, günü, vakti, saati, sesi ve zamanlama türünü içerir. Bunlardan biri değişince
 *   (ilçe seçimi, güncellenen vakit, ses tercihi, alarm izni) eski bildirim silinip yenisi kurulur;
 *   değişmeyenlere dokunulmaz.
 */
import {
  PRAYER_KEYS,
  addDays,
  epochOf,
  formatClock,
  isFriday,
  isRamadan,
  type PrayerDay,
  type PrayerDays,
  type PrayerDistrict,
  type PrayerKey,
} from './prayer.ts';

/**
 * `tini`: uygulamanın kendi kısa vakit tınısı; `ezan`: geliştiricinin sağladığı kısa ezan kaydı
 * (`assets/sounds/ezan_sesi.wav`); `sistem`: telefonun bildirim sesi.
 */
export type AlertSound = 'tini' | 'ezan' | 'sistem';
export const ALERT_SOUNDS: readonly AlertSound[] = ['tini', 'ezan', 'sistem'];
export const ALERT_SOUND_LABELS: Record<AlertSound, string> = { tini: 'Vakit tınısı', ezan: 'Ezan sesi', sistem: 'Telefonun sesi' };

export type PrayerAlertSettings = {
  enabled: boolean;
  /** Bildirim gelecek vakitler (`PRAYER_KEYS` sırasıyla). */
  keys: PrayerKey[];
  sound: AlertSound;
};

/** Varsayılan: beş vakit namaz. Güneş bir namaz vakti değildir (sabah namazının çıkışı), kapalı gelir. */
export const DEFAULT_ALERT_SETTINGS: PrayerAlertSettings = {
  enabled: false,
  keys: ['imsak', 'ogle', 'ikindi', 'aksam', 'yatsi'],
  sound: 'tini',
};

/** Saklanan (ya da bozuk) değerden geçerli ayar. */
export function sanitizeAlertSettings(raw: unknown): PrayerAlertSettings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const keys = Array.isArray(r.keys) ? PRAYER_KEYS.filter((k) => (r.keys as unknown[]).includes(k)) : DEFAULT_ALERT_SETTINGS.keys;
  return {
    enabled: r.enabled === true,
    keys,
    sound: ALERT_SOUNDS.includes(r.sound as AlertSound) ? (r.sound as AlertSound) : DEFAULT_ALERT_SETTINGS.sound,
  };
}

/** Bir vakti listeye ekler ya da çıkarır; sıra her zaman `PRAYER_KEYS` sırasıdır. */
export function toggleAlertKey(keys: readonly PrayerKey[], key: PrayerKey): PrayerKey[] {
  const on = keys.includes(key);
  return PRAYER_KEYS.filter((k) => (k === key ? !on : keys.includes(k)));
}

// ——— Android kanalları ———

/** Kanal sesi Android'de sonradan değiştirilemez: her ses için ayrı kanal vardır. */
export const ALERT_CHANNELS: Record<AlertSound, string> = {
  tini: 'namaz-vakti-tini',
  ezan: 'namaz-vakti-ezan',
  sistem: 'namaz-vakti-sistem',
};
/** `assets/sounds/` altındaki dosyalar; derlemede `res/raw` içine kopyalanır (app.json → expo-notifications → sounds). */
export const TINI_FILE = 'vakit_tinisi.wav';
export const EZAN_FILE = 'ezan_sesi.wav';
/** Bildirimde çalınacak ses: uygulamanın dosyası ya da telefonun varsayılanı. */
export function alertSoundFile(sound: AlertSound): string {
  return sound === 'tini' ? TINI_FILE : sound === 'ezan' ? EZAN_FILE : 'default';
}

// ——— Metinler ———

/** Vaktin bildirim metni. Ramazan'da imsak "sahurun sonu", akşam "iftar"; cuma günü öğle "cuma vakti". */
export function alertText(key: PrayerKey, day: PrayerDay, district: Pick<PrayerDistrict, 'name'>): { title: string; body: string } {
  const at = `${district.name} · ${formatClock(day.times[PRAYER_KEYS.indexOf(key)])}`;
  const fasting = isRamadan(day);
  switch (key) {
    case 'imsak':
      return fasting
        ? { title: 'İmsak vakti · sahur sona erdi', body: `Hayırlı oruçlar. Sabah namazının vakti girdi. ${at}` }
        : { title: 'İmsak vakti', body: `Sabah namazının vakti girdi. ${at}` };
    case 'gunes':
      return { title: 'Güneş doğdu', body: `Sabah namazının vakti çıktı. ${at}` };
    case 'ogle':
      return isFriday(day.date)
        ? { title: 'Cuma vakti', body: `Hayırlı cumalar. Öğle (cuma) namazının vakti girdi. ${at}` }
        : { title: 'Öğle vakti', body: `Öğle namazının vakti girdi. ${at}` };
    case 'ikindi':
      return { title: 'İkindi vakti', body: `İkindi namazının vakti girdi. ${at}` };
    case 'aksam':
      return fasting
        ? { title: 'İftar vakti', body: `Hayırlı iftarlar. Akşam namazının vakti girdi. ${at}` }
        : { title: 'Akşam vakti', body: `Akşam namazının vakti girdi. ${at}` };
    case 'yatsi':
      return { title: 'Yatsı vakti', body: `Yatsı namazının vakti girdi. ${at}` };
  }
}

// ——— Plan ———

/** Bildirimlerin kurulduğu ileri pencere (gün). 14 gün × 6 vakit = en çok 84 alarm (Android sınırı 500). */
export const ALERT_HORIZON_DAYS = 14;
/** Tüm vakit bildirimi kimlikleri bu önekle başlar (eski sürümlerinkiler dahil). */
export const ALERT_PREFIX = 'namaz-';
const ID_VERSION = 'v1';

export type PlannedAlert = {
  id: string;
  key: PrayerKey;
  date: string;
  /** Gerçek an (ms). */
  at: number;
  title: string;
  body: string;
  channelId: string;
  sound: AlertSound;
};

export type PlanOptions = {
  /** Alarm tam dakikasında mı kuruluyor (Android "Alarmlar ve hatırlatıcılar" izni)? Kimliğe girer. */
  exact: boolean;
  horizonDays?: number;
  /** En fazla bildirim sayısı (iOS'ta bekleyen bildirim sınırı 64'tür). */
  max?: number;
};

export function alertId(district: string, date: string, key: PrayerKey, minute: number, sound: AlertSound, exact: boolean): string {
  return `${ALERT_PREFIX}${ID_VERSION}-${district}-${date}-${key}-${formatClock(minute).replace(':', '')}-${sound}-${exact ? 'e' : 'y'}`;
}

/**
 * Şu andan sonraki vakitler için kurulacak bildirimler, zamana göre sıralı. Ayar kapalıysa ya da
 * vakit seçilmemişse boştur. Verisi olmayan günler atlanır (vakit uydurulmaz).
 */
export function planAlerts(
  days: PrayerDays,
  settings: PrayerAlertSettings,
  district: Pick<PrayerDistrict, 'id' | 'name'>,
  nowMs: number,
  today: string,
  { exact, horizonDays = ALERT_HORIZON_DAYS, max = Infinity }: PlanOptions,
): PlannedAlert[] {
  if (!settings.enabled || settings.keys.length === 0) return [];
  const out: PlannedAlert[] = [];
  for (let i = 0; i <= horizonDays && out.length < max; i++) {
    const day = days.get(addDays(today, i));
    if (!day) continue;
    for (const key of PRAYER_KEYS) {
      if (!settings.keys.includes(key)) continue;
      const minute = day.times[PRAYER_KEYS.indexOf(key)];
      const at = epochOf(day.date, minute);
      if (at <= nowMs) continue;
      out.push({
        id: alertId(district.id, day.date, key, minute, settings.sound, exact),
        key,
        date: day.date,
        at,
        ...alertText(key, day, district),
        channelId: ALERT_CHANNELS[settings.sound],
        sound: settings.sound,
      });
      if (out.length >= max) break;
    }
  }
  return out;
}

/** Telefonda kurulu vakit bildirimleriyle plan arasındaki fark: silinecekler ve eklenecekler. */
export function diffAlerts(scheduledIds: readonly string[], planned: readonly PlannedAlert[]): { cancel: string[]; add: PlannedAlert[] } {
  const want = new Set(planned.map((p) => p.id));
  const have = new Set(scheduledIds.filter((id) => id.startsWith(ALERT_PREFIX)));
  return {
    cancel: [...have].filter((id) => !want.has(id)),
    add: planned.filter((p) => !have.has(p.id)),
  };
}

/** Bildirim verisi: dokununca İmsakiye sekmesi açılır; ön planda da sesli gösterilir. */
export const ALERT_DATA_KIND = 'prayer-alert';
