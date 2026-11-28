/**
 * Akıcılık güvenceleri: güncelleme sırasında donma ve sekme geçişinde takılma bir daha geri gelmesin.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { dedupeAndSort, sameStory, type NewsItem } from '../src/rss.ts';

const WORDS = [
  'belediye', 'meclis', 'toplantı', 'çay', 'hasat', 'fiyat', 'liman', 'yatırım', 'yağış', 'heyelan', 'yol',
  'köprü', 'okul', 'hastane', 'festival', 'yayla', 'turizm', 'ihracat', 'fındık', 'kooperatif', 'tesis',
  'açılış', 'vali', 'ziyaret', 'proje', 'ihale', 'sahil', 'park', 'trafik', 'kaza', 'ekip', 'kurtarma',
];

/** Gerçek beslemeye benzer liste: çoğu farklı haber, aralarda başka sitelerin aynı haberi yazdığı kopyalar. */
function feed(n: number): NewsItem[] {
  const items: NewsItem[] = [];
  for (let i = 0; i < n; i++) {
    const w = (k: number) => WORDS[(i * 7 + k * 13) % WORDS.length];
    const base = `Rize'de ${w(0)} ${w(1)} ${w(2)} ${w(3)} ${w(4)} haberi ${i}`;
    // Her 5 haberden biri bir öncekinin az farklı yazılmış hâli.
    const title = i % 5 === 4 ? items[i - 1].title.replace('haberi', 'hakkında haberi') : base;
    items.push({
      id: `id-${i}`,
      title,
      link: `https://example.com/${i}`,
      source: `Kaynak ${i % 9}`,
      publishedAt: new Date(Date.UTC(2026, 10, 28, 12) - i * 60_000),
      summary: i % 3 ? `Özet ${i}` : '',
      imageUrl: i % 4 ? null : `https://example.com/${i}.jpg`,
    });
  }
  return items;
}

/** Önceki (yavaş ama doğruluğu bilinen) tekrar ayıklama: her karşılaştırmada başlıklar yeniden işlenir. */
function referenceDedupe(items: NewsItem[]): NewsItem[] {
  const sorted = [...items].sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  const ids = new Set<string>();
  const kept: NewsItem[] = [];
  for (const item of sorted) {
    if (ids.has(item.id) || ids.has(item.link)) continue;
    const twin = kept.find((k) => sameStory(k.title, item.title));
    if (twin) {
      if (!twin.summary && item.summary) twin.summary = item.summary;
      if (!twin.imageUrl && item.imageUrl) twin.imageUrl = item.imageUrl;
      continue;
    }
    ids.add(item.id);
    ids.add(item.link);
    kept.push({ ...item });
  }
  return kept;
}

test('dedupeAndSort: hızlı yol, önceki yöntemle birebir aynı sonucu verir', () => {
  const items = feed(300);
  const fast = dedupeAndSort(items);
  assert.deepEqual(fast, referenceDedupe(items));
  assert.ok(fast.length < items.length, 'kopyalar ayıklanmalı');
});

/** En iyi 5 denemenin süresi (ms): makinenin anlık yükünden etkilenmesin diye. */
function bestOf(run: () => void): number {
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    run();
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

test('dedupeAndSort: başlıklar her karşılaştırmada yeniden işlenmez (yenilemede donma olmaz)', () => {
  const items = feed(300);
  const slow = bestOf(() => referenceDedupe(items));
  const fast = bestOf(() => dedupeAndSort(items));
  // Aynı makinede kıyas: hızlı yol bu listede ~8 kat önde (gerçek Google Haberler beslemesinde ~35 kat;
  // telefonda eski yöntem yenilemeyi 0,5–1 sn donduruyordu). 3 kat güvenli bir alt sınırdır.
  assert.ok(fast * 3 < slow, `hızlı yol ${fast.toFixed(2)} ms, eski yöntem ${slow.toFixed(2)} ms`);
});

const APP = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

test('App: sekme ekranları memo ile sarılı; sekme değişince gizli ekranlar yeniden çizilmez', () => {
  const screens = [...APP.matchAll(/<([A-Z]\w*Screen)\b/g)].map((m) => m[1]);
  assert.ok(screens.length >= 7, 'ekranlar bulunamadı');
  for (const name of new Set(screens)) {
    assert.match(APP, new RegExp(`const ${name} = memo\\(${name}Base\\)`), `${name} memo ile sarılmalı`);
  }
  // memo'nun işe yaraması için ekranlara her çizimde yeni oluşturulan işlev verilmemeli.
  assert.doesNotMatch(APP, /<\w+Screen[^>]*=\{\(\)\s*=>/, 'ekran özelliklerinde satır içi işlev olmamalı');
});

test('App: sekme çubuğu dokunuşa anında, ekran içeriği ertelenmiş değerle güncellenir', () => {
  assert.match(APP, /const tab = useDeferredValue\(pressedTab\)/);
  assert.match(APP, /const showSettings = useDeferredValue\(settingsPressed\)/);
  assert.match(APP, /active=\{settingsPressed \? null : pressedTab\}/);
});
