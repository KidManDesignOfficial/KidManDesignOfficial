/**
 * Telefonda kalıcı veri: favoriler, ayarlar, bildirim için görülmüş haberler.
 * Okuma/yazma hataları uygulamayı çökertmez; varsayılan değer döner.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { NewsItem } from './rss';
import type { Settings } from './theme';

const KEYS = {
  favorites: 'rizehaber:favorites:v1',
  notificationsEnabled: 'rizehaber:notificationsEnabled:v1',
  seenIds: 'rizehaber:seenIds:v1',
  settings: 'rizehaber:settings:v1',
  teaData: 'rizehaber:teaData:v1',
  placeList: 'rizehaber:placeList:v1',
  /** İlçe kimliği sona eklenir: her ilçenin indirilen vakitleri ayrı saklanır. */
  prayerDays: 'rizehaber:prayerDays:v1:',
} as const;

type StoredNewsItem = Omit<NewsItem, 'publishedAt'> & { publishedAt: string | null };

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Depolama doluysa veya erişilemiyorsa sessizce geç; uygulama çalışmaya devam eder.
  }
}

export async function loadFavorites(): Promise<NewsItem[]> {
  const stored = await readJson<StoredNewsItem[]>(KEYS.favorites, []);
  return stored.map((item) => ({
    ...item,
    publishedAt: item.publishedAt ? new Date(item.publishedAt) : null,
  }));
}

export function saveFavorites(items: NewsItem[]): Promise<void> {
  const stored: StoredNewsItem[] = items.map((item) => ({
    ...item,
    publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
  }));
  return writeJson(KEYS.favorites, stored);
}

export function loadNotificationsEnabled(): Promise<boolean> {
  return readJson(KEYS.notificationsEnabled, false);
}

export function saveNotificationsEnabled(enabled: boolean): Promise<void> {
  return writeJson(KEYS.notificationsEnabled, enabled);
}

/** `null` → henüz hiç kontrol yapılmadı. */
export function loadSeenIds(): Promise<string[] | null> {
  return readJson<string[] | null>(KEYS.seenIds, null);
}

export function saveSeenIds(ids: string[]): Promise<void> {
  return writeJson(KEYS.seenIds, ids);
}

export async function clearSeenIds(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEYS.seenIds);
  } catch {
    // yok say
  }
}

const LEGACY_RAIN_SOUND_KEY = 'rizehaber:rainSound:v1';

export async function loadSettings(): Promise<Partial<Settings>> {
  const stored = await readJson<Partial<Settings>>(KEYS.settings, {});
  // 1.11 öncesi yağmur sesi tercihi ayrı anahtarda tutuluyordu; ayarlara taşınır.
  if (stored && typeof stored === 'object' && stored.rainSound === undefined) {
    try {
      const legacy = await AsyncStorage.getItem(LEGACY_RAIN_SOUND_KEY);
      if (legacy != null) return { ...stored, rainSound: legacy === '1' };
    } catch {
      // yok say
    }
  }
  return stored;
}

export function saveSettings(settings: Settings): Promise<void> {
  return writeJson(KEYS.settings, settings);
}

/** Son başarılı indirilen çay verisi (çevrimdışı açılışlar için). */
export function loadCachedTeaData(): Promise<unknown> {
  return readJson<unknown>(KEYS.teaData, null);
}

export function saveCachedTeaData(data: unknown): Promise<void> {
  return writeJson(KEYS.teaData, data);
}

/** "Gitmek istediklerim" listesindeki yerlerin kimlikleri. */
export async function loadPlaceList(): Promise<string[]> {
  const ids = await readJson<unknown>(KEYS.placeList, []);
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

export function savePlaceList(ids: string[]): Promise<void> {
  return writeJson(KEYS.placeList, ids);
}

/** Bir ilçenin son indirilen namaz vakitleri (çevrimdışı açılışlar için; `prayer.ts` biçimi). */
export function loadCachedPrayerDays(district: string): Promise<unknown> {
  return readJson<unknown>(KEYS.prayerDays + district, null);
}

export function saveCachedPrayerDays(district: string, data: unknown): Promise<void> {
  return writeJson(KEYS.prayerDays + district, data);
}

const PRAYER_ALERTS_KEY = 'rizehaber:prayerAlerts:v1';

/** Vakit bildirimi ayarları (ham; `prayerAlerts.ts` → `sanitizeAlertSettings` ile okunur). */
const TEA_GAME_BEST_KEY = 'rizehaber:teaGameBest:v1';

/** Çay Hasadı oyununun en iyi skoru (kg; doğrulaması `harvest/harvestPage.ts` → sanitizeBest). */
export function loadTeaGameBest(): Promise<unknown> {
  return readJson<unknown>(TEA_GAME_BEST_KEY, 0);
}

export function saveTeaGameBest(kg: number): Promise<void> {
  return writeJson(TEA_GAME_BEST_KEY, kg);
}

const CAFE_GAME_KEY = 'rizehaber:cafeGame:v1';

/** "Çay Bahçem" kafe oyununun kaydı (ham; doğrulaması oyun sayfasında `CafeEngine.sanitize`). */
export function loadCafeGame(): Promise<unknown> {
  return readJson<unknown>(CAFE_GAME_KEY, null);
}

export function saveCafeGame(value: unknown): Promise<void> {
  return writeJson(CAFE_GAME_KEY, value);
}

export function loadPrayerAlertSettings(): Promise<unknown> {
  return readJson<unknown>(PRAYER_ALERTS_KEY, null);
}

export function savePrayerAlertSettings(value: unknown): Promise<void> {
  return writeJson(PRAYER_ALERTS_KEY, value);
}

const CITY3D_DATA_KEY = 'rizehaber:city3dData:v1';

/** 3B Rize şehir verisinin son indirilen kopyası (ham; doğrulaması `src/city3d/osmFetcher.ts`). */
export function loadCachedCityData(): Promise<unknown> {
  return readJson<unknown>(CITY3D_DATA_KEY, null);
}

export function saveCachedCityData(data: unknown): Promise<void> {
  return writeJson(CITY3D_DATA_KEY, data);
}
