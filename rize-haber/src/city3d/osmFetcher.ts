/**
 * 3B Rize — şehir verisinin yüklenmesi (önbellek + yedek).
 *
 * Veri hattı: `scripts/rize-city-data.py` OSM'yi (önce Overpass API, ulaşılamazsa resmî OSM API) ve AWS Terrain
 * Tiles'ı BİR KEZ indirir, ham yanıtları `.cache/rize-sehir/` altında saklar ve sıkıştırılmış
 * `data/rize-sehir-3b.json` dosyasını üretir. Uygulama Overpass'a hiç istek atmaz (hız sınırı ve sunucu yükü yok).
 *
 * Uygulamada öncelik sırası (çay fiyatı verisindeki düzenin aynısı):
 *   1. Uygulamaya gömülü kopya (her zaman var; internetsiz de açılır),
 *   2. Cihazda saklanan son indirilen kopya,
 *   3. Depodaki güncel `data/rize-sehir-3b.json` (veri betiği yeniden çalıştırılıp varsayılan dala birleştirilince
 *      kullanıcılar yeni APK kurmadan güncel haritayı alır).
 * En yeni (`generated`) ve doğrulamadan geçen kopya kullanılır.
 */
import bundledJson from '../../data/rize-sehir-3b.json';
import { requestJson } from '../net';
import { loadCachedCityData, saveCachedCityData } from '../storage';
import { newerCityData, parseCityData, type CityData } from './cityData';

export type { CityData };

export const CITY_DATA_URL =
  'https://raw.githubusercontent.com/KidManDesignOfficial/KidManDesignOfficial/HEAD/rize-haber/data/rize-sehir-3b.json';

export const BUNDLED_CITY_DATA = parseCityData(bundledJson) as CityData;

/** Gömülü ve önbellekteki veriden en yenisi (ağ beklemeden). */
export async function loadLocalCityData(): Promise<CityData> {
  try {
    return newerCityData(BUNDLED_CITY_DATA, parseCityData(await loadCachedCityData())) ?? BUNDLED_CITY_DATA;
  } catch {
    return BUNDLED_CITY_DATA;
  }
}

/** Depodaki güncel veriyi indirir; gömülüden yeniyse saklar. Geçersizse veya ulaşılamazsa `null`. */
export async function fetchRemoteCityData(signal?: AbortSignal): Promise<CityData | null> {
  try {
    const data = parseCityData(await requestJson(CITY_DATA_URL, { signal, headers: { 'Cache-Control': 'no-cache' } }));
    if (data && data.generated > BUNDLED_CITY_DATA.generated) await saveCachedCityData(data);
    return data;
  } catch {
    return null;
  }
}
