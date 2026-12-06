// "Çay Bahçem" kafe oyunu: kurallar, ekonomi, yol bulma, simülasyon ve kayıt.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CAFE_ENGINE_JS } from '../src/cafe/cafeEngine.ts';
import { CAFE_PAGE_JS, cafeHtml, readCafeProgress } from '../src/cafe/cafePage.ts';

// Sayfadaki kural kodu metin olarak tutulur; burada aynen çalıştırılır.
const E: any = new Function(`${CAFE_ENGINE_JS}; return CafeEngine;`)();

function seq(seed = 7) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff);
}

type Ev = { type: string; [k: string]: unknown };

/** Açgözlü oyuncu: bekleyen siparişi hazırlar, oturan her müşteriye dokunur. */
function botTurn(w: any) {
  const need = E.demand(w);
  for (const id of E.unlocked(w.save)) if (need[id] > 0) E.prep(w, id);
  for (const c of w.customers) if (c.state === 'order') E.tap(w, c.id);
}

/** Bir günü sonuna kadar oynatır; `act` her 0,25 sn'de bir çağrılır. */
function playDay(save: unknown, act: ((w: any) => void) | null, seed = 7) {
  const w = E.createWorld(save, seq(seed));
  const events: Ev[] = [];
  let t = 0;
  while (!w.ended && t < 400) {
    if (act && Math.round(t * 100) % 25 === 0) act(w);
    events.push(...E.step(w, 0.05));
    t += 0.05;
  }
  return { w, events, t };
}

test('kayıt: bozuk veri varsayılana döner, sınırlar uygulanır, bilinmeyen alan atılır', () => {
  const d = E.sanitize(null);
  assert.equal(d.money, 0);
  assert.equal(d.day, 1);
  assert.equal(d.sat, 70);
  assert.equal(E.tableCount(d), 2);
  assert.deepEqual(E.unlocked(d), ['cay']);
  const s = E.sanitize({ money: -5, day: 0, sat: 900, lv: { masa: 99, simit: 1, hack: 5 }, muted: 'evet', extra: 1 });
  assert.equal(s.money, 0);
  assert.equal(s.day, 1);
  assert.equal(s.sat, 100);
  assert.equal(s.lv.masa, 4, 'en çok 4 ek masa');
  assert.equal(s.lv.simit, 1);
  assert.equal(s.lv.hack, undefined);
  assert.equal(s.muted, false);
  assert.equal(s.extra, undefined);
  for (const bad of ['x', 5, [], { money: NaN, day: Infinity }]) assert.equal(E.sanitize(bad).money, 0);
});

test('dükkân: para yetmezse alınmaz, seviye artar, son seviyede biter; menü ve kapasite açılır', () => {
  let s = E.sanitize({ money: 1000 });
  assert.equal(E.buy(E.sanitize({ money: 100 }), 'simit'), null, 'para yetmez');
  assert.equal(E.buy(s, 'yok'), null);
  s = E.buy(s, 'simit');
  assert.equal(s.money, 880);
  assert.deepEqual(E.unlocked(s), ['cay', 'simit']);
  assert.equal(E.cost(s, 'simit'), null, 'menü öğesi bir kez alınır');
  s = E.buy(s, 'masa');
  assert.equal(E.tableCount(s), 3);
  assert.equal(E.cost(s, 'masa'), 300, 'masa fiyatı artar');
  const rich = E.sanitize({ money: 1e6 });
  let r = rich;
  for (let i = 0; i < 10; i++) r = E.buy(r, 'masa') ?? r;
  assert.equal(E.tableCount(r), 6, 'en çok 6 masa');
  r = E.buy(E.buy(E.buy(r, 'ates'), 'ates'), 'ates');
  assert.ok(Math.abs(E.prepTime(r, 'borek') - 5 * 0.85 ** 3) < 1e-9);
  assert.equal(E.slots(E.buy(E.buy(r, 'demlik'), 'demlik'), 'semaver'), 3);
  assert.equal(E.carryCap(E.buy(r, 'tepsi')), 2);
  // Alınan nesne kopyadır; eski kayıt değişmez.
  assert.equal(rich.money, 1e6);
  // Her yükseltmenin fiyatları artan sırada ve pozitif.
  for (const u of E.UPGRADES) for (let i = 0; i < u.costs.length; i++) assert.ok(u.costs[i] > 0 && (i === 0 || u.costs[i] > u.costs[i - 1]), u.id);
});

test('ödeme ve dekor: hızlı servis ve süsler bahşişi artırır', () => {
  const s = E.sanitize({ sat: 100 });
  const slow = E.pay(s, ['cay'], 0);
  const fast = E.pay(s, ['cay'], 1);
  assert.equal(slow.base, 15);
  assert.ok(fast.tip > slow.tip);
  const fancy = E.sanitize({ sat: 100, lv: { cicek: 1, kemence: 1, ortu: 1 } });
  assert.ok(E.pay(fancy, ['muhlama', 'cay'], 1).tip > E.pay(s, ['muhlama', 'cay'], 1).tip);
  assert.ok(E.patienceMult(fancy) > E.patienceMult(s));
  assert.equal(E.pay(s, ['borek', 'sutlac'], 0.5).base, 95);
});

test('zorluk: günler ilerledikçe müşteri sıklaşır, sabır azalır, ikili sipariş ve kalabalık gelir', () => {
  const d1 = E.dayConfig(1), d6 = E.dayConfig(6), d30 = E.dayConfig(30);
  assert.ok(d6.spawnEvery < d1.spawnEvery && d6.patience < d1.patience);
  assert.equal(d1.combo, 0);
  assert.equal(d1.pair, 0);
  assert.ok(d6.combo > 0 && d6.pair > 0);
  assert.ok(d30.spawnEvery >= 2.6 && d30.patience >= 15, 'alt sınırlar');
  assert.equal(E.dayConfig(2).weather, 'rain');
  // Yalnız çay açıkken sipariş hep tek çay; açık menüden farklı iki ürün gelebilir.
  const rnd = seq(3);
  for (let i = 0; i < 50; i++) assert.deepEqual(E.pickOrder(E.sanitize(null), 9, rnd), ['cay']);
  const full = E.sanitize({ lv: { simit: 1, borek: 1, muhlama: 1, sutlac: 1 } });
  const seen = new Set<string>();
  let pairs = 0;
  for (let i = 0; i < 400; i++) {
    const o = E.pickOrder(full, 6, rnd);
    o.forEach((x: string) => seen.add(x));
    if (o.length === 2) {
      pairs++;
      assert.notEqual(o[0], o[1]);
    }
  }
  assert.equal(seen.size, 5, 'bütün menü sipariş edilir');
  assert.ok(pairs > 80 && pairs < 300, `ikili sipariş oranı makul (${pairs}/400)`);
});

test('yol bulma: kapıdan her taburesine, tezgâhtan her masaya ve geri, masalara çarpmadan', () => {
  const L = E.LAYOUT;
  for (let i = 0; i < 6; i++) {
    const s = E.seat(i), sp = E.servePoint(i);
    for (const [a, b] of [
      [L.inGate, s],
      [s, L.inGate],
      [L.pick, sp],
      [sp, L.pick],
    ])
      assert.ok(E.routeClear(a, E.route(a, b)), `masa ${i}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
    for (let j = 0; j < 6; j++) assert.ok(E.routeClear(E.servePoint(j), E.route(E.servePoint(j), sp)), `servis ${j} → ${i}`);
  }
  // Kuyruk ve giriş kafenin dışında, taş yol üzerinde.
  for (const q of L.queue) assert.ok(q.x > 8);
  assert.ok(L.spawn.x > 11);
});

test('hazırlık: istasyon ve tezgâh sınırı; pişen ürün tezgâha gelir', () => {
  const w = E.createWorld(E.sanitize(null), seq());
  assert.equal(E.prep(w, 'simit'), 'locked');
  assert.equal(E.prep(w, 'cay'), 'ok');
  assert.equal(E.prep(w, 'cay'), 'busy', 'tek demlik');
  let ready: Ev | undefined;
  for (let i = 0; i < 80 && !ready; i++) ready = E.step(w, 0.05).find((e: Ev) => e.type === 'ready');
  assert.equal(ready?.item, 'cay');
  assert.equal(w.tray.cay, 1);
  // Tezgâh dolunca yeni hazırlık başlamaz.
  w.tray = { cay: E.TRAY_CAP };
  assert.equal(E.prep(w, 'cay'), 'full');
});

test('döngü: müşteri gelir, oturur, sipariş verir; servis edilince yer, öder ve gider', () => {
  const w = E.createWorld(E.sanitize(null), seq(11));
  const all: Ev[] = [];
  const until = (pred: () => boolean, max = 30) => {
    for (let t = 0; t < max && !pred(); t += 0.05) all.push(...E.step(w, 0.05));
    assert.ok(pred(), 'beklenen durum oluşmadı');
  };
  until(() => w.customers.some((c: { state: string }) => c.state === 'order'));
  const c = w.customers.find((x: { state: string }) => x.state === 'order');
  assert.ok(c.table >= 0 && c.table < 2);
  assert.deepEqual(c.items.map((i: { id: string }) => i.id), ['cay']);
  // Hazır değilken dokunmak: çaycı tezgâhta bekler, eksik ürün bildirilir.
  const r = E.tap(w, c.id);
  assert.equal(r.ok, true);
  assert.deepEqual(r.missing, ['cay']);
  assert.equal(E.tap(w, c.id).ok, false, 'aynı sipariş iki kez listeye girmez');
  until(() => w.waiter.waiting);
  E.prep(w, 'cay');
  const before = w.save.money;
  until(() => c.state === 'eat');
  assert.ok(all.some((e) => e.type === 'served' && e.id === c.id));
  until(() => c.state === 'leave');
  const coin = all.find((e) => e.type === 'coin' && e.id === c.id);
  assert.ok(coin && (coin.amount as number) >= 15);
  assert.equal(w.save.money, before + (coin!.amount as number));
  assert.notEqual(w.seats[c.table], c.id, 'masa boşalır (sıradaki müşteri oturabilir)');
  assert.equal(c.mood, 1);
});

test('sabır: ilgilenilmeyen müşteri kızıp gider, memnuniyet düşer; gün yine biter', () => {
  const { w, events, t } = playDay(E.sanitize(null), null);
  assert.ok(w.ended && t < 200, 'gün kendiliğinden kapanır');
  assert.equal(w.stats.served, 0);
  assert.ok(w.stats.lost >= 5);
  assert.ok(events.some((e) => e.type === 'angry'));
  assert.ok(w.save.sat < 70);
  assert.equal(w.save.money, 0);
  assert.equal(w.save.day, 2);
  const end = events.find((e) => e.type === 'dayEnd');
  assert.equal(end?.day, 1);
});

test('kapı: masalar doluyken müşteri kapıda sıraya girer, sıra dolunca geri döner', () => {
  // Hiç servis yok, çok sık müşteri: sıra dolar.
  const w = E.createWorld(E.sanitize({ day: 30 }), seq(5));
  const ev: Ev[] = [];
  for (let t = 0; t < 40; t += 0.05) ev.push(...E.step(w, 0.05));
  assert.ok(ev.some((e) => e.type === 'turned'), 'geri dönen müşteri');
  const queued = w.customers.filter((c: { state: string }) => c.state === 'queue');
  assert.ok(queued.length <= 3);
  const seated = w.customers.filter((c: { table: number; state: string }) => c.table >= 0 && c.state !== 'leave');
  assert.ok(seated.length <= 2, 'masa sayısından fazla oturan yok');
});

test('bot oyuncu: ilk gün kâr eder, kimseyi kızdırmaz; 10 gün boyunca ilerleme dengeli', () => {
  const day1 = playDay(E.sanitize(null), botTurn);
  assert.ok(day1.w.stats.served >= 8, `ağırlanan ${day1.w.stats.served}`);
  assert.equal(day1.w.stats.lost, 0);
  assert.ok(day1.w.save.money >= 120, `ilk gün kasası ${day1.w.save.money} (simit 120 TL)`);

  // Her gün sonunda en ucuz yükseltmeyi alan bot.
  let save = E.sanitize(null);
  const log: string[] = [];
  for (let d = 1; d <= 10; d++) {
    const r = playDay(save, botTurn, d);
    save = r.w.save;
    for (;;) {
      const options = E.UPGRADES.map((u: { id: string }) => ({ id: u.id, c: E.cost(save, u.id) })).filter(
        (o: { c: number | null }) => o.c !== null && o.c <= save.money,
      );
      if (!options.length) break;
      options.sort((a: { c: number }, b: { c: number }) => a.c - b.c);
      save = E.buy(save, options[0].id);
    }
    log.push(`gün ${d}: ${r.w.stats.served} müşteri, ${r.w.stats.lost} kızgın, ${r.w.stats.earned} TL`);
    assert.ok(Number.isFinite(save.money) && save.money >= 0);
  }
  assert.equal(save.day, 11);
  assert.ok(E.unlocked(save).length >= 4, `10 günde en az 4 lezzet açılır (${E.unlocked(save)})\n${log.join('\n')}`);
  assert.ok(E.tableCount(save) >= 5, `masa ${E.tableCount(save)}`);
  assert.ok(save.sat >= 60, `memnuniyet ${save.sat}\n${log.join('\n')}`);
});

test('dayanıklılık: rastgele dokunuşlarla 12 gün; tutarsız durum yok', () => {
  const rnd = seq(99);
  let save = E.sanitize({ money: 5000 });
  for (const id of ['simit', 'borek', 'muhlama', 'sutlac', 'tepsi', 'masa']) save = E.buy(save, id) ?? save;
  for (let d = 0; d < 12; d++) {
    const { w, t } = playDay(save, (world) => {
      if (rnd() < 0.5) E.prep(world, E.ITEMS[Math.floor(rnd() * 5)]);
      const cs = world.customers;
      if (cs.length && rnd() < 0.5) E.tap(world, cs[Math.floor(rnd() * cs.length)].id);
      // Gün ortasında masa almak da güvenli olmalı.
      if (rnd() < 0.01) world.save = E.buy(world.save, 'masa') ?? world.save;
      const ids = new Set();
      for (let i = 0; i < 6; i++) if (world.seats[i]) {
        assert.ok(!ids.has(world.seats[i]), 'bir müşteri iki masada');
        ids.add(world.seats[i]);
        const c = world.customers.find((x: { id: number }) => x.id === world.seats[i]);
        assert.ok(c && c.table === i, 'masa kaydı müşteriyle tutarlı');
      }
      assert.ok(E.trayTotal(world) + world.cooking.length <= E.TRAY_CAP + world.waiter.carry.length);
      assert.ok(world.waiter.carry.length <= E.carryCap(world.save));
      for (const c of world.customers) assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y));
    }, d + 1);
    assert.ok(w.ended, `gün ${d + 1} bitti (${t.toFixed(0)} sn)`);
    save = w.save;
  }
  assert.ok(Number.isFinite(save.money));
});

test('sayfa: HTML kuralları ve sayfa kodunu içerir, sözdizimi geçerli; kayıt güvenle gömülür', () => {
  assert.doesNotThrow(() => new Function(CAFE_PAGE_JS));
  const html = cafeHtml({ save: { money: 5, note: '</script><script>alert(1)</script>' } });
  assert.ok(html.includes('var CafeEngine'));
  assert.ok(!html.includes('</script><script>alert'), 'kayıttaki metin betiği kapatamaz');
  assert.ok(!/https?:\/\//.test(html.replace(/<meta[^>]*>/g, '')), 'harici kaynak yok');
  assert.ok(/<canvas id="c"/.test(html));
});

test('Çay sekmesi kartı: kayıttan gün ve kasa okunur, bozuk kayıt yok sayılır', () => {
  assert.deepEqual(readCafeProgress({ day: 4, money: 820.7, lv: {} }), { day: 4, money: 820 });
  assert.equal(readCafeProgress(null), null);
  assert.equal(readCafeProgress({ day: 1, money: 0 }), null, 'hiç oynanmamış');
  assert.equal(readCafeProgress({ day: 'x', money: -1 }), null);
  // Motorun doğrulamasıyla aynı sınırlar.
  const raw = { day: 3, money: 2e12 };
  assert.deepEqual(readCafeProgress(raw), { day: E.sanitize(raw).day, money: E.sanitize(raw).money });
});
