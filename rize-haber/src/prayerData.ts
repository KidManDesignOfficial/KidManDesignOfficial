/**
 * Namaz vakitlerini yükler: uygulamaya gömülü resmî veri (Aralık 2026 – Aralık 2027), son indirilen
 * kopya ve gerektiğinde ağdan güncel veri. Üçü tarihe göre birleştirilir; ekran ağ beklemeden açılır,
 * internet yokken de vakitler görünür.
 *
 * Ağ kaynakları (ikisi de Diyanet'in yayımladığı vakitleri sunar; resmî sayfayla birebir aynı oldukları
 * `scripts/prayer-times.py` ve testlerle doğrulanmıştır):
 *   1. ezanvakti.imsakiyem.com — tarih aralığıyla (bu ayın başından ~5 ay sonrasına)
 *   2. ezanvakti.emushaf.net   — yedek; ~30 günlük
 * Ne zaman indirileceği `prayer.ts` → `shouldRefresh` kuralına bağlıdır (boşluk varsa ya da ayda bir).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import bundledJson from '../data/namaz-vakitleri.json';
import { friendlyError, isAbort, requestJson } from './net';
import {
  deserializeDays,
  fetchWindow,
  mergeDays,
  parseBundle,
  parseEmushaf,
  parseImsakiyem,
  pruneDays,
  serializeDays,
  shouldRefresh,
  trDate,
  type PrayerDay,
  type PrayerDays,
} from './prayer';
import { loadCachedPrayerDays, saveCachedPrayerDays } from './storage';

/** Kendiliğinden yeniden deneme aralığı (başarısız indirmeden sonra; elle yenileme her zaman dener). */
const AUTO_RETRY_MS = 10 * 60 * 1000;

/** Ağdan güncel vakitler: önce imsakiyem, olmazsa emushaf. İkisi de olmazsa hata fırlatır. */
export async function fetchPrayerDays(district: string, today: string, signal?: AbortSignal): Promise<PrayerDay[]> {
  const { start, end } = fetchWindow(today);
  try {
    const url = `https://ezanvakti.imsakiyem.com/api/prayer-times/${district}/range?startDate=${start}&endDate=${end}&limit=400`;
    const days = parseImsakiyem(await requestJson(url, { signal, timeoutMs: 15_000 }), district);
    if (days) return days;
  } catch (e) {
    if (isAbort(e)) throw e;
  }
  const days = parseEmushaf(await requestJson(`https://ezanvakti.emushaf.net/vakitler/${district}`, { signal }));
  if (!days) throw new Error('Vakit verisi okunamadı.');
  return days;
}

/** Ağa çıkmadan bir ilçenin bilinen vakitleri: gömülü veri + son indirilen kopya (bildirim zamanlaması için). */
export async function loadPrayerDays(district: string): Promise<PrayerDays> {
  const cached = deserializeDays(await loadCachedPrayerDays(district), district);
  return mergeDays(parseBundle(bundledJson, district), cached?.days);
}

type Loaded = { district: string; savedAt: number | null; days: PrayerDay[] };

export type PrayerTimes = {
  /** Gömülü + önbellek + indirilen veri, tarihe göre. */
  days: PrayerDays;
  refreshing: boolean;
  /** Son indirme denemesi başarısızsa kullanıcıya gösterilecek kısa metin. */
  error: string | null;
  /** Son başarılı indirme anı; hiç indirilmediyse null (yalnızca gömülü veri). */
  savedAt: number | null;
  /** Ağdan yeniden indirir (aşağı çekip yenileme). */
  refresh: () => Promise<void>;
};

/**
 * Seçili ilçenin vakitleri. `active` doğruyken (sekme görünürken) gerekirse ağdan günceller;
 * görünmeyen sekme ağ ve pil harcamaz.
 */
export function usePrayerTimes(district: string, active: boolean): PrayerTimes {
  const bundled = useMemo(() => parseBundle(bundledJson, district), [district]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Hata, ait olduğu ilçeyle birlikte tutulur: ilçe değişince eskisinin hatası görünmez.
  const [failure, setFailure] = useState<{ district: string; message: string } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const lastAttempt = useRef<Record<string, number>>({});

  const current = loaded?.district === district ? loaded : null;
  const days = useMemo(() => mergeDays(bundled, current?.days), [bundled, current]);

  // İlçe değişince o ilçenin önbelleğini oku.
  useEffect(() => {
    let alive = true;
    loadCachedPrayerDays(district).then((raw) => {
      if (!alive) return;
      const cached = deserializeDays(raw, district);
      setLoaded({ district, savedAt: cached?.savedAt ?? null, days: cached?.days ?? [] });
    });
    return () => {
      alive = false;
      controller.current?.abort();
    };
  }, [district]);

  const refresh = useCallback(async () => {
    if (!current) return;
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    lastAttempt.current[district] = Date.now();
    setRefreshing(true);
    try {
      const now = Date.now();
      const today = trDate(now);
      const live = await fetchPrayerDays(district, today, c.signal);
      if (c.signal.aborted) return;
      const kept = pruneDays(mergeDays(current.days, live).values(), today);
      await saveCachedPrayerDays(district, serializeDays(district, kept, now));
      setLoaded({ district, savedAt: now, days: kept });
      setFailure(null);
    } catch (e) {
      if (!isAbort(e) && !c.signal.aborted) setFailure({ district, message: friendlyError(e, 'Namaz vakitleri') });
    } finally {
      if (controller.current === c) setRefreshing(false);
    }
  }, [current, district]);

  // Görünürken gerekiyorsa kendiliğinden güncelle (boşluk var ya da son indirme eski).
  useEffect(() => {
    if (!active || !current || refreshing) return;
    const now = Date.now();
    if (now - (lastAttempt.current[district] ?? 0) < AUTO_RETRY_MS) return;
    if (!shouldRefresh(days, trDate(now), current.savedAt, now)) return;
    // Veri çekme deseni: sonuç geldiğinde durum güncellenir.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [active, current, days, district, refresh, refreshing]);

  const error = failure?.district === district ? failure.message : null;
  return { days, refreshing, error, savedAt: current?.savedAt ?? null, refresh };
}
