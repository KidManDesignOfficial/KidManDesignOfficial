// Namaz vakitleri: gömülü resmî veri, kaynak yanıtlarının çözümlenmesi, sıradaki vakit ve Ramazan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { WEATHER_LOCATIONS } from '../src/config.ts';
import {
  DEFAULT_PRAYER_DISTRICT,
  PRAYER_DISTRICTS,
  addDays,
  countdownLabel,
  covers,
  daysBetween,
  deserializeDays,
  diyanetUrl,
  timesId,
  epochOf,
  formatClock,
  formatCountdown,
  formatDateLong,
  formatHijri,
  mergeDays,
  monthDays,
  monthKeys,
  occasionOf,
  parseBundle,
  parseClock,
  parseEmushaf,
  parseImsakiyem,
  prayerDistrict,
  prayerState,
  pruneDays,
  fetchWindow,
  shouldRefresh,
  ramadanInfo,
  serializeDays,
  spokenDuration,
  trDate,
  validTimes,
  type PrayerDay,
} from '../src/prayer.ts';

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const BUNDLE = json('../data/namaz-vakitleri.json');
const IMSAKIYEM = json('./fixtures/namaz-imsakiyem-9799.json');
const EMUSHAF = json('./fixtures/namaz-emushaf-9799.json');
const RIZE = mergeDays(parseBundle(BUNDLE, '9799'));

/** Türkiye saatiyle bir an (ms). */
const tr = (date: string, hhmm: string, sec = 0) => epochOf(date, parseClock(hhmm)!) + sec * 1000;
const clocks = (d: PrayerDay | undefined) => d?.times.map(formatClock).join(' ');

test('ilçeler: kimlikler benzersiz; liste Rize’nin 12 ilçesinin tamamı', () => {
  assert.equal(new Set(PRAYER_DISTRICTS.map((d) => d.id)).size, PRAYER_DISTRICTS.length);
  assert.equal(PRAYER_DISTRICTS.length, 12);
  assert.equal(PRAYER_DISTRICTS[0].id, DEFAULT_PRAYER_DISTRICT);
  const fold = (s: string) => s.replace(/^Rize /, '');
  const ours = new Set(PRAYER_DISTRICTS.map((d) => fold(d.name)));
  const all = new Set(WEATHER_LOCATIONS.filter((l) => l.id !== 'ayder').map((l) => fold(l.name)));
  assert.deepEqual(ours, all);
  assert.equal(prayerDistrict('yok').id, DEFAULT_PRAYER_DISTRICT);
  assert.equal(diyanetUrl(prayerDistrict('9794')), 'https://namazvakitleri.diyanet.gov.tr/tr-TR/9794/findikli-icin-namaz-vakti');
  // Alfabetik (merkezden sonra).
  const rest = PRAYER_DISTRICTS.slice(1).map((d) => d.name);
  assert.deepEqual(rest, [...rest].sort((a, b) => a.localeCompare(b, 'tr')));
});

test('ilçeler: Derepazarı, Güneysu ve Kalkandere Rize Merkez vaktini kullanır', () => {
  for (const name of ['Derepazarı', 'Güneysu', 'Kalkandere']) {
    const d = PRAYER_DISTRICTS.find((x) => x.name === name)!;
    assert.ok(d, name);
    assert.equal(timesId(d), DEFAULT_PRAYER_DISTRICT, name);
    assert.equal(prayerDistrict(d.id).name, name, 'seçim korunur');
    assert.equal(diyanetUrl(d), 'https://namazvakitleri.diyanet.gov.tr/tr-TR/9799/rize-icin-namaz-vakti');
    assert.equal(clocks(parseBundle(BUNDLE, timesId(d))[5]), clocks(parseBundle(BUNDLE, '9799')[5]));
  }
  // Ayrı vakit yayımlanan ilçeler kendi verisini kullanır; zincirleme yönlendirme yoktur.
  for (const d of PRAYER_DISTRICTS) {
    if (!d.timesFrom) assert.equal(timesId(d), d.id);
    else assert.equal(prayerDistrict(d.timesFrom).timesFrom, undefined);
  }
});

test('gömülü veri: 9 ilçe, boşluksuz ardışık günler, Aralık 2026 – Aralık 2027', () => {
  for (const d of PRAYER_DISTRICTS.filter((x) => !x.timesFrom)) {
    const days = parseBundle(BUNDLE, d.id);
    assert.equal(days.length, 396, d.name);
    assert.equal(days[0].date, '2026-12-01');
    assert.equal(days.at(-1)!.date, '2027-12-31');
    days.forEach((day, i) => {
      if (i > 0) assert.equal(daysBetween(days[i - 1].date, day.date), 1, `${d.name} ${day.date}`);
      assert.ok(validTimes(day.times), `${d.name} ${day.date}`);
    });
  }
  assert.equal(monthKeys(RIZE).length, 13);
});

test('gömülü veri Diyanet’in resmî sayfasıyla aynı (3 Aralık 2026, elle doğrulanan örnekler)', () => {
  // namazvakitleri.diyanet.gov.tr/tr-TR/9799 ve /9794, 3 Aralık 2026.
  assert.equal(clocks(RIZE.get('2026-12-03')), '05:47 07:18 12:13 14:36 16:57 18:23');
  assert.equal(formatHijri(RIZE.get('2026-12-03')!.hijri), '24 Cemaziyelahir 1448');
  const findikli = mergeDays(parseBundle(BUNDLE, '9794'));
  assert.equal(clocks(findikli.get('2026-12-03')), '05:45 07:16 12:10 14:32 16:54 18:20');
});

test('gömülü veri: bozuk ya da bilinmeyen ilçe boş döner', () => {
  assert.deepEqual(parseBundle(BUNDLE, '1234'), []);
  assert.deepEqual(parseBundle({ ...BUNDLE, schemaVersion: 2 }, '9799'), []);
  const broken = { ...BUNDLE, districts: { '9799': ['0545 0716 1212 1436 1658', ...BUNDLE.districts['9799'].slice(1)] } };
  assert.deepEqual(parseBundle(broken, '9799'), []);
});

test('iki kaynak (imsakiyem, emushaf) aynı günler için birebir aynı sonucu verir', () => {
  const a = parseImsakiyem(IMSAKIYEM, '9799');
  const b = parseEmushaf(EMUSHAF);
  assert.ok(a && b);
  assert.equal(a.length, 3);
  assert.deepEqual(a, b);
  // ...ve gömülü veriyle de.
  for (const d of a) assert.deepEqual(d, RIZE.get(d.date));
});

test('kaynak yanıtı sıkı doğrulanır: başka ilçe, bozuk saat, kaymış saat dilimi reddedilir', () => {
  assert.equal(parseImsakiyem(IMSAKIYEM, '9794'), null, 'başka ilçenin verisi');
  assert.equal(parseImsakiyem({ ...IMSAKIYEM, success: false }, '9799'), null);
  assert.equal(parseImsakiyem({ ...IMSAKIYEM, data: [] }, '9799'), null);
  const withTimes = (times: Record<string, string>) => ({ ...IMSAKIYEM, data: [{ ...IMSAKIYEM.data[0], times }] });
  const ok = IMSAKIYEM.data[0].times;
  assert.equal(parseImsakiyem(withTimes({ ...ok, ikindi: '25:10' }), '9799'), null, 'geçersiz saat');
  assert.equal(parseImsakiyem(withTimes({ ...ok, aksam: ok.ikindi }), '9799'), null, 'sırasız vakit');
  // UTC olarak verilmiş vakitler (3 saat geride): öğle 09:13 olur, kabul edilmez.
  const shifted = Object.fromEntries(Object.entries(ok).map(([k, v]) => [k, formatClock(parseClock(v)! - 180)]));
  assert.equal(parseImsakiyem(withTimes(shifted), '9799'), null, 'kaymış saat dilimi');
  assert.equal(parseEmushaf([{ ...EMUSHAF[0], GreenwichOrtalamaZamani: 1.0 }]), null, 'Türkiye saati değil');
  assert.equal(parseEmushaf([{ ...EMUSHAF[0], Ogle: '' }]), null);
  assert.equal(parseEmushaf({}), null);
});

test('sıradaki vakit: Türkiye saatiyle; imsaktan önce dünün yatsısı, yatsıdan sonra yarının imsakı', () => {
  const s1 = prayerState(RIZE, tr('2026-12-03', '13:00'));
  assert.equal(s1.today?.date, '2026-12-03');
  assert.deepEqual([s1.current?.key, s1.next?.key], ['ogle', 'ikindi']);
  assert.equal(s1.next!.at - tr('2026-12-03', '13:00'), 96 * 60_000);

  const s2 = prayerState(RIZE, tr('2026-12-03', '04:00'));
  assert.deepEqual([s2.current?.key, s2.current?.date, s2.next?.key, s2.next?.date], ['yatsi', '2026-12-02', 'imsak', '2026-12-03']);

  const s3 = prayerState(RIZE, tr('2026-12-03', '23:30'));
  assert.deepEqual([s3.current?.key, s3.next?.key, s3.next?.date], ['yatsi', 'imsak', '2026-12-04']);

  // Vakit girdiği saniyede o vakit "içinde bulunulan" olur.
  const s4 = prayerState(RIZE, tr('2026-12-03', '16:57'));
  assert.deepEqual([s4.current?.key, s4.next?.key], ['aksam', 'yatsi']);

  // Türkiye'de gece 00:30 iken UTC'de hâlâ önceki gündür; tarih Türkiye'ye göre alınır.
  assert.equal(trDate(tr('2026-12-04', '00:30')), '2026-12-04');
  assert.equal(new Date(tr('2026-12-04', '00:30')).toISOString().slice(0, 10), '2026-12-03');
});

test('veri yoksa ya da arada gün eksikse vakit uydurulmaz', () => {
  const empty = prayerState(new Map(), Date.now());
  assert.deepEqual(empty, { today: null, current: null, next: null });
  const gap = mergeDays([RIZE.get('2026-12-01')!, RIZE.get('2026-12-03')!]);
  const s = prayerState(gap, tr('2026-12-03', '04:00'));
  assert.equal(s.current, null);
  assert.equal(s.next?.key, 'imsak');
});

test('Ramazan 1448: 8 Şubat – 8 Mart 2027 (29 gün); sahur ve iftar dili, bayram ve arefe', () => {
  const up = ramadanInfo(RIZE, '2026-12-03');
  assert.equal(up?.phase, 'upcoming');
  assert.equal(up?.start, '2027-02-08');
  assert.equal(up?.phase === 'upcoming' && up.daysLeft, 67);
  assert.equal(up?.days.length, 29);
  assert.equal(ramadanInfo(RIZE, '2026-12-03', 30), null, 'ufuk dışında');

  const during = ramadanInfo(RIZE, '2027-02-10');
  assert.deepEqual(during && [during.phase, during.phase === 'during' && during.day, during.start], ['during', 3, '2027-02-08']);

  const s = prayerState(RIZE, tr('2027-02-10', '15:30'));
  assert.equal(countdownLabel(s.next!, RIZE), 'İftara kalan');
  const night = prayerState(RIZE, tr('2027-02-10', '22:00'));
  assert.equal(countdownLabel(night.next!, RIZE), 'Sahurun bitmesine (imsak) kalan');
  const normal = prayerState(RIZE, tr('2026-12-03', '06:00'));
  assert.equal(countdownLabel(normal.next!, RIZE), 'Güneşin doğmasına kalan');
  assert.equal(countdownLabel(prayerState(RIZE, tr('2026-12-03', '13:00')).next!, RIZE), 'İkindi vaktine kalan');

  assert.equal(occasionOf(RIZE, '2027-02-10'), 'Ramazan’ın 3. günü');
  assert.equal(occasionOf(RIZE, '2027-03-08'), 'Ramazan’ın 29. günü · Arefe');
  assert.equal(occasionOf(RIZE, '2027-03-09'), 'Ramazan Bayramı 1. gün');
  assert.equal(occasionOf(RIZE, '2027-05-15'), 'Kurban Bayramı arefesi');
  assert.equal(occasionOf(RIZE, '2027-05-19'), 'Kurban Bayramı 4. gün');
  assert.equal(occasionOf(RIZE, '2026-12-03'), null);
});

test('ay tablosu ve kapsama', () => {
  const dec = monthDays(RIZE, '2026-12');
  assert.equal(dec.length, 31);
  assert.equal(dec[0].date, '2026-12-01');
  assert.ok(covers(RIZE, '2026-12-03', 60));
  assert.ok(!covers(RIZE, '2027-12-20', 30));
});

test('önbellek kaydı: gidiş-dönüş aynı; başka ilçe ya da bozuk kayıt reddedilir', () => {
  const days = monthDays(RIZE, '2027-02');
  const stored = JSON.parse(JSON.stringify(serializeDays('9799', days, 123)));
  assert.deepEqual(deserializeDays(stored, '9799'), { savedAt: 123, days });
  assert.equal(deserializeDays(stored, '9791'), null);
  assert.equal(deserializeDays({ ...stored, days: [['2027-02-01', 'bozuk', '1.9.1448']] }, '9799'), null);
  assert.equal(deserializeDays(null, '9799'), null);
});

test('birleştirme: aynı gün için sonraki liste geçerli', () => {
  const a = RIZE.get('2026-12-03')!;
  const b: PrayerDay = { ...a, times: a.times.map((t) => t + 1) };
  assert.equal(mergeDays([a], [b]).get(a.date), b);
  assert.equal(mergeDays([b], null, [a]).get(a.date), a);
});

test('güncelleme kuralı: gömülü veri yetse de ayda bir denetlenir; boşluk varsa hemen indirilir', () => {
  const now = tr('2026-12-03', '12:00');
  assert.equal(shouldRefresh(RIZE, '2026-12-03', null, now), true, 'hiç indirilmemiş');
  assert.equal(shouldRefresh(RIZE, '2026-12-03', now - 2 * 86_400_000, now), false, 'taze');
  assert.equal(shouldRefresh(RIZE, '2026-12-03', now - 31 * 86_400_000, now), true, 'eski');
  assert.equal(shouldRefresh(RIZE, '2026-12-03', now + 86_400_000, now), true, 'telefon saati geri alınmış');
  assert.equal(shouldRefresh(RIZE, '2027-12-01', now, now), true, 'gömülü veri bitiyor');
  assert.deepEqual(fetchWindow('2026-12-03'), { start: '2026-12-01', end: '2027-05-02' });
  const kept = pruneDays(RIZE.values(), '2027-01-15');
  assert.equal(kept[0].date, '2026-12-01');
  assert.equal(pruneDays(RIZE.values(), '2027-03-10')[0].date, '2027-02-01');
});

test('biçimlendirme', () => {
  assert.equal(formatDateLong('2026-12-03'), '3 Aralık 2026 Perşembe');
  assert.equal(formatCountdown(4365), '01:12:45');
  assert.equal(formatCountdown(-5), '00:00:00');
  assert.equal(spokenDuration(4365), '1 saat 12 dakika');
  assert.equal(spokenDuration(3600), '1 saat');
  assert.equal(spokenDuration(50), '1 dakikadan az');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(parseClock('0545'), 345);
  assert.equal(parseClock('24:00'), null);
});
