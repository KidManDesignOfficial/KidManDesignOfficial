/**
 * Vakit bildirimleri için arayüz durumu (İmsakiye kartı ve Ayarlar satırı ortak kullanır) ve
 * uygulama düzeyindeki eşitleme.
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';

import { useAppActive } from './appState';
import { DEFAULT_ALERT_SETTINGS, type AlertSound, type PrayerAlertSettings } from './prayerAlerts';
import {
  getPrayerAlertSettings,
  requestExactAlarms,
  sendTestAlert,
  setPrayerAlertSettings,
  syncPrayerAlerts,
  type PrayerAlertStatus,
} from './prayerNotifications';

/**
 * Uygulama ön plana her geldiğinde ve ilçe değiştiğinde bildirimleri eşitler: 14 günlük pencere
 * ileri kayar, "Alarmlar ve hatırlatıcılar" izni sonradan verildiyse bildirimler tam dakikaya taşınır.
 */
export function usePrayerAlertSync(districtId: string): void {
  const active = useAppActive();
  useEffect(() => {
    if (active && Platform.OS !== 'web') syncPrayerAlerts(districtId).catch(() => {});
  }, [active, districtId]);
}

// Açık ekranlar (İmsakiye ve Ayarlar) aynı anda güncel kalsın.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function exactAlarmPrompt(onAllow: () => void) {
  Alert.alert(
    'Tam vaktinde çalsın mı?',
    'Android, pil tasarrufu için bildirimleri birkaç dakika geciktirebilir. Vakit girdiği dakikada çalması için ' +
      'açılacak ekranda “Alarmlar ve hatırlatıcılar” iznini açın.',
    [
      { text: 'Şimdi değil', style: 'cancel' },
      { text: 'İzni aç', onPress: onAllow },
    ],
  );
}

export type PrayerAlertsState = {
  settings: PrayerAlertSettings;
  status: PrayerAlertStatus | null;
  /** Kayıtlı ayar okunana kadar true. */
  loading: boolean;
  update: (patch: Partial<PrayerAlertSettings>) => Promise<void>;
  allowExact: () => Promise<void>;
  test: (sound: AlertSound) => Promise<void>;
};

export function usePrayerAlerts(districtId: string): PrayerAlertsState {
  const [settings, setSettings] = useState<PrayerAlertSettings | null>(null);
  const [status, setStatus] = useState<PrayerAlertStatus | null>(null);
  const active = useAppActive();

  const reload = useCallback(async () => {
    setSettings(await getPrayerAlertSettings());
    setStatus(await syncPrayerAlerts(districtId).catch(() => null));
  }, [districtId]);

  useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);

  // Açılışta, ilçe değişince ve uygulamaya dönünce (izin ayar ekranından dönüş dahil).
  useEffect(() => {
    // Veri okuma deseni: sonuç gelince durum güncellenir.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (active) reload();
  }, [active, reload]);

  const allowExact = useCallback(async () => {
    await requestExactAlarms();
    notify();
  }, []);

  const update = useCallback(
    async (patch: Partial<PrayerAlertSettings>) => {
      const current = settings ?? DEFAULT_ALERT_SETTINGS;
      const next = { ...current, ...patch };
      const turningOn = next.enabled && !current.enabled;
      setSettings(next);
      try {
        const result = await setPrayerAlertSettings(next, districtId);
        if (result === 'permission-denied') {
          setSettings(current);
          Alert.alert('Bildirim izni gerekli', 'Vakit bildirimleri için telefon ayarlarından Rize Haber’e bildirim izni verin.', [
            { text: 'Vazgeç', style: 'cancel' },
            { text: 'Ayarları aç', onPress: () => Linking.openSettings() },
          ]);
          return;
        }
        notify();
        const s = await syncPrayerAlerts(districtId);
        if (turningOn && Platform.OS === 'android' && !s.exact) exactAlarmPrompt(() => void allowExact());
      } catch {
        setSettings(current);
        Alert.alert('Bir sorun oluştu', 'Vakit bildirimi ayarı değiştirilemedi. Lütfen tekrar deneyin.');
      }
    },
    [settings, districtId, allowExact],
  );

  const test = useCallback(async (sound: AlertSound) => {
    try {
      await sendTestAlert(sound);
    } catch {
      Alert.alert('Bir sorun oluştu', 'Deneme bildirimi gösterilemedi.');
    }
  }, []);

  return { settings: settings ?? DEFAULT_ALERT_SETTINGS, status, loading: settings === null, update, allowExact, test };
}
