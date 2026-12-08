import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { TBD_CLOCK, clock, countdownParts, dayLabel, kickoffClock, longKickoff, shortName, signed } from '../src/rizespor/format.ts';
import { parseSchedule } from '../src/rizespor/parse.ts';
import { REMINDER_MINUTES, reminderText, upcomingForReminders } from '../src/rizespor/schedule.ts';

const fixtures = parseSchedule(
  JSON.parse(readFileSync(new URL('./fixtures/espn/fixtures.json', import.meta.url), 'utf8')),
);

test('Hatırlatmalar: maçtan tam 30 dk önce, en yakın 4 maç, geçmiş zamana kurulmaz', () => {
  const first = fixtures[0];
  const now = first.date.getTime() - 2 * 3600_000; // ilk maçtan 2 saat önce
  const items = upcomingForReminders(fixtures, now);
  assert.equal(items.length, 4);
  assert.equal(items[0].match.id, first.id);
  assert.equal(first.date.getTime() - items[0].at.getTime(), REMINDER_MINUTES * 60_000);
  for (let i = 1; i < items.length; i++) assert.ok(items[i].at > items[i - 1].at);

  // Hatırlatma saati geçmişse (maça 20 dk kala) o maç atlanır.
  const late = upcomingForReminders(fixtures, first.date.getTime() - 20 * 60_000);
  assert.ok(!late.some((x) => x.match.id === first.id));
});

test('Ertelenen ya da başlamış maç için hatırlatma kurulmaz', () => {
  const postponed = { ...fixtures[0], status: 'Ertelendi' };
  const live = { ...fixtures[1], state: 'in' as const, status: "12'" };
  const now = fixtures[0].date.getTime() - 5 * 3600_000;
  const ids = upcomingForReminders([postponed, live, fixtures[2]], now).map((x) => x.match.id);
  assert.deepEqual(ids, [fixtures[2].id]);
});

test('Saati açıklanmamış maç (ESPN timeValid: false): yer tutucu saat gösterilmez, hatırlatma kurulmaz', () => {
  const raw = JSON.parse(readFileSync(new URL('./fixtures/espn/fixtures.json', import.meta.url), 'utf8'));
  const events = raw.events as { date: string; timeValid?: boolean; competitions: { timeValid?: boolean }[] }[];
  const jan17 = events.find((e) => e.date.startsWith('2027-01-17'))!;
  const jan24 = events.find((e) => e.date.startsWith('2027-01-24'))!;
  jan17.timeValid = false;
  jan17.competitions[0].timeValid = false;
  jan24.competitions[0].timeValid = false; // yalnızca karşılaşma düzeyinde işaretli olsa da sayılır
  const ms = parseSchedule(raw);
  const a = ms.find((m) => m.date.toISOString().startsWith('2027-01-17'))!;
  const b = ms.find((m) => m.date.toISOString().startsWith('2027-01-24'))!;
  const known = ms.find((m) => m.state === 'pre' && !m.date.toISOString().startsWith('2027-01'))!;
  assert.equal(a.timeTbd, true);
  assert.equal(b.timeTbd, true);
  assert.equal(known.timeTbd, false);
  assert.ok(ms.filter((m) => m.state === 'post').every((m) => m.timeTbd === false), 'biten maç hiçbir zaman saatsiz sayılmaz');

  assert.equal(kickoffClock(a), TBD_CLOCK);
  assert.equal(kickoffClock(known), clock(known.date));
  assert.match(longKickoff(a.date, new Date('2027-01-01T09:00:00Z'), true), /^Pazar, 17 Oca · saat belli değil$/);

  const ids = upcomingForReminders(ms, new Date('2027-01-01T09:00:00Z').getTime()).map((x) => x.match.id);
  assert.equal(ids.length, 4);
  assert.ok(!ids.includes(a.id) && !ids.includes(b.id), 'saatsiz maça hatırlatma yok');
});

test('Hatırlatma metni', () => {
  const t = reminderText(fixtures[1]);
  assert.equal(t.title, '🍵 Çayını demle, maç başlıyor!');
  assert.equal(t.body, 'Çaykur Rizespor – Kasımpaşa maçı 30 dakika sonra başlıyor · Çaykur Didi Stadyumu.');
});

test('Tarih ve sayı biçimleri', () => {
  const now = new Date(2026, 10, 16, 12, 0);
  assert.equal(dayLabel(new Date(2026, 10, 16, 20, 0), now), 'Bugün');
  assert.equal(dayLabel(new Date(2026, 10, 17, 20, 0), now), 'Yarın');
  assert.equal(dayLabel(new Date(2026, 10, 21, 16, 0), now), 'Cmt 21 Kas');
  assert.deepEqual(countdownParts(((2 * 24 + 5) * 3600 + 12 * 60 + 33) * 1000), { days: 2, hours: 5, minutes: 12, seconds: 33 });
  assert.deepEqual(countdownParts(-5000), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.equal(signed(12), '+12');
  assert.equal(signed(-3), '-3');
  assert.equal(signed(0), '0');
  assert.equal(shortName('Ahmed Kutucu'), 'Kutucu');
  assert.equal(shortName('Pepe'), 'Pepe');
});
