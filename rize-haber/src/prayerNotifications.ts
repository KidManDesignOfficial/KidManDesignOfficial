/**
 * Vakit bildirimlerini telefona kurar (yerel, sunucusuz). Plan `prayerAlerts.ts` içindedir.
 *
 * - Bildirimler Android alarmıyla resmî vakit anına kurulur; uygulama kapalıyken ve internet
 *   yokken de çalar. Telefon yeniden başlayınca expo-notifications alarmları yeniden kurar.
 * - Tam dakikasında çalması Android 12+ "Alarmlar ve hatırlatıcılar" iznine bağlıdır (Android 14'te
 *   yeni kurulumlarda kapalı gelir). İzin yoksa bildirim yine gelir, ama sistem birkaç dakika
 *   geciktirebilir; arayüz bunu söyler ve izni ister.
 * - Eşitleme farka dayalıdır: yalnızca değişen bildirimler silinir / eklenir. Uygulama açılışında,
 *   ilçe ya da ayar değişince, vakitler güncellenince ve arka plan görevinde çağrılır.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { prayerDistrict, timesId, trDate } from './prayer';
import {
  ALERT_CHANNELS,
  ALERT_DATA_KIND,
  EZAN_FILE,
  TINI_FILE,
  alertSoundFile,
  diffAlerts,
  planAlerts,
  sanitizeAlertSettings,
  type AlertSound,
  type PlannedAlert,
  type PrayerAlertSettings,
} from './prayerAlerts';
import { loadPrayerDays } from './prayerData';
import { ensurePermission } from './rizespor/reminders';
import { loadPrayerAlertSettings, loadSettings, savePrayerAlertSettings } from './storage';

const supported = Platform.OS !== 'web';
const VIBRATION = [0, 350, 200, 350];

export async function getPrayerAlertSettings(): Promise<PrayerAlertSettings> {
  return sanitizeAlertSettings(await loadPrayerAlertSettings());
}

/** Her ses için bir kanal (Android'de kanal sesi sonradan değiştirilemez). */
async function ensurePrayerChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const common = {
    // eslint-disable-next-line import/namespace -- `export *` zinciriyle çalışma anında mevcut (doğrulandı)
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: VIBRATION,
    enableVibrate: true,
    // eslint-disable-next-line import/namespace -- `export *` zinciriyle çalışma anında mevcut (doğrulandı)
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  };
  await Notifications.setNotificationChannelAsync(ALERT_CHANNELS.tini, {
    ...common,
    name: 'Namaz vakitleri',
    description: 'Namaz vakti girince uygulamanın vakit tınısıyla bildirir.',
    sound: TINI_FILE,
  });
  await Notifications.setNotificationChannelAsync(ALERT_CHANNELS.ezan, {
    ...common,
    name: 'Namaz vakitleri (ezan sesi)',
    description: 'Namaz vakti girince kısa ezan kaydıyla bildirir.',
    sound: EZAN_FILE,
  });
  await Notifications.setNotificationChannelAsync(ALERT_CHANNELS.sistem, {
    ...common,
    name: 'Namaz vakitleri (telefonun sesi)',
    description: 'Namaz vakti girince telefonun bildirim sesiyle bildirir.',
    sound: 'default',
  });
}

/** Tam dakikasında alarm kurulabiliyor mu? (Android 12 altı, iOS: her zaman evet.) */
export async function canScheduleExact(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** "Alarmlar ve hatırlatıcılar" ayar ekranını açar; kullanıcı dönünce sonucu verir ve yeniden kurar. */
export async function requestExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  let granted = false;
  try {
    granted = (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  } catch {
    granted = await canScheduleExact();
  }
  await syncPrayerAlerts();
  return granted;
}

export type PrayerAlertStatus = {
  /** Kurulu (önümüzdeki günlere) vakit bildirimi sayısı. */
  scheduled: number;
  next: PlannedAlert | null;
  /** Bildirim izni var mı? */
  permission: boolean;
  /** Tam dakikasında mı? */
  exact: boolean;
  /** Eşitleme anı ("bugün / yarın" yazımı için). */
  checkedAt: number;
};

async function doSync(districtId?: string): Promise<PrayerAlertStatus> {
  if (!supported) return { scheduled: 0, next: null, permission: false, exact: true, checkedAt: Date.now() };
  const settings = await getPrayerAlertSettings();
  const permission = (await Notifications.getPermissionsAsync()).granted;
  const exact = await canScheduleExact();
  let planned: PlannedAlert[] = [];
  if (settings.enabled && permission) {
    const district = prayerDistrict(districtId ?? (await loadSettings()).prayerDistrictId);
    const days = await loadPrayerDays(timesId(district));
    const now = Date.now();
    // iOS'ta bekleyen bildirim sınırı 64'tür (maç hatırlatmalarına da yer kalsın).
    planned = planAlerts(days, settings, district, now, trDate(now), { exact, max: Platform.OS === 'ios' ? 48 : Infinity });
    await ensurePrayerChannels();
  }
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const { cancel, add } = diffAlerts(
    scheduled.map((n) => n.identifier),
    planned,
  );
  await Promise.all(cancel.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  for (const p of add) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: {
        title: p.title,
        body: p.body,
        sound: soundOf(p.sound),
        vibrate: VIBRATION,
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: { kind: ALERT_DATA_KIND, screen: 'prayer' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: p.channelId },
    });
  }
  return { scheduled: planned.length, next: planned[0] ?? null, permission, exact, checkedAt: Date.now() };
}

function soundOf(sound: AlertSound): string {
  return alertSoundFile(sound);
}

// Eşitlemeler sırayla çalışır: aynı anda iki eşitleme aynı bildirimi iki kez kurmaz.
let queue: Promise<unknown> = Promise.resolve();

/** Vakit bildirimlerini ayara ve vakitlere göre günceller. `districtId` verilmezse kayıtlı ilçe. */
export function syncPrayerAlerts(districtId?: string): Promise<PrayerAlertStatus> {
  const run = queue.then(() => doSync(districtId));
  queue = run.catch(() => {});
  return run;
}

export type SetAlertsResult = 'ok' | 'permission-denied';

/** Ayarı kaydeder ve bildirimleri yeniden kurar. Açarken bildirim izni ister. */
export async function setPrayerAlertSettings(next: PrayerAlertSettings, districtId?: string): Promise<SetAlertsResult> {
  if (next.enabled && supported) {
    await ensurePrayerChannels();
    if (!(await ensurePermission())) return 'permission-denied';
  }
  await savePrayerAlertSettings(next);
  await syncPrayerAlerts(districtId);
  return 'ok';
}

/** Seçili sesle hemen bir deneme bildirimi gösterir (ses düzeyi, sessiz mod ve kanal ayarı denensin). */
export async function sendTestAlert(sound: AlertSound): Promise<void> {
  if (!supported) return;
  await ensurePrayerChannels();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Deneme · Namaz vakti bildirimi',
      body: 'Vakit girince bildirim böyle gelecek.',
      sound: soundOf(sound),
      vibrate: VIBRATION,
      data: { kind: ALERT_DATA_KIND, screen: 'prayer' },
    },
    trigger: Platform.OS === 'android' ? { channelId: ALERT_CHANNELS[sound] } : null,
  });
}
