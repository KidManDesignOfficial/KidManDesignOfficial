// Vakit bildirimleri: ayarların temizlenmesi, metinler (Ramazan, cuma), zamanlama planı ve fark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { PRAYER_KEYS, epochOf, mergeDays, parseBundle, prayerDistrict, trDate } from '../src/prayer.ts';
import {
  ALERT_CHANNELS,
  ALERT_SOUNDS,
  ALERT_HORIZON_DAYS,
  ALERT_PREFIX,
  DEFAULT_ALERT_SETTINGS,
  alertText,
  diffAlerts,
  planAlerts,
  alertSoundFile,
  sanitizeAlertSettings,
  toggleAlertKey,
  type PrayerAlertSettings,
} from '../src/prayerAlerts.ts';

const bundle = JSON.parse(readFileSync(new URL('../data/namaz-vakitleri.json', import.meta.url), 'utf8'));
const merkez = prayerDistrict('9799');
const days = mergeDays(parseBundle(bundle, merkez.id));
const on: PrayerAlertSettings = { ...DEFAULT_ALERT_SETTINGS, enabled: true };
/** Türkiye saatiyle an. */
const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return epochOf(date, h * 60 + m);
};

test('ayarlar: bozuk değer varsayılana döner; vakitler sıralı ve geçerli tutulur', () => {
  assert.deepEqual(sanitizeAlertSettings(null), DEFAULT_ALERT_SETTINGS);
  assert.deepEqual(sanitizeAlertSettings('x'), DEFAULT_ALERT_SETTINGS);
  assert.deepEqual(sanitizeAlertSettings({ enabled: 'true', keys: ['yatsi', 'bogus', 'ogle', 'ogle'], sound: 'bogus' }), {
    enabled: false,
    keys: ['ogle', 'yatsi'],
    sound: 'tini',
  });
  assert.deepEqual(sanitizeAlertSettings({ enabled: true, keys: [], sound: 'sistem' }), { enabled: true, keys: [], sound: 'sistem' });
  assert.ok(!DEFAULT_ALERT_SETTINGS.keys.includes('gunes'), 'güneş namaz vakti değildir; varsayılan kapalı');
  assert.ok(!DEFAULT_ALERT_SETTINGS.enabled, 'izin istenmeden açılmaz');
});

test('vakit aç/kapa: sıra korunur', () => {
  assert.deepEqual(toggleAlertKey(['ogle', 'yatsi'], 'imsak'), ['imsak', 'ogle', 'yatsi']);
  assert.deepEqual(toggleAlertKey(['imsak', 'ogle'], 'imsak'), ['ogle']);
});

test('metinler: Ramazan imsak/iftar, cuma öğlesi, güneş; saat ve ilçe gövdede', () => {
  const normal = days.get('2027-02-07')!; // Şaban 30, pazar
  const ramazan = days.get('2027-02-12')!; // 5 Ramazan, cuma
  assert.deepEqual(alertText('aksam', normal, merkez), { title: 'Akşam vakti', body: 'Akşam namazının vakti girdi. Rize Merkez · 17:48' });
  assert.equal(alertText('aksam', ramazan, merkez).title, 'İftar vakti');
  assert.match(alertText('aksam', ramazan, merkez).body, /Hayırlı iftarlar.*17:54$/);
  assert.equal(alertText('imsak', ramazan, merkez).title, 'İmsak vakti · sahur sona erdi');
  assert.equal(alertText('imsak', normal, merkez).title, 'İmsak vakti');
  assert.equal(alertText('ogle', ramazan, merkez).title, 'Cuma vakti');
  assert.equal(alertText('ogle', normal, merkez).title, 'Öğle vakti');
  assert.match(alertText('gunes', normal, merkez).body, /vakti çıktı\. Rize Merkez · 07:16$/);
  for (const key of PRAYER_KEYS) assert.ok(alertText(key, normal, merkez).body.includes('Rize Merkez · '), key);
});

test('plan: resmî vakit anında, yalnızca seçili vakitler, geçmiş vakitler atlanır', () => {
  const now = at('2026-12-04', '12:30'); // öğleden sonra (öğle 12:13)
  const plan = planAlerts(days, on, merkez, now, trDate(now), { exact: true });
  assert.equal(plan[0].key, 'ikindi');
  assert.equal(plan[0].at, at('2026-12-04', '14:35'));
  assert.equal(plan[0].date, '2026-12-04');
  assert.ok(plan.every((p) => p.key !== 'gunes'));
  assert.ok(plan.every((p) => p.at > now));
  assert.ok(plan.every((p, i) => i === 0 || plan[i - 1].at < p.at), 'zamana göre sıralı');
  // Bugünün kalan 3 vakti + 14 günün 5'er vakti.
  assert.equal(plan.length, 3 + ALERT_HORIZON_DAYS * 5);
  assert.ok(plan.every((p) => p.channelId === ALERT_CHANNELS.tini && p.id.startsWith(ALERT_PREFIX)));
  assert.equal(new Set(plan.map((p) => p.id)).size, plan.length, 'kimlikler tekil');
});

test('plan: kapalı ya da vakit seçilmemişse boş; üst sınır ve eksik günler', () => {
  const now = at('2026-12-04', '00:00');
  assert.deepEqual(planAlerts(days, DEFAULT_ALERT_SETTINGS, merkez, now, '2026-12-04', { exact: true }), []);
  assert.deepEqual(planAlerts(days, { ...on, keys: [] }, merkez, now, '2026-12-04', { exact: true }), []);
  assert.equal(planAlerts(days, on, merkez, now, '2026-12-04', { exact: true, max: 7 }).length, 7);
  const gap = new Map(days);
  gap.delete('2026-12-05');
  const plan = planAlerts(gap, on, merkez, now, '2026-12-04', { exact: true, horizonDays: 2 });
  assert.deepEqual([...new Set(plan.map((p) => p.date))], ['2026-12-04', '2026-12-06'], 'eksik gün için vakit uydurulmaz');
});

test('telefon saat dilimi ne olursa olsun bildirim Türkiye saatindeki resmî vakitte çalar', () => {
  const plan = planAlerts(days, { ...on, keys: ['aksam'] }, merkez, at('2026-12-04', '00:00'), '2026-12-04', { exact: true, horizonDays: 0 });
  assert.equal(new Date(plan[0].at).toISOString(), '2026-12-04T13:57:00.000Z'); // 16:57 TSİ
});

test('fark: değişmeyen bildirime dokunulmaz; ses, izin ya da ilçe değişince yeniden kurulur', () => {
  const now = at('2026-12-04', '00:00');
  const a = planAlerts(days, on, merkez, now, '2026-12-04', { exact: true });
  const same = diffAlerts(['mac-hatirlatma-1', ...a.map((p) => p.id)], a);
  assert.deepEqual(same, { cancel: [], add: [] }, 'maç hatırlatmalarına dokunulmaz');

  for (const b of [
    planAlerts(days, { ...on, sound: 'sistem' }, merkez, now, '2026-12-04', { exact: true }),
    planAlerts(days, on, merkez, now, '2026-12-04', { exact: false }),
    planAlerts(mergeDays(parseBundle(bundle, '9794')), on, prayerDistrict('9794'), now, '2026-12-04', { exact: true }),
  ]) {
    const d = diffAlerts(a.map((p) => p.id), b);
    assert.equal(d.cancel.length, a.length);
    assert.equal(d.add.length, b.length);
  }
  // Kapatınca hepsi silinir.
  assert.deepEqual(diffAlerts(a.map((p) => p.id), []).cancel.length, a.length);
  // Ertesi gün: yalnızca geçmişte kalanlar düşer, pencerenin sonuna yeni gün eklenir.
  const next = planAlerts(days, on, merkez, at('2026-12-05', '00:00'), '2026-12-05', { exact: true });
  const d = diffAlerts(a.map((p) => p.id), next);
  assert.equal(d.cancel.length, 5);
  assert.equal(d.add.length, 5);
});

test('sesler: her seçeneğin ayrı kanalı ve dosyası var; dosyalar derlemeye eklenir', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  const plugin = app.expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-notifications');
  const sounds: string[] = plugin[1].sounds;
  assert.equal(new Set(Object.values(ALERT_CHANNELS)).size, ALERT_SOUNDS.length, 'her sese ayrı kanal');
  for (const s of ALERT_SOUNDS) {
    const f = alertSoundFile(s);
    if (f === 'default') continue;
    assert.match(f, /^[a-z0-9_]+\.wav$/, 'Android res/raw adı');
    assert.ok(sounds.includes(`./assets/sounds/${f}`), `${f} app.json'da`);
    assert.ok(existsSync(new URL(`../assets/sounds/${f}`, import.meta.url)), `${f} mevcut`);
  }
  assert.equal(alertSoundFile('ezan'), 'ezan_sesi.wav');
  assert.equal(sanitizeAlertSettings({ sound: 'ezan' }).sound, 'ezan');
});
