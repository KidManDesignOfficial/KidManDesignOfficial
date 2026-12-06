/**
 * "Çay Bahçem" kafe işletme oyununun kuralları: menü, yükseltmeler, gün zorluğu, müşteri ve garson
 * simülasyonu, yol bulma ve kayıt doğrulama.
 *
 * Kod, oyun sayfasıyla birlikte WebView içinde çalışır. Hermes fonksiyon kaynak metnini saklamadığı
 * için metin olarak tutulur (bkz. `city/cityPage.ts`); testler aynı metni Node'da çalıştırır.
 * Kural: DOM'a dokunmaz, rastgelelik dışarıdan verilir (testlerde tohumlu).
 *
 * Koordinatlar ızgara birimindedir: kafe zemini 8×8 karo, (0,0) arka köşe; x sağ-aşağı, y sol-aşağı.
 */
export const CAFE_ENGINE_JS = String.raw`
var CafeEngine = (function () {
  'use strict';

  var MENU = {
    cay: { name: 'İnce Belli Rize Çayı', short: 'Çay', price: 15, prep: 3, station: 'semaver' },
    simit: { name: 'Rize Simidi', short: 'Simit', price: 20, prep: 2.5, station: 'ocak' },
    borek: { name: 'Laz Böreği', short: 'Börek', price: 45, prep: 5, station: 'ocak' },
    muhlama: { name: 'Muhlama', short: 'Muhlama', price: 70, prep: 6.5, station: 'ocak' },
    sutlac: { name: 'Fındıklı Sütlaç', short: 'Sütlaç', price: 50, prep: 2, station: 'dolap' }
  };
  var ITEMS = ['cay', 'simit', 'borek', 'muhlama', 'sutlac'];
  var STATIONS = { semaver: 'Semaver', ocak: 'Ocak', dolap: 'Sütlaç dolabı' };

  /** Dükkân. Menü öğelerinin kimliği yemek kimliğidir (lv[id] = 1 → açık). */
  var UPGRADES = [
    { id: 'simit', group: 'menu', name: 'Rize Simidi', desc: 'Susamsız, pekmezli çıtır simit · 20\u00a0TL', costs: [120] },
    { id: 'borek', group: 'menu', name: 'Laz Böreği', desc: 'Muhallebili, pudra şekerli tatlı börek · 45\u00a0TL', costs: [400] },
    { id: 'muhlama', group: 'menu', name: 'Muhlama', desc: 'Tereyağında mısır unu ve eriyen peynir · 70\u00a0TL', costs: [900] },
    { id: 'sutlac', group: 'menu', name: 'Fındıklı Sütlaç', desc: 'Fırında kızarmış, bol fındıklı · 50\u00a0TL', costs: [1300] },
    { id: 'masa', group: 'kafe', name: 'Masa ve tabure', desc: 'Bir müşteri daha oturabilir', costs: [150, 300, 500, 800] },
    { id: 'demlik', group: 'kafe', name: 'Ek demlik', desc: 'Semaverde aynı anda bir çay daha demlenir', costs: [250, 600] },
    { id: 'ocak', group: 'kafe', name: 'Geniş ocak', desc: 'Ocakta aynı anda iki tabak hazırlanır', costs: [550] },
    { id: 'ates', group: 'kafe', name: 'Gürbüz ateş', desc: 'Tüm hazırlıklar %15 hızlanır', costs: [200, 450, 900] },
    { id: 'tepsi', group: 'kafe', name: 'Bakır tepsi', desc: 'Çaycı bir seferde iki ikram taşır', costs: [350] },
    { id: 'ortu', group: 'dekor', name: 'Rize bezi örtüler', desc: 'Müşterilerin sabrı %15 artar', costs: [300] },
    { id: 'cicek', group: 'dekor', name: 'Ortanca saksıları', desc: 'Bahşişler %15 artar', costs: [400] },
    { id: 'kemence', group: 'dekor', name: 'Kemençe köşesi', desc: 'Sabır %10, bahşiş %20 artar', costs: [900] }
  ];

  var TRAY_CAP = 6;          // tezgâhta bekleyebilecek hazır ikram (pişenler dahil)
  var DOOR_PATIENCE = 9;     // kapıda masa bekleme süresi (sn)
  var CUSTOMER_SPEED = 1.7;  // karo/sn
  var WAITER_SPEED = 3.1;
  var START_SAT = 70;

  // ——— Yerleşim ———
  var TABLES = [
    { x: 3.6, y: 1.9 }, { x: 3.6, y: 4.3 }, { x: 5.9, y: 1.9 },
    { x: 5.9, y: 4.3 }, { x: 3.6, y: 6.6 }, { x: 5.9, y: 6.6 }
  ];
  var GATE = { x: 8.4, y: 5.6 };
  var PATH_DIR = norm({ x: 4.1, y: -1.4 }); // kapıdan dışarıya giden taş yol
  var LAYOUT = {
    map: 8,
    tables: TABLES,
    gate: GATE,
    inGate: { x: 7.3, y: 5.6 },
    spawn: { x: GATE.x + PATH_DIR.x * 4.6, y: GATE.y + PATH_DIR.y * 4.6 },
    queue: [0.9, 1.7, 2.5].map(function (k) { return { x: GATE.x + PATH_DIR.x * k, y: GATE.y + PATH_DIR.y * k }; }),
    pathDir: PATH_DIR,
    pick: { x: 1.9, y: 3.0 },
    counter: { x0: 0.25, y0: 0.9, x1: 1.25, y1: 5.3 },
    stations: { semaver: { x: 0.75, y: 1.55 }, ocak: { x: 0.75, y: 3.05 }, dolap: { x: 0.75, y: 4.5 } },
    traySpots: [2.05, 2.35, 2.65, 3.7, 3.95, 5.0],
    musician: { x: 5.5, y: 0.55 },
    flowers: [{ x: 2.4, y: 0.4 }, { x: 4.2, y: 0.4 }, { x: 7.6, y: 2.4 }, { x: 7.6, y: 7.4 }, { x: 2.9, y: 7.6 }]
  };
  function seat(i) { return { x: TABLES[i].x, y: TABLES[i].y + 0.85 }; }
  function servePoint(i) { return { x: TABLES[i].x - 0.85, y: TABLES[i].y + 0.35 }; }

  function norm(v) { var d = Math.sqrt(v.x * v.x + v.y * v.y); return { x: v.x / d, y: v.y / d }; }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // ——— Yol bulma: masalar ve tezgâh engel; doğrudan, tek ya da iki ara noktalı rota ———
  var OBST = TABLES.map(function (t) { return { x: t.x, y: t.y, r: 0.62 }; }).concat([{ x: LAYOUT.musician.x, y: LAYOUT.musician.y, r: 0.45 }]);
  var AISLE_X = [2.2, 4.75, 7.1], AISLE_Y = [3.45, 5.75, 0.95];
  function segDist(p, a, b) {
    var vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy;
    var t = l2 ? clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / l2, 0, 1) : 0;
    return dist(p, { x: a.x + vx * t, y: a.y + vy * t });
  }
  function clearSeg(a, b) {
    for (var i = 0; i < OBST.length; i++) if (segDist(OBST[i], a, b) < OBST[i].r) return false;
    var c = LAYOUT.counter;
    for (var k = 0; k <= 12; k++) {
      var x = a.x + (b.x - a.x) * k / 12, y = a.y + (b.y - a.y) * k / 12;
      if (x < c.x1 + 0.3 && y > c.y0 - 0.3 && y < c.y1 + 0.3) return false;
    }
    return true;
  }
  /** a → b rotası (ara noktalar + hedef). Bulamazsa doğrudan gider. */
  function route(a, b) {
    if (clearSeg(a, b)) return [b];
    var one = [{ x: b.x, y: a.y }, { x: a.x, y: b.y }], i, j;
    for (i = 0; i < one.length; i++) if (clearSeg(a, one[i]) && clearSeg(one[i], b)) return [one[i], b];
    for (i = 0; i < AISLE_X.length; i++) {
      var p = { x: AISLE_X[i], y: a.y }, q = { x: AISLE_X[i], y: b.y };
      if (clearSeg(a, p) && clearSeg(p, q) && clearSeg(q, b)) return [p, q, b];
    }
    for (j = 0; j < AISLE_Y.length; j++) {
      var r = { x: a.x, y: AISLE_Y[j] }, s = { x: b.x, y: AISLE_Y[j] };
      if (clearSeg(a, r) && clearSeg(r, s) && clearSeg(s, b)) return [r, s, b];
    }
    for (i = 0; i < AISLE_X.length; i++) for (j = 0; j < AISLE_Y.length; j++) {
      var m1 = { x: AISLE_X[i], y: a.y }, m2 = { x: AISLE_X[i], y: AISLE_Y[j] }, m3 = { x: b.x, y: AISLE_Y[j] };
      if (clearSeg(a, m1) && clearSeg(m1, m2) && clearSeg(m2, m3) && clearSeg(m3, b)) return [m1, m2, m3, b];
    }
    return [b];
  }
  function routeClear(a, pts) {
    var p = a;
    for (var i = 0; i < pts.length; i++) { if (!clearSeg(p, pts[i])) return false; p = pts[i]; }
    return true;
  }

  // ——— Kayıt ———
  function num(v, lo, hi, dflt) { return typeof v === 'number' && isFinite(v) ? clamp(v, lo, hi) : dflt; }
  function sanitize(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var s = {
      v: 1,
      money: Math.floor(num(r.money, 0, 1e9, 0)),
      day: Math.floor(num(r.day, 1, 99999, 1)),
      sat: num(r.sat, 0, 100, START_SAT),
      served: Math.floor(num(r.served, 0, 1e9, 0)),
      best: Math.floor(num(r.best, 0, 1e9, 0)),
      muted: r.muted === true,
      savedAt: num(r.savedAt, 0, 1e15, 0),
      lv: {}
    };
    var lv = r.lv && typeof r.lv === 'object' ? r.lv : {};
    for (var i = 0; i < UPGRADES.length; i++) {
      var u = UPGRADES[i];
      s.lv[u.id] = Math.floor(num(lv[u.id], 0, u.costs.length, 0));
    }
    return s;
  }

  // ——— Ekonomi ———
  function upgrade(id) { for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i]; return null; }
  function level(s, id) { return (s.lv && s.lv[id]) || 0; }
  function cost(s, id) { var u = upgrade(id); if (!u) return null; var l = level(s, id); return l < u.costs.length ? u.costs[l] : null; }
  function buy(s, id) {
    var c = cost(s, id);
    if (c === null || s.money < c) return null;
    var n = sanitize(s);
    n.money -= c;
    n.lv[id] = level(s, id) + 1;
    return n;
  }
  function isOpen(s, item) { return item === 'cay' || level(s, item) > 0; }
  function unlocked(s) { return ITEMS.filter(function (id) { return isOpen(s, id); }); }
  function tableCount(s) { return 2 + level(s, 'masa'); }
  function slots(s, station) { return station === 'semaver' ? 1 + level(s, 'demlik') : station === 'ocak' ? 1 + level(s, 'ocak') : 1; }
  function prepTime(s, item) { return MENU[item].prep * Math.pow(0.85, level(s, 'ates')); }
  function patienceMult(s) { return 1 + 0.15 * level(s, 'ortu') + 0.1 * level(s, 'kemence'); }
  function tipMult(s) { return 1 + 0.15 * level(s, 'cicek') + 0.2 * level(s, 'kemence'); }
  function carryCap(s) { return 1 + level(s, 'tepsi'); }

  function dayConfig(day) {
    var d = Math.max(1, day);
    return {
      length: 75,
      spawnEvery: Math.max(2.6, 7.2 - 0.45 * (d - 1)),
      patience: Math.max(15, 27 - 0.9 * (d - 1)),
      combo: d < 2 ? 0 : Math.min(0.5, 0.1 * (d - 1)),
      pair: d < 4 ? 0 : Math.min(0.3, 0.06 * (d - 3)),
      weather: d % 3 === 2 ? 'rain' : d % 4 === 0 ? 'fog' : 'clear'
    };
  }

  /** Ödeme: fiyat + bahşiş. frac = son ikram anında kalan sabır (0–1). */
  function pay(s, items, frac) {
    var base = 0;
    for (var i = 0; i < items.length; i++) base += MENU[items[i]].price;
    var f = clamp(frac, 0, 1);
    var tip = Math.round(base * (0.05 + 0.25 * f) * tipMult(s) * (0.6 + 0.4 * s.sat / 100));
    return { base: base, tip: tip, total: base + tip };
  }

  /** Sipariş: çay her zaman gözde; en yeni açılan lezzet de biraz öne çıkar. İkili siparişte iki farklı ürün. */
  function pickOrder(s, day, rnd) {
    var avail = unlocked(s), cfg = dayConfig(day);
    function one(exclude) {
      var ws = [], sum = 0, i;
      for (i = 0; i < avail.length; i++) {
        var id = avail[i], w = id === exclude ? 0 : id === 'cay' ? 1.6 : i === avail.length - 1 ? 1.3 : 1;
        ws.push(w); sum += w;
      }
      var r = rnd() * sum;
      for (i = 0; i < avail.length; i++) { r -= ws[i]; if (r < 0 && ws[i] > 0) return avail[i]; }
      for (i = avail.length - 1; i >= 0; i--) if (ws[i] > 0) return avail[i];
      return 'cay';
    }
    var first = one(null);
    if (avail.length > 1 && rnd() < cfg.combo) return [first, one(first)];
    return [first];
  }

  // ——— Dünya ———
  function createWorld(save, rnd) {
    var s = sanitize(save);
    return {
      save: s, rnd: rnd || Math.random, day: s.day, cfg: dayConfig(s.day),
      time: 0, nextSpawn: 1.2, nextId: 1,
      customers: [], seats: [0, 0, 0, 0, 0, 0],
      tray: {}, cooking: [],
      waiter: { x: LAYOUT.pick.x, y: LAYOUT.pick.y, path: [], carry: [], tasks: [], facing: 1, pause: 0, waiting: false, walking: false },
      stats: { earned: 0, tips: 0, served: 0, lost: 0, turned: 0 },
      ended: false
    };
  }

  function byId(w, id) { for (var i = 0; i < w.customers.length; i++) if (w.customers[i].id === id) return w.customers[i]; return null; }
  function trayTotal(w) { var n = 0; for (var k in w.tray) n += w.tray[k]; return n; }
  function cookingAt(w, station) { var n = 0; for (var i = 0; i < w.cooking.length; i++) if (w.cooking[i].station === station) n++; return n; }
  function addSat(w, d) { w.save.sat = clamp(w.save.sat + d, 0, 100); }

  function moveAlong(o, speed, dt) {
    var left = speed * dt;
    while (left > 0 && o.path.length) {
      var t = o.path[0], dx = t.x - o.x, dy = t.y - o.y, d = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(dx - dy) > 1e-3) o.facing = dx - dy > 0 ? 1 : -1; // ekranda sağa mı sola mı
      if (d <= left) { o.x = t.x; o.y = t.y; o.path.shift(); left -= d; }
      else { o.x += dx / d * left; o.y += dy / d * left; left = 0; }
    }
    o.walking = o.path.length > 0;
  }

  function freeTable(w) {
    var n = tableCount(w.save);
    for (var i = 0; i < n; i++) if (!w.seats[i]) return i;
    return -1;
  }

  function sendToTable(w, c, t) {
    w.seats[t] = c.id;
    c.table = t;
    c.state = 'seat';
    var from = c.x > 7.9 ? [LAYOUT.gate, LAYOUT.inGate] : [];
    var start = from.length ? LAYOUT.inGate : c;
    c.path = from.concat(route(start, seat(t)));
  }

  function spawn(w, ev, offset) {
    var s = w.save, items = pickOrder(s, w.day, w.rnd);
    var c = {
      id: w.nextId++, look: Math.floor(w.rnd() * 6), x: LAYOUT.spawn.x + offset, y: LAYOUT.spawn.y + offset * 0.4,
      path: [], facing: -1, walking: false, state: 'enter', table: -1,
      items: items.map(function (id) { return { id: id, done: false, tasked: false }; }),
      pat: 0, patMax: 1, t: 0, frac: 0, mood: 0, moodAt: 0, paid: 0
    };
    var t = freeTable(w);
    if (t >= 0) { sendToTable(w, c, t); w.customers.push(c); return; }
    var q = queueOf(w);
    if (q.length >= LAYOUT.queue.length) {
      w.stats.turned++; addSat(w, -2);
      ev.push({ type: 'turned', x: LAYOUT.gate.x, y: LAYOUT.gate.y });
      return;
    }
    c.state = 'queue';
    c.patMax = c.pat = DOOR_PATIENCE * patienceMult(s);
    c.path = [LAYOUT.queue[q.length]];
    w.customers.push(c);
  }

  function queueOf(w) { return w.customers.filter(function (c) { return c.state === 'queue'; }); }

  function admitQueue(w) {
    var q = queueOf(w), t;
    while (q.length && (t = freeTable(w)) >= 0) sendToTable(w, q.shift(), t);
    for (var i = 0; i < q.length; i++) {
      var spot = LAYOUT.queue[i], last = q[i].path.length ? q[i].path[q[i].path.length - 1] : q[i];
      if (dist(last, spot) > 0.01) q[i].path = [spot];
    }
  }

  function leave(w, c, mood, ev) {
    if (c.table >= 0 && w.seats[c.table] === c.id) w.seats[c.table] = 0;
    c.state = 'leave'; c.mood = mood; c.moodAt = w.time;
    var g = w.waiter;
    g.tasks = g.tasks.filter(function (t) { return t.cid !== c.id; });
    for (var i = g.carry.length - 1; i >= 0; i--) {
      if (g.carry[i].cid === c.id) { returnToTray(w, g.carry[i].item); g.carry.splice(i, 1); }
    }
    var out = [LAYOUT.gate, LAYOUT.spawn];
    c.path = c.x < 7.9 ? route(c, LAYOUT.inGate).concat(out) : [LAYOUT.spawn];
    if (mood < 0) ev.push({ type: 'angry', id: c.id, x: c.x, y: c.y });
  }

  function returnToTray(w, item) { if (trayTotal(w) < TRAY_CAP) w.tray[item] = (w.tray[item] || 0) + 1; }

  function updateCustomers(w, dt, ev) {
    for (var i = w.customers.length - 1; i >= 0; i--) {
      var c = w.customers[i];
      moveAlong(c, CUSTOMER_SPEED, dt);
      if (c.state === 'queue') {
        c.pat -= dt;
        if (c.pat <= 0) { w.stats.lost++; addSat(w, -3); leave(w, c, -1, ev); }
      } else if (c.state === 'seat') {
        if (!c.path.length) {
          c.state = 'order';
          c.patMax = c.pat = w.cfg.patience * patienceMult(w.save) * (1 + 0.35 * (c.items.length - 1));
          c.facing = 1;
          ev.push({ type: 'sit', id: c.id });
        }
      } else if (c.state === 'order') {
        c.pat -= dt;
        if (c.pat <= 0) { w.stats.lost++; addSat(w, -6); leave(w, c, -1, ev); }
      } else if (c.state === 'eat') {
        c.t -= dt;
        if (c.t <= 0) {
          var bill = pay(w.save, c.items.map(function (it) { return it.id; }), c.frac);
          w.save.money += bill.total;
          w.stats.earned += bill.total; w.stats.tips += bill.tip; w.stats.served++;
          addSat(w, 1 + 3 * c.frac);
          c.paid = bill.total;
          var tb = TABLES[c.table];
          ev.push({ type: 'coin', id: c.id, x: tb.x, y: tb.y, amount: bill.total, tip: bill.tip });
          leave(w, c, 1, ev);
        }
      } else if (c.state === 'leave') {
        if (!c.path.length) w.customers.splice(i, 1);
      }
    }
    admitQueue(w);
  }

  function serve(w, c, item, ev) {
    for (var i = 0; i < c.items.length; i++) {
      var it = c.items[i];
      if (it.id === item && !it.done) { it.done = true; break; }
    }
    ev.push({ type: 'served', id: c.id, item: item, x: c.x, y: c.y });
    if (c.items.every(function (x) { return x.done; })) {
      c.frac = clamp(c.pat / c.patMax, 0, 1);
      c.state = 'eat';
      c.t = 2.5 + 1.2 * c.items.length;
    } else {
      c.pat = Math.min(c.patMax, c.pat + 0.25 * c.patMax);
    }
  }

  function updateWaiter(w, dt, ev) {
    var g = w.waiter, s = w.save;
    if (g.pause > 0) { g.pause -= dt; return; }
    if (g.path.length) { moveAlong(g, WAITER_SPEED, dt); if (g.path.length) return; }
    if (g.carry.length) {
      var job = g.carry[0], c = byId(w, job.cid);
      if (!c || c.state !== 'order') { g.carry.shift(); returnToTray(w, job.item); return; }
      var sp = servePoint(c.table);
      if (dist(g, sp) > 0.05) { g.path = route(g, sp); g.waiting = false; return; }
      g.carry.shift();
      g.facing = 1;
      serve(w, c, job.item, ev);
      g.pause = 0.25;
      return;
    }
    if (g.tasks.length) {
      if (dist(g, LAYOUT.pick) > 0.05) { g.path = route(g, LAYOUT.pick); return; }
      var cap = carryCap(s);
      for (var i = 0; i < g.tasks.length && g.carry.length < cap;) {
        var t = g.tasks[i];
        if (w.tray[t.item] > 0) { w.tray[t.item]--; g.carry.push(t); g.tasks.splice(i, 1); }
        else i++;
      }
      g.waiting = g.carry.length === 0;
      if (g.carry.length) g.pause = 0.2;
      return;
    }
    g.waiting = false;
    if (dist(g, LAYOUT.pick) > 0.05) g.path = route(g, LAYOUT.pick);
  }

  function finish(w, ev) {
    var s = w.save, st = w.stats;
    var bonus = s.sat >= 80 && st.earned > 0 ? Math.round(st.earned * 0.1) : 0;
    s.money += bonus;
    s.served += st.served;
    s.best = Math.max(s.best, st.earned + bonus);
    s.day += 1;
    w.ended = true;
    ev.push({ type: 'dayEnd', day: w.day, earned: st.earned, tips: st.tips, bonus: bonus, served: st.served, lost: st.lost, turned: st.turned, sat: s.sat });
  }

  /** Simülasyonu dt saniye ilerletir; olay listesi döner (çizim ve ses için). */
  function step(w, dt) {
    var ev = [];
    if (w.ended) return ev;
    w.time += dt;
    if (w.time < w.cfg.length) {
      while (w.time >= w.nextSpawn) {
        spawn(w, ev, 0);
        if (w.rnd() < w.cfg.pair) spawn(w, ev, 0.5);
        w.nextSpawn += w.cfg.spawnEvery * (0.75 + 0.5 * w.rnd());
      }
    }
    for (var i = w.cooking.length - 1; i >= 0; i--) {
      var k = w.cooking[i];
      k.t -= dt;
      if (k.t <= 0) {
        w.cooking.splice(i, 1);
        w.tray[k.item] = (w.tray[k.item] || 0) + 1;
        ev.push({ type: 'ready', item: k.item, station: k.station });
      }
    }
    updateCustomers(w, dt, ev);
    updateWaiter(w, dt, ev);
    if (w.time >= w.cfg.length && !w.customers.length) finish(w, ev);
    return ev;
  }

  /** Hazırlığı başlatır: 'ok' | 'locked' | 'busy' (istasyon dolu) | 'full' (tezgâh dolu). */
  function prep(w, item) {
    if (!MENU[item] || !isOpen(w.save, item)) return 'locked';
    var st = MENU[item].station;
    if (cookingAt(w, st) >= slots(w.save, st)) return 'busy';
    if (trayTotal(w) + w.cooking.length >= TRAY_CAP) return 'full';
    var t = prepTime(w.save, item);
    w.cooking.push({ item: item, station: st, t: t, total: t });
    return 'ok';
  }

  /** Müşteriye dokunma: siparişleri çaycının iş listesine ekler. */
  function tap(w, id) {
    var c = byId(w, id);
    if (!c || c.state !== 'order') return { ok: false, missing: [] };
    var added = 0;
    for (var i = 0; i < c.items.length; i++) {
      var it = c.items[i];
      if (!it.done && !it.tasked) { it.tasked = true; w.waiter.tasks.push({ cid: c.id, item: it.id }); added++; }
    }
    var need = demand(w), missing = [];
    for (i = 0; i < c.items.length; i++) if (!c.items[i].done && need[c.items[i].id] > 0 && missing.indexOf(c.items[i].id) < 0) missing.push(c.items[i].id);
    return { ok: added > 0, missing: missing };
  }

  /** Ürün başına açık talep: oturan müşterilerin bekleyen siparişleri − (tezgâh + ocak + tepsi). */
  function demand(w) {
    var need = {}, i, id;
    for (i = 0; i < ITEMS.length; i++) need[ITEMS[i]] = 0;
    for (i = 0; i < w.customers.length; i++) {
      var c = w.customers[i];
      if (c.state !== 'order') continue;
      for (var j = 0; j < c.items.length; j++) if (!c.items[j].done) need[c.items[j].id]++;
    }
    for (id in w.tray) need[id] -= w.tray[id];
    for (i = 0; i < w.cooking.length; i++) need[w.cooking[i].item]--;
    for (i = 0; i < w.waiter.carry.length; i++) need[w.waiter.carry[i].item]--;
    return need;
  }

  /** İstasyona dokunulunca ne hazırlansın: en çok beklenen, yoksa o istasyonun ilk açık ürünü. */
  function neededAt(w, station) {
    var need = demand(w), best = null, i;
    for (i = 0; i < ITEMS.length; i++) {
      var id = ITEMS[i];
      if (MENU[id].station !== station || !isOpen(w.save, id)) continue;
      if (best === null || need[id] > need[best]) best = id;
    }
    return best;
  }

  return {
    MENU: MENU, ITEMS: ITEMS, STATIONS: STATIONS, UPGRADES: UPGRADES, LAYOUT: LAYOUT, TRAY_CAP: TRAY_CAP,
    sanitize: sanitize, level: level, cost: cost, buy: buy, isOpen: isOpen, unlocked: unlocked, tableCount: tableCount,
    slots: slots, prepTime: prepTime, patienceMult: patienceMult, tipMult: tipMult, carryCap: carryCap,
    dayConfig: dayConfig, pay: pay, pickOrder: pickOrder, route: route, routeClear: routeClear, seat: seat, servePoint: servePoint,
    createWorld: createWorld, step: step, prep: prep, tap: tap, demand: demand, neededAt: neededAt, trayTotal: trayTotal
  };
})();
`;
