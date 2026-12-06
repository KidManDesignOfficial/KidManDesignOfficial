// "Çay Hasadı" mini oyunu: bahçe kurulumu, büyüme evreleri, kesme, seri, altın filiz, yağmur, işçiler ve sayfa.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HARVEST_ENGINE_JS } from '../src/harvest/harvestEngine.ts';
import { HARVEST_PAGE_JS, harvestHtml, sanitizeBest } from '../src/harvest/harvestPage.ts';

type Bush = { id: number; x: number; y: number; r: number; row: number; growth: number; speed: number; gold: boolean; shoots: unknown[] };
type Tally = { kg: number; fresh: number; coarse: number; early: number; gold: number; bestStreak: number; workers: number; crewKg: number; wages: number };
type Worker = { id: number; x: number; y: number; mode: string; target: number | null; carried: number };
type Game = { w: number; h: number; t: number; left: number; over: boolean; raining: boolean; bushes: Bush[]; workers: Worker[]; tally: Tally; goldT: number };
type Pt = { x: number; y: number };
type Ev = { type: string; id?: number; kg?: number; crew?: boolean; stage?: string };

const E: any = new Function(`${HARVEST_ENGINE_JS}; return HarvestEngine;`)();

const zoneOf = (b: Bush): { cx: number; cy: number; radius: number } => E.cutZone(b);
/** Çalının filiz bölgesinden kısa bir sürüş. */
function swipe(g: Game, b: Bush, stroke = E.newStroke()) {
  const z = zoneOf(b);
  return E.cut(g, stroke, { x: z.cx - 2, y: z.cy }, { x: z.cx + 2, y: z.cy });
}

test('motor metni: ters tırnak ve dolar-süslü parantez içermez (gömülebilir)', () => {
  for (const s of [HARVEST_ENGINE_JS, HARVEST_PAGE_JS]) {
    assert.ok(!s.includes('`'));
    assert.ok(!s.includes('${'));
  }
});

test('bahçe: çalılar alanın içinde, üst üste binmez, aynı tohumla aynıdır, arka sıralar küçüktür', () => {
  for (const [w, h] of [
    [320, 480],
    [393, 660],
    [800, 1000],
  ]) {
    const g: Bush[] = E.makeGarden(w, h, 7);
    assert.ok(g.length >= 10, `${w}: en az 10 çalı`);
    for (const b of g) {
      assert.ok(b.x - b.r >= 0 && b.x + b.r <= w, 'yatayda içeride');
      assert.ok(b.y - b.r * 1.2 >= 0 && b.y + b.r * 0.62 <= h + 0.5, 'dikeyde içeride');
      assert.ok(b.shoots.length >= 5 && b.shoots.length <= 7, '5–7 sürgün');
    }
    for (let i = 0; i < g.length; i++)
      for (let j = i + 1; j < g.length; j++) {
        const a = g[i];
        const b = g[j];
        if (a.row === b.row) assert.ok(Math.abs(a.x - b.x) >= a.r + b.r - 0.5, 'aynı sırada binmez');
        else assert.ok(Math.abs(a.y - b.y) >= Math.max(a.r, b.r) * 1.2, 'sıralar ayrık');
      }
    const rows = [...new Set(g.map((b) => b.row))];
    const rOf = (row: number) => g.find((b) => b.row === row)!.r;
    assert.ok(rOf(rows[0]) < rOf(rows[rows.length - 1]), 'perspektif: arka sıra daha küçük');
    assert.deepEqual(
      E.makeGarden(w, h, 7).map((b: Bush) => [b.x, b.y, b.growth]),
      g.map((b) => [b.x, b.y, b.growth]),
    );
  }
});

test('evreler ve ürün: tomurcuk boşa, iki yaprak en değerli, sert yaprak az; altın 3 kat', () => {
  assert.equal(E.stageOf(0.3), 'young');
  assert.equal(E.stageOf(E.READY), 'fresh');
  assert.equal(E.stageOf(1), 'fresh');
  assert.equal(E.stageOf(E.COARSE), 'coarse');
  assert.equal(E.yieldOf(0.3, false), 0);
  assert.ok(E.yieldOf(1, false) > E.yieldOf(0.65, false), 'tam olgunluk daha çok');
  assert.ok(E.yieldOf(1, false) > E.yieldOf(1.9, false), 'sert yaprak daha az');
  assert.ok(Math.abs(E.yieldOf(1, true) - 3 * E.yieldOf(1, false)) < 1e-9);
  assert.equal(E.yieldOf(1.9, true), E.yieldOf(1.9, false), 'altın yalnızca tazeyken değerli');
});

test('kesme: bölgeden geçen çalı kesilir, filizi sıfırlanır, aynı sürüşte bir kez; seri ürünü artırır', () => {
  const g: Game = E.createGame(393, 660, 3);
  const [a, b] = g.bushes;
  a.growth = 1;
  b.growth = 1;
  const stroke = E.newStroke();
  const c1 = swipe(g, a, stroke);
  assert.equal(c1.length, 1);
  assert.equal(a.growth, 0);
  assert.equal(swipe(g, a, stroke).length, 0, 'aynı sürüşte ikinci kez kesilmez');
  const c2 = swipe(g, b, stroke);
  assert.ok(c2[0].kg > c1[0].kg, 'seri ikinci kesimi artırır');
  assert.equal(c2[0].streak, 2);
  assert.equal(g.tally.fresh, 2);
  assert.equal(g.tally.bestStreak, 2);
  assert.ok(Math.abs(g.tally.kg - c1[0].kg - c2[0].kg) < 1e-9);
  // Uzaktan geçen iz kesmez
  const far: Pt = { x: -500, y: -500 };
  assert.equal(E.cut(g, E.newStroke(), far, { x: -400, y: -500 }).length, 0);
  // Genç filiz: erken sayılır, kilo yok
  const c = g.bushes[2];
  c.growth = 0.2;
  const early = swipe(g, c);
  assert.equal(early[0].stage, 'young');
  assert.equal(g.tally.early, 1);
});

test('büyüme, bereket yağmuru, altın filiz ve tur sonu', () => {
  const g: Game = E.createGame(393, 660, 11);
  for (const b of g.bushes) b.growth = 0;
  const evs: Ev[] = [];
  let rainGrowth = 0;
  let dryGrowth = 0;
  while (!g.over) {
    const b0 = g.bushes[0];
    const before = b0.growth;
    const ev: Ev[] = E.step(g, 0.1);
    evs.push(...ev);
    if (b0.growth < E.MAX_G && before > 0) {
      if (g.raining) rainGrowth += b0.growth - before;
      else dryGrowth += b0.growth - before;
    }
    // Altın filiz kesilmezse kabalaşınca kaybolur; testte büyümeyi sık sık sıfırla.
    if (g.t % 3 < 0.1) for (const b of g.bushes) if (!b.gold) b.growth = 0;
  }
  assert.equal(evs.filter((e) => e.type === 'rain').length, 1, 'bir kez yağar');
  assert.equal(evs.filter((e) => e.type === 'rainEnd').length, 1);
  assert.ok(evs.some((e) => e.type === 'gold'), 'altın filiz çıkar');
  assert.equal(evs.filter((e) => e.type === 'end').length, 1);
  assert.equal(g.left, 0);
  assert.deepEqual(E.step(g, 1), [], 'bitince ilerlemez');
  assert.ok(rainGrowth > 0 && dryGrowth > 0);

  // Altın filiz tazeyken kesilince üç kat ve sayılır
  const h: Game = E.createGame(393, 660, 5);
  const gb = h.bushes[4];
  gb.gold = true;
  gb.growth = 1;
  const cut = swipe(h, gb);
  assert.equal(cut[0].gold, true);
  assert.equal(h.tally.gold, 1);
  assert.equal(gb.gold, false);
  assert.ok(Math.abs(cut[0].kg - E.yieldOf(1, true)) < 1e-9);
});

test('işçiler: en çok 8, artan yevmiye, kilo yetmezse alınmaz, sepetten düşer', () => {
  assert.equal(E.MAX_WORKERS, 8);
  for (let i = 1; i < E.MAX_WORKERS; i++) assert.ok(E.hireCost(i) >= E.hireCost(i - 1), 'yevmiye azalmaz');
  assert.equal(E.hireCost(E.MAX_WORKERS), null);
  const g: Game = E.createGame(393, 660, 2);
  assert.equal(E.hire(g), false, 'boş sepetle alınmaz');
  g.tally.kg = 100;
  for (let i = 0; i < E.MAX_WORKERS; i++) assert.equal(E.hire(g), true);
  assert.equal(E.hire(g), false, 'ekip tam');
  assert.equal(g.workers.length, 8);
  const wages = E.WAGES.reduce((s: number, v: number) => s + v, 0);
  assert.ok(Math.abs(g.tally.kg - (100 - wages)) < 1e-9);
  assert.equal(g.tally.wages, wages);
  // Hepsi bahçenin altından, alanın içinde girer
  for (const w of g.workers) assert.ok(w.x > 0 && w.x < g.w);
});

test('işçiler yürür, keser, aynı çalıya iki işçi gitmez; altın filize dokunmaz', () => {
  const g: Game = E.createGame(393, 660, 9);
  g.tally.kg = 50;
  for (let i = 0; i < 6; i++) E.hire(g);
  const gold = g.bushes[1];
  gold.gold = true;
  let cuts = 0;
  for (let s = 0; s < 200; s++) {
    gold.growth = 1; // altın filiz hep taze kalsın
    gold.gold = true;
    const ev: Ev[] = E.step(g, 0.05);
    const targets = g.workers.filter((w) => w.target !== null).map((w) => w.target);
    assert.equal(new Set(targets).size, targets.length, 'hedefler ayrı');
    for (const e of ev) if (e.type === 'cut') {
      cuts++;
      assert.equal(e.crew, true);
      assert.notEqual(e.id, gold.id, 'altın filiz oyuncuya kalır');
      assert.ok((e.kg ?? 0) > 0);
    }
  }
  assert.ok(cuts >= 6, `işçiler kesti (${cuts})`);
  assert.ok(g.tally.crewKg > 0);
  assert.ok(g.workers.some((w) => w.carried > 0), 'küfe doluyor');
  for (const w of g.workers) assert.ok(w.x >= -1 && w.x <= g.w + 1 && w.y >= 0 && w.y <= g.h + 10, 'işçi alanda');
});

test('denge: erken tutulan ekip kâr eder; 8 işçiye kadar alınabilir', () => {
  function run(maxWorkers: number, seed: number, every: number) {
    const g: Game = E.createGame(393, 640, seed);
    let next = 0;
    while (!g.over) {
      E.step(g, 0.05);
      if (g.t >= next) {
        next = g.t + every;
        const b = g.bushes.filter((x) => E.stageOf(x.growth) === 'fresh').sort((p, q) => q.growth - p.growth)[0];
        if (b) swipe(g, b);
      }
      if (g.tally.workers < maxWorkers) E.hire(g);
    }
    return g.tally;
  }
  let solo = 0;
  let crew5 = 0;
  let crew8 = 0;
  let profit8 = 0;
  for (let s = 1; s <= 10; s++) {
    solo += run(0, s, 2).kg;
    crew5 += run(5, s, 2).kg;
    const t8 = run(8, s, 2);
    crew8 += t8.kg;
    profit8 += t8.crewKg - t8.wages;
    assert.equal(t8.workers, 8, 'tüm ekip kurulabildi');
  }
  assert.ok(crew5 > solo * 1.5, `5 işçi belirgin kazandırır (${solo / 10} → ${crew5 / 10})`);
  assert.ok(crew8 > solo, 'tam ekip de tek başına oynamaktan iyi');
  assert.ok(profit8 > 0, 'tam ekip ortalamada kendini çıkarır');
});

test('oyun sonu yorumu ve rekor okuma', () => {
  const t: Tally = E.emptyTally();
  assert.match(E.verdict(t), /büyüsün/);
  assert.match(E.verdict({ ...t, kg: 2, early: 5, fresh: 1 }), /aceleci/);
  assert.match(E.verdict({ ...t, kg: 2, coarse: 5, fresh: 1 }), /sertleşmiş/);
  assert.match(E.verdict({ ...t, kg: 40, fresh: 50, coarse: 2 }), /Usta/);
  assert.equal(sanitizeBest(12.5), 12.5);
  for (const bad of [-1, 0, Number.NaN, Infinity, '5', null, undefined, 1e9]) assert.equal(sanitizeBest(bad), 0);
});

test('sayfa HTML: güvenli gömme, dış adres yok, betikler sözdizimsel olarak geçerli', () => {
  const html = harvestHtml({ best: 12.3, price: 23.5 });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!/https?:\/\//.test(html), 'dış adres yok');
  assert.ok(html.includes('window.__HARVEST_OPTS={"best":12.3,"price":23.5,"debug":false}'));
  // "<" kaçırılır (betik kapatma saldırısı yok)
  const evil = harvestHtml({ best: 1, price: 2 }).includes('</script><script>');
  assert.equal(evil, false);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 3);
  for (const s of scripts) assert.doesNotThrow(() => new Function(s), 'sözdizimi geçerli');
  assert.equal(sanitizeBest(JSON.parse(harvestHtml({ best: -4, price: 1 }).match(/__HARVEST_OPTS=(\{[^<]*?\});/)![1]).best), 0);
});
