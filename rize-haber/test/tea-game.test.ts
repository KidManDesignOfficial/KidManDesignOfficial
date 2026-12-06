// "Çay Hasadı" mini oyunu: bahçe kurulumu, büyüme, kesme, ürün ve seri.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  COARSE,
  EMPTY_TALLY,
  MAX_WORKERS,
  READY,
  WORKER_CUT_SECONDS,
  WORKER_SHARE,
  addCrewCuts,
  addCuts,
  cutAlong,
  cutZone,
  distanceToSegment,
  grow,
  hire,
  hireCost,
  makeGarden,
  newStroke,
  sanitizeBest,
  spawnWorker,
  stageOf,
  stepWorkers,
  verdict,
  yieldOf,
  type Bush,
  type Tally,
  type Worker,
} from '../src/teaGame.ts';

test('bahçe: çalılar alanın içinde, üst üste binmez, aynı tohumla aynıdır', () => {
  for (const [w, h] of [
    [320, 520],
    [393, 700],
    [800, 1100],
  ]) {
    const g = makeGarden(w, h, 7, { top: 60 });
    assert.ok(g.length >= 10, `${w}: en az 10 çalı`);
    for (const b of g) {
      assert.ok(b.x - b.r >= 0 && b.x + b.r <= w, `${w}: yatayda içeride`);
      assert.ok(b.y - b.r >= 60 && b.y + b.r * 0.6 <= h, `${w}: dikeyde içeride`);
      assert.ok(b.growth > 0 && b.growth < COARSE, 'başlangıçta kaba filiz yok');
    }
    for (const a of g)
      for (const b of g) if (a.id < b.id && a.row === b.row) assert.ok(Math.abs(a.x - b.x) >= a.r + b.r, 'aynı sırada çakışma yok');
  }
  assert.deepEqual(makeGarden(393, 700, 3), makeGarden(393, 700, 3));
  assert.notDeepEqual(makeGarden(393, 700, 3), makeGarden(393, 700, 4));
});

test('büyüme: zamanla artar, üst sınırda durur; evreler sırayla', () => {
  const b: Bush = { id: 0, x: 50, y: 50, r: 30, row: 0, growth: 0, speed: 1 };
  assert.equal(stageOf(0), 'young');
  assert.equal(stageOf(READY), 'fresh');
  assert.equal(stageOf(COARSE), 'coarse');
  const later = grow([b], 3)[0];
  assert.ok(later.growth > 0.5 && later.growth < 0.7);
  assert.equal(grow([b], 100)[0].growth, 2);
  assert.equal(grow([b], 0)[0], b, 'dt = 0 değiştirmez');
});

test('ürün: genç 0, taze en çok tam olgunlukta, kaba az', () => {
  assert.equal(yieldOf(0.3), 0);
  assert.ok(yieldOf(1) > yieldOf(0.65));
  assert.ok(yieldOf(1) > yieldOf(1.4));
  assert.ok(yieldOf(1.6) < yieldOf(0.65), 'kaba yaprak tazeden azdır');
  assert.ok(yieldOf(1.6) > 0);
});

test('kesme: iz filiz bölgesinden geçen çalıları keser, bir sürüşte bir kez; kesilen baştan büyür', () => {
  const bushes: Bush[] = [
    { id: 0, x: 60, y: 100, r: 30, row: 0, growth: 1, speed: 1 },
    { id: 1, x: 140, y: 100, r: 30, row: 0, growth: 1, speed: 1 },
    { id: 2, x: 220, y: 300, r: 30, row: 1, growth: 1, speed: 1 },
  ];
  const zoneY = cutZone(bushes[0]).cy;
  const stroke = newStroke();
  const first = cutAlong(bushes, { x: 20, y: zoneY }, { x: 180, y: zoneY }, stroke);
  assert.deepEqual(first.cuts.map((c) => c.id), [0, 1]);
  assert.equal(first.bushes[0].growth, 0);
  assert.equal(first.bushes[2].growth, 1, 'izin dışındaki çalıya dokunulmaz');
  // Seri: ikinci taze çalı %10 fazla verir.
  assert.ok(Math.abs(first.cuts[1].kg - first.cuts[0].kg * 1.1) < 1e-9);
  // Aynı sürüşte geri gelmek yeniden kesmez.
  const again = cutAlong(first.bushes, { x: 180, y: zoneY }, { x: 20, y: zoneY }, stroke);
  assert.equal(again.cuts.length, 0);
  assert.equal(again.bushes, first.bushes, 'kesim yoksa aynı dizi döner (gereksiz çizim yok)');
  // Çalının altından (gövdeden) geçmek filizi kesmez.
  const low = cutAlong(bushes, { x: 20, y: 100 + 30 }, { x: 260, y: 100 + 30 }, newStroke());
  assert.equal(low.cuts.length, 0);
});

test('sayaç ve yorum', () => {
  const stroke = newStroke();
  const t = addCuts(
    EMPTY_TALLY,
    [
      { id: 0, x: 0, y: 0, stage: 'fresh', kg: 0.5 },
      { id: 1, x: 0, y: 0, stage: 'young', kg: 0 },
      { id: 2, x: 0, y: 0, stage: 'coarse', kg: 0.15 },
    ],
    { ...stroke, fresh: 1 },
  );
  assert.deepEqual(t, { ...EMPTY_TALLY, kg: 0.65, fresh: 1, coarse: 1, early: 1, bestStreak: 1 });
  assert.equal(addCuts(t, [], stroke), t);
  assert.match(verdict(EMPTY_TALLY), /büyüsün/);
  assert.match(verdict({ ...EMPTY_TALLY, kg: 1, fresh: 1, early: 4, bestStreak: 1 }), /aceleci/);
  assert.match(verdict({ ...EMPTY_TALLY, kg: 2, fresh: 2, coarse: 5, bestStreak: 1 }), /kabalaşmış/);
  assert.match(verdict({ ...EMPTY_TALLY, kg: 15, fresh: 40, coarse: 2, early: 1, bestStreak: 5 }), /Usta/);
  assert.equal(distanceToSegment({ x: 0, y: 5 }, { x: -10, y: 0 }, { x: 10, y: 0 }), 5);
  assert.equal(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 }), 5);
  assert.equal(sanitizeBest(12.5), 12.5);
  for (const bad of [null, -1, NaN, '5', 1e9]) assert.equal(sanitizeBest(bad), 0);
});

test('işçi alma: yevmiye sepetten düşer, artarak gider, en çok 3 işçi', () => {
  assert.deepEqual([0, 1, 2, 3].map(hireCost), [1.5, 3, 5, null]);
  assert.equal(hire({ ...EMPTY_TALLY, kg: 1.4 }), null, 'kilo yetmezse alınmaz');
  let t: Tally | null = { ...EMPTY_TALLY, kg: 20 };
  for (let i = 0; i < MAX_WORKERS; i++) t = hire(t!);
  assert.deepEqual(t, { ...EMPTY_TALLY, kg: 10.5, workers: 3, wages: 9.5 });
  assert.equal(hire(t!), null, 'dördüncü işçi yok');
  const c = addCrewCuts(t!, [{ id: 0, x: 0, y: 0, stage: 'fresh', kg: 0.35 }]);
  assert.ok(Math.abs(c.kg - 10.85) < 1e-9 && Math.abs(c.crewKg - 0.35) < 1e-9);
  assert.equal(c.fresh, 0, 'işçi kesimi oyuncunun sayılarına karışmaz');
});

/** İşçiyi kesim bitene kadar ilerletir. */
function run(workers: Worker[], bushes: Bush[], seconds: number) {
  const cuts = [];
  for (let i = 0; i < seconds * 10; i++) {
    const s = stepWorkers(workers, bushes, 0.1, 100);
    workers = s.workers;
    bushes = s.bushes;
    cuts.push(...s.cuts);
  }
  return { workers, bushes, cuts };
}

test('işçi: olgun filize yürür, keser, payı kadar ürün verir; genç filize dokunmaz', () => {
  const bushes: Bush[] = [
    { id: 0, x: 60, y: 100, r: 30, row: 0, growth: 0.3, speed: 1 },
    { id: 1, x: 300, y: 200, r: 30, row: 0, growth: 0.8, speed: 1 },
  ];
  const w = spawnWorker(0, 400, 300);
  const first = stepWorkers([w], bushes, 0.1, 100);
  assert.equal(first.workers[0].target, 1, 'genç değil olgun filizi seçer');
  assert.equal(first.workers[0].mode, 'walk');
  assert.ok(first.workers[0].y < w.y, 'hedefe doğru yürür');
  const done = run([w], bushes, 6);
  assert.equal(done.cuts.length, 1);
  assert.equal(done.cuts[0].id, 1);
  assert.equal(done.cuts[0].stage, 'fresh');
  assert.ok(done.cuts[0].kg > 0.4 * WORKER_SHARE && done.cuts[0].kg <= 0.5 * WORKER_SHARE, 'payı kadar');
  assert.equal(done.bushes[1].growth, 0);
  assert.equal(done.bushes[0].growth, 0.3, 'genç filiz kesilmez');
  assert.equal(done.workers[0].mode, 'wait', 'iş kalmayınca bekler');
  assert.ok(WORKER_CUT_SECONDS > 0);
});

test('işçi: iki işçi aynı çalıya gitmez; oyuncu hedefi keserse yeni hedef seçer', () => {
  const bushes: Bush[] = [
    { id: 0, x: 100, y: 220, r: 30, row: 0, growth: 0.8, speed: 1 },
    { id: 1, x: 300, y: 220, r: 30, row: 0, growth: 0.8, speed: 1 },
  ];
  const s = stepWorkers([spawnWorker(0, 400, 300), spawnWorker(1, 400, 300)], bushes, 0.1, 100);
  assert.notEqual(s.workers[0].target, s.workers[1].target);
  const lone = stepWorkers([spawnWorker(0, 400, 300)], bushes, 0.1, 100).workers;
  const target = lone[0].target!;
  const cutByPlayer = bushes.map((b) => (b.id === target ? { ...b, growth: 0 } : b));
  const after = stepWorkers(lone, cutByPlayer, 0.1, 100).workers[0];
  assert.notEqual(after.target, target);
  assert.notEqual(after.target, null);
  assert.equal(stepWorkers([], bushes, 0.1, 100).cuts.length, 0);
});

test('işçi: varana kadar kabalaşacak filize gitmez', () => {
  const bushes: Bush[] = [
    // Yakın ama kabalaşmak üzere (varış süresi içinde COARSE'u geçer)
    { id: 0, x: 200, y: 260, r: 30, row: 0, growth: 1.42, speed: 1.2 },
    // Uzak ama varınca hâlâ taze
    { id: 1, x: 200, y: 40, r: 30, row: 0, growth: 0.78, speed: 1 },
  ];
  const s = stepWorkers([spawnWorker(1, 400, 300)], bushes, 0.1, 100);
  assert.equal(s.workers[0].target, 1);
  const done = run([spawnWorker(1, 400, 300)], bushes.slice(1), 5);
  assert.equal(done.cuts[0].stage, 'fresh', 'vardığında filiz hâlâ taze');
});
