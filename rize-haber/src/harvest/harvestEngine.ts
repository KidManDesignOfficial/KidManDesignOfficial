/**
 * "Çay Hasadı" kural motoru (çizim yok). WebView içinde çalışan sayfaya düz JavaScript olarak gömülür;
 * testler aynı metni `new Function` ile çalıştırır. Bu yüzden metinde ters tırnak ve dolar-süslü parantez yoktur.
 *
 * Gerçek çay bitkisi gibi: her çalının budanmış düz tablasının (toplama tablası) üstünden sürgünler çıkar.
 *   - genç  (büyüme < READY):          yalnızca tomurcuk ve kıvrık yaprak; kesilirse boşa gider
 *   - taze  (READY ≤ büyüme < COARSE): "iki yaprak bir tomurcuk"; açık yeşil, en değerli ürün
 *   - kaba  (büyüme ≥ COARSE):         sürgün uzar, 3–4 yaprak açar, yapraklar koyulaşıp sertleşir; az kilo
 * Oyuncu parmağını sürükler; izin geçtiği çalıların filizi kesilir. Tek sürüşte birden çok taze çalı seri yapar.
 * Altın filiz: ara sıra bir çalıda en kaliteli filiz çıkar; tazeyken kesilirse üç kat kilo verir (işçiler dokunmaz).
 * Bereket yağmuru: tur ortasında kısa bir yağmur filizleri hızlandırır.
 * İşçiler (en çok 8): yevmiyesi sepetten peşin düşer; en yakın olgun filize yürüyüp keser.
 *
 * Bütün ölçüler CSS pikselidir; bahçe, oyun alanının boyutuna göre kurulur (alanın sol üstü 0,0).
 */
export const HARVEST_ENGINE_JS = String.raw`
var HarvestEngine = (function () {
  'use strict';

  var ROUND = 60;
  var READY = 0.6, COARSE = 1.45, MAX_G = 2.2, GROW = 0.2;
  var FRESH_KG = 0.5, COARSE_KG = 0.15, STREAK_STEP = 0.1, STREAK_MAX = 0.5;
  var GOLD_MULT = 3, GOLD_FIRST = 7, GOLD_EVERY = 9;
  var RAIN = { start: 24, end: 33, mult: 1.8 };
  var WAGES = [1, 1.5, 2, 2.5, 3, 3, 3.5, 4];
  var MAX_WORKERS = WAGES.length;
  var SHARE = 0.75, CUT_S = 0.6, PICK = 0.75;
  var LOOKS = 8;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function stageOf(g) { return g < READY ? 'young' : g < COARSE ? 'fresh' : 'coarse'; }

  /** Bir kesimin ürünü (kg). Taze filizde tam olgunluğa (1.0) yaklaştıkça artar. */
  function yieldOf(g, gold) {
    var st = stageOf(g);
    if (st === 'young') return 0;
    if (st === 'coarse') return COARSE_KG;
    var peak = 1 - Math.min(1, Math.abs(g - 1) / 0.6) * 0.35;
    return FRESH_KG * peak * (gold ? GOLD_MULT : 1);
  }

  /**
   * Teraslı bahçe: arka sıralar küçük (uzak), ön sıralar büyük. Çalılar alanın içinde kalır ve
   * üst üste binmez. Her çalının tablasında 5–7 sürgün yeri vardır (çizim ve çeşitlilik için).
   */
  function makeGarden(w, h, seed, rows) {
    var rand = rng(seed);
    var n = rows || clamp(Math.round(h / 125), 4, 6);
    var out = [];
    var base = clamp(w / 9.2, 26, 58);
    var scales = [], sum = 0, i, j;
    for (i = 0; i < n; i++) { scales.push(0.7 + (0.3 * i) / Math.max(1, n - 1)); sum += scales[i]; }
    // Sıra aralıkları ölçekle orantılı (perspektif); ilk sıranın üstünde filiz payı bırakılır.
    var top = base * 0.75, bottom = base * 0.62;
    // Son sıranın merkezi h - bottom'a denk gelir: top + unit * (sum - son/2) = h - bottom.
    var unit = (h - top - bottom) / Math.max(0.0001, sum - scales[n - 1] * 0.5);
    var y = top + scales[0] * unit * 0.5;
    for (i = 0; i < n; i++) {
      var sc = scales[i];
      if (i > 0) y += (scales[i - 1] + sc) * 0.5 * unit;
      var r = base * sc;
      var count = Math.max(2, Math.floor((w - 12) / (r * 2 + 12)));
      var slot = (w - 12) / count;
      // Sıralar dönüşümlü kaydırılır; kaydırma kenardaki çalıyı alanın dışına (ve komşusuna) itmeyecek kadardır.
      var sh = Math.min(slot * 0.22, Math.max(0, slot / 2 - r - 2.5));
      var shift = i % 2 ? sh : -sh;
      for (j = 0; j < count; j++) {
        var x = clamp(6 + slot * (j + 0.5) + shift, r + 4, w - r - 4);
        var k = 5 + Math.floor(rand() * 3), shoots = [];
        for (var s = 0; s < k; s++) {
          shoots.push({
            u: -0.78 + (1.56 * (s + 0.5)) / k + (rand() - 0.5) * 0.16,
            v: rand() * 2 - 1,
            k: 0.88 + rand() * 0.24,
            tilt: (rand() - 0.5) * 0.5,
            side: rand() < 0.5 ? -1 : 1,
          });
        }
        out.push({
          id: out.length, x: x, y: y, r: r, row: i, scale: sc,
          growth: 0.2 + rand() * 0.95, speed: 0.8 + rand() * 0.45,
          gold: false, shoots: shoots, seed: Math.floor(rand() * 1e9),
        });
      }
    }
    return out;
  }

  /** Filiz bölgesi: çalının tablası ve üstündeki sürgünler. */
  function cutZone(b) { return { cx: b.x, cy: b.y - b.r * 0.55, radius: b.r * 0.85 }; }

  function distanceToSegment(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    var t = len2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function emptyTally() {
    return { kg: 0, fresh: 0, coarse: 0, early: 0, gold: 0, bestStreak: 0, workers: 0, crewKg: 0, wages: 0 };
  }

  function createGame(w, h, seed, rows) {
    return {
      w: w, h: h, t: 0, left: ROUND, over: false, raining: false,
      bushes: makeGarden(w, h, seed, rows), workers: [], tally: emptyTally(),
      rand: rng((seed * 2654435761) >>> 0), goldT: GOLD_FIRST,
      speed: Math.max(120, w * 0.4),
    };
  }

  function newStroke() { return { cut: {}, fresh: 0 }; }

  /** Parmağın a → b hareketi. Aynı sürüşte bir çalı bir kez kesilir. Kesimleri ve sepeti günceller. */
  function cut(g, stroke, a, b) {
    var cuts = [];
    if (g.over) return cuts;
    for (var i = 0; i < g.bushes.length; i++) {
      var bush = g.bushes[i];
      if (stroke.cut[bush.id]) continue;
      var z = cutZone(bush);
      if (distanceToSegment({ x: z.cx, y: z.cy }, a, b) > z.radius) continue;
      stroke.cut[bush.id] = true;
      var st = stageOf(bush.growth), gold = bush.gold && st === 'fresh';
      var kg = yieldOf(bush.growth, gold), streak = 0;
      if (st === 'fresh') {
        kg *= 1 + Math.min(STREAK_MAX, stroke.fresh * STREAK_STEP);
        stroke.fresh++;
        streak = stroke.fresh;
      }
      var t = g.tally;
      t.kg += kg;
      if (st === 'fresh') t.fresh++; else if (st === 'coarse') t.coarse++; else t.early++;
      if (gold) t.gold++;
      if (stroke.fresh > t.bestStreak) t.bestStreak = stroke.fresh;
      cuts.push({ id: bush.id, x: z.cx, y: z.cy, stage: st, kg: kg, gold: gold, streak: streak, growth: bush.growth });
      bush.growth = 0;
      bush.gold = false;
    }
    return cuts;
  }

  function hireCost(n) { return n >= 0 && n < MAX_WORKERS ? WAGES[n] : null; }

  /** İşçi alır: yevmiye sepetten düşer. Yeterli kilo yoksa, tur bittiyse ya da ekip tamsa false. */
  function hire(g) {
    var t = g.tally, c = hireCost(t.workers);
    if (g.over || c === null || t.kg + 1e-9 < c) return false;
    t.kg = Math.max(0, t.kg - c);
    t.wages += c;
    var id = t.workers++;
    // İşçiler bahçenin altından, yan yana dağılarak girer.
    var x = g.w * (0.12 + 0.76 * ((id * 0.381966 + 0.25) % 1));
    g.workers.push({ id: id, look: id % LOOKS, x: x, y: g.h + 6, target: null, mode: 'wait', timer: 0, facing: id % 2 ? -1 : 1, carried: 0 });
    return true;
  }

  function workerSpot(b, fromX) {
    return { x: b.x + (fromX < b.x ? -1 : 1) * b.r * 0.62, y: b.y + b.r * 0.62 };
  }

  /** İşçi bu çalıyı hedefleyebilir mi? Varınca hâlâ taze olacak filize gider; yoksa kabaları temizler. */
  function pickPenalty(b, eta, mult) {
    if (b.gold) return null;
    var st = stageOf(b.growth);
    if (st === 'coarse') return 10000;
    if (st !== 'fresh' || b.growth < PICK) return null;
    return b.growth + GROW * mult * b.speed * eta < COARSE ? 0 : null;
  }

  function byId(g, id) { return id === null ? null : g.bushes[id] || null; }

  function stepWorkers(g, dt, mult) {
    var cuts = [], taken = {}, i;
    for (i = 0; i < g.workers.length; i++) if (g.workers[i].target !== null) taken[g.workers[i].target] = true;
    for (i = 0; i < g.workers.length; i++) {
      var w = g.workers[i], t = byId(g, w.target);
      if (w.target !== null && (!t || stageOf(t.growth) === 'young' || t.gold)) {
        delete taken[w.target];
        w.target = null; w.mode = 'wait'; w.timer = 0;
      }
      if (w.target === null) {
        var best = null, bestCost = Infinity;
        for (var j = 0; j < g.bushes.length; j++) {
          var b = g.bushes[j];
          if (taken[b.id]) continue;
          var s = workerSpot(b, w.x), dist = Math.hypot(s.x - w.x, s.y - w.y);
          var pen = pickPenalty(b, dist / g.speed + CUT_S, mult);
          if (pen === null) continue;
          if (dist + pen < bestCost) { bestCost = dist + pen; best = b; }
        }
        if (!best) continue;
        taken[best.id] = true;
        w.target = best.id; w.mode = 'walk';
      }
      var bush = g.bushes[w.target];
      if (w.mode === 'walk') {
        var spot = workerSpot(bush, w.x), dx = spot.x - w.x, dy = spot.y - w.y, d = Math.hypot(dx, dy), step = g.speed * dt;
        if (Math.abs(dx) > 0.5) w.facing = dx > 0 ? 1 : -1;
        if (d <= step) {
          w.x = spot.x; w.y = spot.y; w.mode = 'cut'; w.timer = CUT_S; w.facing = bush.x >= spot.x ? 1 : -1;
        } else { w.x += (dx / d) * step; w.y += (dy / d) * step; }
        continue;
      }
      w.timer -= dt;
      if (w.timer > 0) continue;
      var st = stageOf(bush.growth), z = cutZone(bush), kg = yieldOf(bush.growth, false) * SHARE;
      cuts.push({ id: bush.id, x: z.cx, y: z.cy, stage: st, kg: kg, gold: false, streak: 0, growth: bush.growth, crew: true, worker: w.id });
      g.tally.kg += kg;
      g.tally.crewKg += kg;
      w.carried += kg;
      bush.growth = 0;
      delete taken[bush.id];
      w.target = null; w.mode = 'wait'; w.timer = 0;
    }
    return cuts;
  }

  /**
   * Oyunu dt saniye ilerletir. Olaylar: {type:'cut', ...} (işçi), 'rain', 'rainEnd', 'gold' (id), 'goldLost' (id), 'end'.
   */
  function step(g, dt) {
    var ev = [];
    if (g.over || dt <= 0) return ev;
    dt = Math.min(dt, 0.25);
    g.t += dt;
    g.left = Math.max(0, ROUND - g.t);
    var rain = g.t >= RAIN.start && g.t < RAIN.end;
    if (rain !== g.raining) { g.raining = rain; ev.push({ type: rain ? 'rain' : 'rainEnd' }); }
    var mult = rain ? RAIN.mult : 1, i;
    for (i = 0; i < g.bushes.length; i++) {
      var b = g.bushes[i];
      b.growth = Math.min(MAX_G, b.growth + GROW * mult * b.speed * dt);
      if (b.gold && stageOf(b.growth) === 'coarse') { b.gold = false; ev.push({ type: 'goldLost', id: b.id }); }
    }
    g.goldT -= dt;
    if (g.goldT <= 0 && g.left > 6) {
      g.goldT = GOLD_EVERY;
      var pool = [];
      for (i = 0; i < g.bushes.length; i++) if (!g.bushes[i].gold && g.bushes[i].growth < 0.35) pool.push(g.bushes[i]);
      if (pool.length) {
        var pick = pool[Math.floor(g.rand() * pool.length)];
        pick.gold = true;
        ev.push({ type: 'gold', id: pick.id });
      }
    }
    var cuts = stepWorkers(g, dt, mult);
    for (i = 0; i < cuts.length; i++) { cuts[i].type = 'cut'; ev.push(cuts[i]); }
    if (g.left <= 0) { g.over = true; ev.push({ type: 'end' }); }
    return ev;
  }

  /** Oyun sonu yorumu (kısa, tek cümle). */
  function verdict(t) {
    if (t.kg <= 0) return 'Filizler büyüsün, sonra kes: iki yaprak bir tomurcuk açınca hazırdır.';
    var total = t.fresh + t.coarse + t.early;
    if (t.early > t.fresh) return 'Biraz aceleci davrandın: tomurcuk açmadan kesince ürün boşa gidiyor.';
    if (t.coarse > t.fresh) return 'Yapraklar sertleşmiş: iki yaprak açınca hemen kes.';
    if (total && t.fresh / total >= 0.8 && t.kg >= 30) return 'Usta işi! Hep iki yaprak bir tomurcuk, tam vaktinde.';
    if (t.workers >= 5 && t.crewKg > t.wages) return 'Kalabalık ekip, bereketli hasat!';
    return 'Güzel hasat! Filizi zamanında kesmek kiloyu artırır.';
  }

  return {
    ROUND: ROUND, READY: READY, COARSE: COARSE, MAX_G: MAX_G, GROW: GROW, GOLD_MULT: GOLD_MULT,
    RAIN: RAIN, WAGES: WAGES, MAX_WORKERS: MAX_WORKERS, SHARE: SHARE, CUT_S: CUT_S, LOOKS: LOOKS,
    rng: rng, stageOf: stageOf, yieldOf: yieldOf, makeGarden: makeGarden, cutZone: cutZone,
    distanceToSegment: distanceToSegment, emptyTally: emptyTally, createGame: createGame, newStroke: newStroke,
    cut: cut, hireCost: hireCost, hire: hire, workerSpot: workerSpot, step: step, verdict: verdict,
  };
})();
`;
