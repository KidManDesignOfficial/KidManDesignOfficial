/**
 * 3B Rize — araç trafiği (Faz 2).
 *
 * Yol ağı tamamen OSM yollarından kurulur (rastgele yol yoktur):
 * - Taşıt yolları kavşak düğümlerinde (iki yolun paylaştığı OSM düğümü) kenarlara bölünür; her kenar yönüne göre
 *   şeritlere ayrılır (OSM `lanes` etiketi varsa o, yoksa yol genişliğinden). Trafik sağdan akar; tek yönlü yollar
 *   ve dönel kavşaklar OSM çizgi yönünde akar.
 * - Kavşaklarda şerit uçları kübik Bezier eğrileriyle bağlanır (sağa dönüş en sağ, sola dönüş en sol şeritten).
 *   Kesişen bağlantılar önceden hesaplanır; kavşağa yalnızca çakışan yol boşken ve çıkış şeridinde yer varken girilir.
 * - Trafik ışıkları: OSM'de bölgede yalnızca bir ışık işaretli; diğerleri ana yolların (trunk/primary/secondary/
 *   tertiary) kesiştiği, dönel kavşak olmayan kavşaklara kural tabanlı yerleştirilir (bilgi kartında belirtilir).
 *   Yakın düğümler (bölünmüş yolun iki kolu) tek denetleyicide toplanır; iki fazlı döngü: yeşil, sarı, tüm-kırmızı.
 * - Yaya geçitleri: sinyalli kavşak kolları; OSM `crossing` noktaları; OSM yaya yolunun taşıt yolunu iki yanına
 *   geçerek kestiği düğümler; ve kaldırımlı yolların kavşak köşeleri (işaretsiz geçit).
 * - Araçlar: IDM (Akıllı Sürücü Modeli) ile hızlanır/yavaşlar; MOBIL benzeri kuralla şerit değiştirir
 *   (Türkiye'de sağdan gidilir: hafif sağ şerit tercihi); dönüşte ve şerit değiştirirken sinyal verir;
 *   yavaşlarken ve dururken fren lambası yanar. Sinyalsiz kavşakta öncelik yol sınıfına, eşitse sağdan gelene,
 *   dönel kavşakta içerideki araca verilir. Araçlar sabit bir havuzdan alınır (nesne havuzu); bölge sınırından ve
 *   çıkmaz sokaklardan girip çıkar. Araç sayısı günün saatine göre değişir.
 *
 * Koordinatlar: x doğu, y kuzey, h yükseklik (m). Sayfa kodu metin olarak tutulur (ters tırnak ve dolar-süslü
 * parantez kullanılmaz).
 */
export const TRAFFIC_SIM_JS = String.raw`
var TrafficSim = (function () {
  var LIFT = 0.12;
  // Kavşak önceliği ve rota tercihi için yol sınıfı derecesi.
  var RANK = { trunk: 6, primary: 5, secondary: 4, trunk_link: 4, tertiary: 3, primary_link: 3, secondary_link: 3, tertiary_link: 2,
    residential: 1, unclassified: 1, living_street: 0 };
  // İstenen hız (m/s): yerleşim yeri içi yasal sınır 50 km/s; dar konut sokaklarında ve yaşam yollarında daha düşük.
  var VMAX = { trunk: 13.9, trunk_link: 11.1, primary: 13.9, primary_link: 11.1, secondary: 13.9, secondary_link: 10.5, tertiary: 12.5,
    tertiary_link: 10.5, residential: 8.3, unclassified: 9.7, living_street: 5.6 };
  // Araç tipleri: boy, en, aks aralığı, iz genişliği, teker yarıçapı (m), en yüksek ivme (m/s²); big: yalnızca ana yollarda.
  var TYPES = [
    { name: 'sedan', len: 4.5, wid: 1.8, wb: 2.7, track: 1.55, r: 0.32, a: 1.6 },
    { name: 'hatch', len: 4.0, wid: 1.75, wb: 2.5, track: 1.5, r: 0.31, a: 1.7 },
    { name: 'taxi', len: 4.5, wid: 1.8, wb: 2.7, track: 1.55, r: 0.32, a: 1.7 },
    { name: 'suv', len: 4.6, wid: 1.9, wb: 2.75, track: 1.62, r: 0.36, a: 1.5 },
    { name: 'van', len: 5.2, wid: 2.0, wb: 3.2, track: 1.7, r: 0.35, a: 1.2 },
    { name: 'minibus', len: 7.0, wid: 2.1, wb: 3.9, track: 1.8, r: 0.4, a: 1.0, big: true },
    { name: 'bus', len: 12.0, wid: 2.55, wb: 6.0, track: 2.1, r: 0.5, a: 0.8, big: true },
    { name: 'truck', len: 8.0, wid: 2.45, wb: 4.6, track: 2.0, r: 0.5, a: 0.8, big: true }
  ];
  var MIX = [0.36, 0.22, 0.09, 0.12, 0.08, 0.06, 0.03, 0.04];
  var SIG = { gA: 24, gB: 16, Y: 3, AR: 2 };

  function key(x, y) { return Math.round(x * 10) + ',' + Math.round(y * 10); }
  /** Belirlenimci rastgele sayı üreteci (mulberry32): aynı tohum → aynı trafik. */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(r, weights) {
    var sum = 0, k; for (k = 0; k < weights.length; k++) sum += weights[k];
    var x = r() * sum; for (k = 0; k < weights.length; k++) { x -= weights[k]; if (x <= 0) return k; }
    return weights.length - 1;
  }

  // ------------------------------------------------------------------ çoklu çizgi (pts: [x, y, h])
  function mkPath(pts) {
    var s = [0];
    for (var k = 1; k < pts.length; k++) s.push(s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    return { pts: pts, s: s, len: s[s.length - 1] };
  }
  function segOf(path, d) {
    var s = path.s, lo = 0, hi = s.length - 1;
    if (d <= 0) return 0;
    if (d >= path.len) return Math.max(0, s.length - 2);
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (s[m] <= d) lo = m; else hi = m; }
    return lo;
  }
  /** Yol boyunca d metredeki nokta ve birim yön. */
  function at(path, d, o) {
    var P = path.pts, k = segOf(path, d), a = P[k], b = P[Math.min(P.length - 1, k + 1)];
    var L = (path.s[k + 1] - path.s[k]) || 1e-6, u = Math.max(0, Math.min(1, (d - path.s[k]) / L));
    o.x = a[0] + (b[0] - a[0]) * u; o.y = a[1] + (b[1] - a[1]) * u; o.h = a[2] + (b[2] - a[2]) * u;
    var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    o.dx = dx / l; o.dy = dy / l;
    return o;
  }
  function cut(path, d0, d1) {
    var out = [], o = {};
    at(path, d0, o); out.push([o.x, o.y, o.h]);
    for (var k = 1; k < path.pts.length - 1; k++) if (path.s[k] > d0 + 0.05 && path.s[k] < d1 - 0.05) out.push(path.pts[k].slice());
    at(path, d1, o); out.push([o.x, o.y, o.h]);
    return out;
  }
  /** Yönü düğümden dışarı doğru ölçülen kol açısı (6 m ilerideki noktaya göre; kısa kenarda uç). */
  function armDir(pts, rev) {
    var P = rev ? pts.slice().reverse() : pts, p0 = P[0], d = 0, q = P[P.length - 1];
    for (var k = 1; k < P.length; k++) { d += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (d >= 6) { q = P[k]; break; } }
    var dx = q[0] - p0[0], dy = q[1] - p0[1], l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }
  function segX(a, b, c, d) {
    var r1x = b[0] - a[0], r1y = b[1] - a[1], r2x = d[0] - c[0], r2y = d[1] - c[1], den = r1x * r2y - r1y * r2x;
    if (Math.abs(den) < 1e-9) return false;
    var qx = c[0] - a[0], qy = c[1] - a[1], u = (qx * r2y - qy * r2x) / den, v = (qx * r1y - qy * r1x) / den;
    return u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98;
  }
  function pathsCross(p, q) {
    for (var i = 0; i < p.length - 1; i++) for (var j = 0; j < q.length - 1; j++) if (segX(p[i], p[i + 1], q[j], q[j + 1])) return true;
    return false;
  }

  // ------------------------------------------------------------------ ağ kurulumu
  /**
   * roadInfo: RoadBuilder.build(...).info (merkez çizgi [x, h, y], sınıf, genişlik, kaldırım, yön, köprü, şerit).
   * Dönüş: ağ (düğümler, kenarlar, şeritler, bağlantılar, denetleyiciler, yaya geçitleri, ışık başları, araç havuzu).
   */
  function build(data, t, roadInfo, opts) {
    opts = opts || {};
    var cars = [], k, i, j;
    for (k = 0; k < roadInfo.length; k++) {
      var ri = roadInfo[k];
      if (!ri.car || ri.cls === 'service' || ri.pts.length < 2) continue;
      var P = ri.pts.map(function (p) { return [p[0], p[2], p[1]]; });
      if (ri.oneway === -1) P.reverse();
      cars.push({ cls: ri.cls, width: ri.width, sw: ri.sw, oneway: ri.oneway !== 0, lanes: ri.lanes || 0, bridge: ri.bridge || 0, P: P });
    }
    var cnt = {};
    cars.forEach(function (c) { c.P.forEach(function (p) { var kk = key(p[0], p[1]); cnt[kk] = (cnt[kk] || 0) + 1; }); });
    var nodes = [], nodeOf = {};
    var bx0 = t.xmin + 12, bx1 = t.xmin + t.width - 12, by0 = t.ymax - t.height + 12, by1 = t.ymax - 12;
    function nodeAt(p) {
      var kk = key(p[0], p[1]), n = nodeOf[kk];
      if (n === undefined) {
        n = nodeOf[kk] = nodes.length;
        nodes.push({ id: n, x: p[0], y: p[1], h: p[2], arms: [], ctrl: -1, ring: false,
          border: p[0] < bx0 || p[0] > bx1 || p[1] < by0 || p[1] > by1 });
      }
      return nodes[n];
    }
    // Kenarlar: yolu düğüm köşelerinden böl.
    var edges = [];
    cars.forEach(function (c) {
      var start = 0;
      for (var v = 1; v < c.P.length; v++) {
        if (v !== c.P.length - 1 && cnt[key(c.P[v][0], c.P[v][1])] < 2) continue;
        var pts = c.P.slice(start, v + 1), path = mkPath(pts);
        var a = nodeAt(c.P[start]), b = nodeAt(c.P[v]);
        start = v;
        if (path.len < 0.05 || (a === b && path.len < 8)) continue;
        edges.push({ id: edges.length, a: a.id, b: b.id, path: path, cls: c.cls, rank: RANK[c.cls] !== undefined ? RANK[c.cls] : 1,
          width: c.width, sw: c.sw, oneway: c.oneway, lanes: c.lanes, bridge: c.bridge, ring: false });
      }
    });
    edges.forEach(function (e) {
      var da = armDir(e.path.pts, false), db = armDir(e.path.pts, true);
      nodes[e.a].arms.push({ e: e.id, end: 0, ux: da[0], uy: da[1], ang: Math.atan2(da[1], da[0]) });
      nodes[e.b].arms.push({ e: e.id, end: 1, ux: db[0], uy: db[1], ang: Math.atan2(db[1], db[0]) });
    });
    nodes.forEach(function (n) { n.arms.sort(function (p, q) { return p.ang - q.ang; }); });

    // Dönel kavşak halkası: kısa (≤ 360 m) tek yönlü kenar döngüleri.
    var outOne = {};
    edges.forEach(function (e) { if (e.oneway) (outOne[e.a] = outOne[e.a] || []).push(e); });
    edges.forEach(function (e) {
      if (!e.oneway || e.path.len > 200) return;
      var stack = [[e.b, e.path.len, 0]], seen = {};
      while (stack.length) {
        var it = stack.pop();
        if (it[0] === e.a) { e.ring = true; break; }
        if (it[2] > 10 || it[1] > 360 || seen[it[0]]) continue;
        seen[it[0]] = 1;
        (outOne[it[0]] || []).forEach(function (f) { if (f.path.len < 200) stack.push([f.b, it[1] + f.path.len, it[2] + 1]); });
      }
    });
    edges.forEach(function (e) { if (e.ring) { nodes[e.a].ring = true; nodes[e.b].ring = true; } });

    // --- Kavşak kutusu: her kolun kesildiği mesafe (kesişen yolların yarı genişliği / açının sinüsü).
    nodes.forEach(function (n) {
      var m = n.arms.length;
      n.arms.forEach(function (arm) {
        var e = edges[arm.e], r = 0;
        if (m === 2) {
          var o = n.arms[0] === arm ? n.arms[1] : n.arms[0], dot = arm.ux * o.ux + arm.uy * o.uy;
          r = dot < -0.5 ? 2.5 : Math.max(e.width, edges[o.e].width) / 2 + 1;
        } else if (m >= 3) {
          n.arms.forEach(function (o) {
            if (o === arm) return;
            var w = edges[o.e].width / 2 + 0.6, sn = Math.abs(arm.ux * o.uy - arm.uy * o.ux);
            r = Math.max(r, w / Math.max(0.42, sn));
          });
          r = Math.min(16, r + 0.5);
        }
        arm.box = r;
      });
    });

    // --- Trafik ışıkları: OSM sinyal noktası (35 m içindeki kavşak) + ana yol kesişimleri.
    var osmSignals = (data.p || []).filter(function (p) { return p[0] === 'signal'; }).map(function (p) { return [p[1] / 10, p[2] / 10]; });
    var cand = [];
    nodes.forEach(function (n) {
      if (n.arms.length < 3 || n.ring || n.border) return;
      var majors = 0, top = 0;
      n.arms.forEach(function (a) { var r = edges[a.e].rank; if (r >= 3) majors++; if (r > top) top = r; });
      var osm = osmSignals.some(function (s) { return Math.hypot(s[0] - n.x, s[1] - n.y) < 35; });
      if (osm || majors >= 3 || (majors >= 2 && top >= 4 && n.arms.length >= 4)) cand.push({ n: n, osm: osm });
    });
    // 45 m içindeki aday düğümler (bölünmüş yolun iki kolu) tek denetleyici.
    var parent = cand.map(function (c, ix) { return ix; });
    function root(x) { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; }
    for (i = 0; i < cand.length; i++) for (j = i + 1; j < cand.length; j++) {
      if (Math.hypot(cand[i].n.x - cand[j].n.x, cand[i].n.y - cand[j].n.y) < 45) parent[root(i)] = root(j);
    }
    var groups = {};
    cand.forEach(function (c, ix) { (groups[root(ix)] = groups[root(ix)] || []).push(c); });
    var ctrls = [];
    Object.keys(groups).forEach(function (g) {
      var list = groups[g], ids = {}, arms = [];
      list.forEach(function (c) { ids[c.n.id] = 1; });
      list.forEach(function (c) {
        c.n.arms.forEach(function (a) {
          var e = edges[a.e], other = a.end === 0 ? e.b : e.a;
          if (ids[other]) { a.internal = true; return; }
          arms.push({ n: c.n, a: a, rank: e.rank, len: e.path.len });
        });
      });
      if (arms.length < 3) return;
      arms.sort(function (p, q) { return q.rank - p.rank || q.len - p.len; });
      var axis = arms[0].a.ang, cntA = 0, cntB = 0;
      arms.forEach(function (x) {
        var d = Math.abs(((x.a.ang - axis) % Math.PI + Math.PI) % Math.PI);
        x.phase = (d < Math.PI / 4 || d > Math.PI * 3 / 4) ? 0 : 1;
        if (x.phase === 0) cntA++; else cntB++;
      });
      if (!cntA || !cntB) return;
      var id = ctrls.length, cx = 0, cy = 0;
      list.forEach(function (c) { c.n.ctrl = id; cx += c.n.x; cy += c.n.y; });
      arms.forEach(function (x) { x.a.phase = x.phase; x.a.signal = true; });
      var cycle = SIG.gA + SIG.gB + 2 * (SIG.Y + SIG.AR);
      ctrls.push({ id: id, x: cx / list.length, y: cy / list.length, nodes: list.map(function (c) { return c.n.id; }),
        osm: list.some(function (c) { return c.osm; }), cycle: cycle, off: ((id * 17.31) % cycle) });
    });

    // --- Yaya geçitleri (kavşak kolları): kaldırımlı yol kolu (≥3 kollu kavşak) ya da sinyalli kol.
    var crossings = [];
    nodes.forEach(function (n) {
      if (n.arms.length < 3) return;
      n.arms.forEach(function (a) {
        var e = edges[a.e];
        if (e.bridge || a.internal) return;
        if (!(e.sw > 0) && !a.signal) return;
        if (e.path.len < a.box + 8) return;
        var dist = a.box + 1.6, o = {};
        at(e.path, a.end === 0 ? dist : e.path.len - dist, o);
        var c = { id: crossings.length, kind: a.signal ? 'signal' : 'plain', node: n.id, edge: e.id, x: o.x, y: o.y,
          h: t.at(o.x, o.y) + LIFT, ux: a.ux, uy: a.uy, width: e.width, ctrl: a.signal ? n.ctrl : -1, phase: a.signal ? a.phase : -1,
          peds: 0, lanes: [], conns: [], sw: e.sw };
        a.cross = c; crossings.push(c);
      });
    });

    // --- Yaya geçitleri (yol ortası): OSM crossing noktaları ve yaya yolunun taşıt yolunu kestiği OSM düğümleri.
    var mid = [];
    (data.p || []).forEach(function (p) { if (p[0] === 'crossing') mid.push({ x: p[1] / 10, y: p[2] / 10, osm: true }); });
    var footKeys = {};
    roadInfo.forEach(function (ri) {
      if (ri.car || ri.cls === 'steps') return;
      for (var q = 0; q < ri.pts.length; q++) {
        var p = ri.pts[q], kk = key(p[0], p[2]);
        if (!cnt[kk]) continue;
        var nb = footKeys[kk] || (footKeys[kk] = { x: p[0], y: p[2], nb: [] });
        if (q > 0) nb.nb.push(ri.pts[q - 1]);
        if (q < ri.pts.length - 1) nb.nb.push(ri.pts[q + 1]);
      }
    });
    Object.keys(footKeys).forEach(function (kk) { var f = footKeys[kk]; mid.push({ x: f.x, y: f.y, nb: f.nb }); });
    mid.forEach(function (m) {
      var best = null, bd = 1e9, o = {};
      edges.forEach(function (e) {
        if (e.bridge) return;
        var bb = e.path.pts;
        for (var q = 0; q < bb.length - 1; q++) {
          var ax = bb[q][0], ay = bb[q][1], dx = bb[q + 1][0] - ax, dy = bb[q + 1][1] - ay, L2 = dx * dx + dy * dy || 1e-9;
          var u = Math.max(0, Math.min(1, ((m.x - ax) * dx + (m.y - ay) * dy) / L2)), px = ax + dx * u, py = ay + dy * u;
          var d = Math.hypot(m.x - px, m.y - py);
          if (d < bd) { bd = d; best = { e: e, s: e.path.s[q] + Math.sqrt(L2) * u }; }
        }
      });
      if (!best || bd > best.e.width / 2 + 3) return;
      var e = best.e, na = nodes[e.a], nb2 = nodes[e.b];
      var armA = na.arms.filter(function (a) { return a.e === e.id && a.end === 0; })[0], armB = nb2.arms.filter(function (a) { return a.e === e.id && a.end === 1; })[0];
      var rA = (armA.box || 0) + (armA.cross ? 4 : 0) + 4, rB = (armB.box || 0) + (armB.cross ? 4 : 0) + 4;
      if (best.s < rA || best.s > e.path.len - rB) return;
      at(e.path, best.s, o);
      // Yaya yolu düğümü: komşuları yolun iki yanında olmalı (yolu gerçekten kesiyor).
      if (m.nb) {
        var left = 0, right = 0;
        m.nb.forEach(function (q) { var cr = o.dx * (q[2] - o.y) - o.dy * (q[0] - o.x); if (cr > 0.5) left++; else if (cr < -0.5) right++; });
        if (!left || !right) return;
      }
      if (crossings.some(function (c) { return c.edge === e.id && c.mid && Math.abs(c.s - best.s) < 12; })) return;
      crossings.push({ id: crossings.length, kind: 'zebra', mid: true, osm: !!m.osm, node: -1, edge: e.id, s: best.s, x: o.x, y: o.y,
        h: t.at(o.x, o.y) + LIFT, ux: o.dx, uy: o.dy, width: e.width, ctrl: -1, phase: -1, peds: 0, lanes: [], conns: [], sw: e.sw });
    });

    // --- Şeritler.
    var lanes = [], lgroups = [];
    function trimAt(n, e, end, incoming) {
      var arm = nodes[n].arms.filter(function (a) { return a.e === e.id && a.end === end; })[0];
      if (!arm) return 0;
      var r = arm.box || 0;
      if (arm.cross) r += 3.4;
      if (incoming && arm.signal) r += 1.4;
      return r;
    }
    edges.forEach(function (e) {
      var dirs = e.oneway ? [1] : [1, -1];
      var nF, nB;
      if (e.oneway) nF = e.lanes > 0 ? e.lanes : (e.width >= 6.4 ? 2 : 1);
      else if (e.lanes > 0) { nF = Math.max(1, Math.ceil(e.lanes / 2)); nB = Math.max(1, Math.floor(e.lanes / 2)); }
      else { nF = nB = e.width >= 12 ? 2 : 1; }
      e.lanesOf = {};
      dirs.forEach(function (dir) {
        var n = dir > 0 ? nF : nB, from = dir > 0 ? e.a : e.b, to = dir > 0 ? e.b : e.a;
        var base = dir > 0 ? e.path : mkPath(e.path.pts.slice().reverse());
        var t0 = trimAt(from, e, dir > 0 ? 0 : 1, false), t1 = trimAt(to, e, dir > 0 ? 1 : 0, true);
        if (nodes[from].arms.length < 2) t0 = 0;
        if (nodes[to].arms.length < 2) t1 = 0;
        var room = base.len - 2;
        if (t0 + t1 > room) { var sc = Math.max(0, room) / (t0 + t1 || 1); t0 *= sc; t1 *= sc; }
        var cb = cut(base, t0, base.len - t1);
        var N2 = RoadBuilder.normals(cb), lw = (e.oneway ? e.width : e.width / 2) / n;
        var gid = lgroups.length, grp = [];
        for (var ix = 0; ix < n; ix++) {
          var off = -e.width / 2 + lw * (ix + 0.5), pts = [];
          for (var q = 0; q < cb.length; q++) {
            var x = cb[q][0] + N2[q][0] * off, y = cb[q][1] + N2[q][1] * off;
            pts.push([x, y, e.bridge ? cb[q][2] : t.at(x, y) + LIFT]);
          }
          var L = { id: lanes.length, edge: e.id, dir: dir, idx: ix, n: n, lw: lw, group: gid, path: mkPath(pts), from: from, to: to,
            v0: VMAX[e.cls] || 8.3, rank: e.ring ? 9 : e.rank, conns: [], veh: [], left: -1, right: -1, cross: [], bridge: e.bridge,
            sink: false, source: nodes[from].arms.length === 1, border: nodes[to].border, t0: t0 };
          lanes.push(L); grp.push(L.id);
        }
        for (var g = 0; g < grp.length; g++) { lanes[grp[g]].left = g + 1 < grp.length ? grp[g + 1] : -1; lanes[grp[g]].right = g > 0 ? grp[g - 1] : -1; }
        lgroups.push(grp);
        e.lanesOf[dir] = grp;
      });
    });

    // Yol ortası geçitlerini şeritlere bağla (geçidin şerit üzerindeki konumu).
    crossings.forEach(function (c) {
      if (!c.mid) return;
      var e = edges[c.edge];
      [1, -1].forEach(function (dir) {
        (e.lanesOf[dir] || []).forEach(function (lid) {
          var L = lanes[lid], s = (dir > 0 ? c.s : e.path.len - c.s) - L.t0;
          if (s > 1 && s < L.path.len - 1) { L.cross.push({ s: s, c: c }); c.lanes.push({ lane: lid, s: s }); }
        });
      });
    });
    lanes.forEach(function (L) { L.cross.sort(function (p, q) { return p.s - q.s; }); });

    // --- Kavşak bağlantıları (Bezier).
    var conns = [];
    function tangentEnd(path) { var o = {}; at(path, path.len - 0.01, o); return [o.dx, o.dy]; }
    function tangentStart(path) { var o = {}; at(path, 0.01, o); return [o.dx, o.dy]; }
    function bezier(L, M) {
      var A = L.path.pts[L.path.pts.length - 1], B = M.path.pts[0], d0 = tangentEnd(L.path), d3 = tangentStart(M.path);
      var D = Math.hypot(B[0] - A[0], B[1] - A[1]), kk = D * 0.4, pts = [];
      var n = Math.max(2, Math.ceil(D / 1.5));
      var flat = !L.bridge && !M.bridge;
      for (var q = 0; q <= n; q++) {
        var u = q / n, w = 1 - u;
        var x = w * w * w * A[0] + 3 * w * w * u * (A[0] + d0[0] * kk) + 3 * w * u * u * (B[0] - d3[0] * kk) + u * u * u * B[0];
        var y = w * w * w * A[1] + 3 * w * w * u * (A[1] + d0[1] * kk) + 3 * w * u * u * (B[1] - d3[1] * kk) + u * u * u * B[1];
        pts.push([x, y, flat ? t.at(x, y) + LIFT : A[2] + (B[2] - A[2]) * u]);
      }
      return pts;
    }
    function minRadius(pts) {
      var R = 1e9;
      for (var q = 1; q < pts.length - 1; q++) {
        var a = pts[q - 1], b = pts[q], c = pts[q + 1];
        var ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
        var cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        if (cr > 1e-6) R = Math.min(R, ab * bc * ca / (2 * cr));
      }
      return R;
    }
    function addConn(L, M, turn, node) {
      var pts = bezier(L, M), path = mkPath(pts);
      var vR = Math.sqrt(2.4 * Math.min(minRadius(pts), 400));
      var C = { id: conns.length, conn: true, node: node.id, from: L.id, to: M.id, turn: turn, path: path, v0: Math.max(3, Math.min(L.v0, M.v0, vR)),
        veh: [], conflicts: [], yields: [], cross: [], bridge: L.bridge || M.bridge, crossIn: null, crossOut: null };
      conns.push(C); L.conns.push(C.id);
      return C;
    }
    nodes.forEach(function (n) {
      var m = n.arms.length;
      if (m < 2) return;
      var inG = [], outG = [];
      n.arms.forEach(function (a) {
        var e = edges[a.e];
        var inDir = a.end === 1 ? 1 : -1, outDir = a.end === 0 ? 1 : -1;
        if (e.lanesOf[inDir]) inG.push({ arm: a, lanes: e.lanesOf[inDir] });
        if (e.lanesOf[outDir]) outG.push({ arm: a, lanes: e.lanesOf[outDir] });
      });
      inG.forEach(function (gi) {
        var Lin = gi.lanes.map(function (id) { return lanes[id]; }), din = tangentEnd(Lin[0].path);
        outG.forEach(function (go) {
          if (go.arm === gi.arm) return;
          var Lout = go.lanes.map(function (id) { return lanes[id]; }), dout = tangentStart(Lout[0].path);
          var ang = Math.atan2(din[0] * dout[1] - din[1] * dout[0], din[0] * dout[0] + din[1] * dout[1]);
          if (Math.abs(ang) > 2.65) return;
          var nI = Lin.length, nO = Lout.length, q;
          var turn = m === 2 || Math.abs(ang) < 0.52 ? 0 : ang > 0 ? 1 : -1;
          if (n.ring || (m === 2)) turn = Math.abs(ang) < 0.52 || m === 2 ? 0 : turn;
          if (turn === 0) for (q = 0; q < nI; q++) addConn(Lin[q], Lout[Math.min(q, nO - 1)], 0, n);
          else if (turn < 0) addConn(Lin[0], Lout[0], -1, n);
          else addConn(Lin[nI - 1], Lout[nO - 1], 1, n);
        });
        // Bağlantısız kalan şerit: komşu şeridin hedeflerini paylaşır (ör. T kavşağında orta şerit).
        Lin.forEach(function (L, q) {
          if (L.conns.length) return;
          for (var dd = 1; dd < Lin.length; dd++) {
            var src = Lin[q - dd] && Lin[q - dd].conns.length ? Lin[q - dd] : Lin[q + dd] && Lin[q + dd].conns.length ? Lin[q + dd] : null;
            if (!src) continue;
            src.conns.forEach(function (cid) { var c0 = conns[cid]; addConn(L, lanes[c0.to], c0.turn, n); });
            break;
          }
        });
      });
    });
    lanes.forEach(function (L) { L.sink = L.conns.length === 0; });

    // Çakışmalar ve öncelik.
    var byNode = {};
    conns.forEach(function (c) { (byNode[c.node] = byNode[c.node] || []).push(c); });
    Object.keys(byNode).forEach(function (nid) {
      var list = byNode[nid], n = nodes[nid];
      for (var p = 0; p < list.length; p++) for (var q = p + 1; q < list.length; q++) {
        var c1 = list[p], c2 = list[q], L1 = lanes[c1.from], L2 = lanes[c2.from];
        if (L1.group === L2.group && c1.to !== c2.to) continue;
        if (c1.to === c2.to || pathsCross(c1.path.pts, c2.path.pts)) {
          c1.conflicts.push(c2.id); c2.conflicts.push(c1.id);
          if (yieldsTo(c1, c2, n)) c1.yields.push(c2.id); else if (yieldsTo(c2, c1, n)) c2.yields.push(c1.id);
        }
      }
    });
    function pri(c, n) {
      var L = lanes[c.from];
      if (n.ctrl >= 0) return c.turn === 0 ? 2 : c.turn === -1 ? 1 : 0;
      return L.rank * 3 + (c.turn === 0 ? 1 : 0);
    }
    function yieldsTo(c1, c2, n) {
      var p1 = pri(c1, n), p2 = pri(c2, n);
      if (p1 !== p2) return p1 < p2;
      if (n.ctrl >= 0) return false;
      // Eşit öncelik: sağdan gelene yol verilir.
      var L1 = lanes[c1.from], L2 = lanes[c2.from], d1 = tangentEnd(L1.path), A2 = L2.path.pts[L2.path.pts.length - 1];
      var A1 = L1.path.pts[L1.path.pts.length - 1];
      return d1[0] * (A2[1] - A1[1]) - d1[1] * (A2[0] - A1[0]) < 0;
    }

    // Kavşak geçitlerini bağlantılara bağla (geçide giren/çıkan kol).
    nodes.forEach(function (n) {
      n.arms.forEach(function (a) {
        if (!a.cross) return;
        var e = edges[a.e], inDir = a.end === 1 ? 1 : -1, outDir = a.end === 0 ? 1 : -1;
        (e.lanesOf[inDir] || []).forEach(function (lid) {
          a.cross.lanes.push({ lane: lid, s: lanes[lid].path.len + 1.7, end: true });
          lanes[lid].conns.forEach(function (cid) { conns[cid].crossIn = a.cross; a.cross.conns.push(cid); });
        });
        (e.lanesOf[outDir] || []).forEach(function (lid) {
          conns.forEach(function (c) { if (c.to === lid) { c.crossOut = a.cross; a.cross.conns.push(c.id); } });
        });
      });
    });

    // Işık başları: her sinyalli yaklaşımın en sağ şeridinin durma çizgisinde, yolun sağında.
    var heads = [];
    lgroups.forEach(function (grp) {
      var L = lanes[grp[0]], n = nodes[L.to];
      if (n.ctrl < 0) return;
      var e = edges[L.edge], arm = n.arms.filter(function (a) { return a.e === e.id && a.end === (L.dir > 0 ? 1 : 0); })[0];
      if (!arm || !arm.signal) return;
      var o = {}; at(L.path, L.path.len, o);
      var off = L.lw / 2 + (e.sw > 0 ? 0.9 : 0.6), x = o.x + o.dy * off, y = o.y - o.dx * off;
      heads.push({ x: x, y: y, h: t.at(x, y) + LIFT + (e.sw > 0 ? 0.15 : 0), ang: Math.atan2(-o.dy, -o.dx), ctrl: n.ctrl, phase: arm.phase, lane: L.id });
      grp.forEach(function (id) { lanes[id].ctrl = n.ctrl; lanes[id].phase = arm.phase; });
    });
    lanes.forEach(function (L) { if (L.ctrl === undefined) { L.ctrl = -1; L.phase = -1; } });

    var net = { nodes: nodes, edges: edges, lanes: lanes, conns: conns, groups: lgroups, ctrls: ctrls, crossings: crossings, heads: heads,
      veh: [], free: [], time: 0, spawnT: 0, seed: opts.seed || 1, r: rng(opts.seed || 1), t: t, active: 0,
      sources: lanes.filter(function (L) { return L.source && !L.sink; }), osmSignals: osmSignals.length };
    var pool = opts.pool || 260;
    for (k = 0; k < pool; k++) { var v = { id: k, active: false }; net.veh.push(v); net.free.push(v); }
    return net;
  }

  // ------------------------------------------------------------------ sinyaller
  /** Denetleyicinin bir fazı için ışık: 'G' yeşil, 'Y' sarı, 'R' kırmızı. */
  function signal(ctrl, phase, time) {
    var tt = ((time + ctrl.off) % ctrl.cycle + ctrl.cycle) % ctrl.cycle;
    var a0 = SIG.gA, a1 = a0 + SIG.Y, a2 = a1 + SIG.AR, b0 = a2 + SIG.gB, b1 = b0 + SIG.Y;
    if (phase === 0) return tt < a0 ? 'G' : tt < a1 ? 'Y' : 'R';
    return tt >= a2 && tt < b0 ? 'G' : tt >= b0 && tt < b1 ? 'Y' : 'R';
  }
  /** Yayaların bu kolu geçebileceği kalan süre (s): kolun fazı kırmızı, diğer faz yeşilken. */
  function walkLeft(ctrl, phase, time) {
    var tt = ((time + ctrl.off) % ctrl.cycle + ctrl.cycle) % ctrl.cycle;
    var a0 = SIG.gA, a1 = a0 + SIG.Y, a2 = a1 + SIG.AR, b0 = a2 + SIG.gB;
    if (phase === 0) return tt >= a2 && tt < b0 ? b0 - tt : 0;
    return tt < a0 ? a0 - tt : 0;
  }

  // ------------------------------------------------------------------ araçlar
  function density(hour) {
    // Kent içi tipik günlük trafik profili (sabah ve akşam zirvesi).
    var P = [0.12, 0.1, 0.08, 0.08, 0.1, 0.18, 0.35, 0.62, 0.86, 0.76, 0.66, 0.66, 0.7, 0.7, 0.68, 0.7, 0.76, 0.86, 0.84, 0.72, 0.55, 0.42, 0.3, 0.18];
    var h = ((hour % 24) + 24) % 24, a = Math.floor(h), u = h - a;
    return P[a] + (P[(a + 1) % 24] - P[a]) * u;
  }
  function insert(list, v) {
    var i = 0; while (i < list.length && list[i].s > v.s) i++;
    list.splice(i, 0, v);
  }
  function remove(list, v) { var i = list.indexOf(v); if (i >= 0) list.splice(i, 1); }

  function chooseType(r, rank) {
    for (var tries = 0; tries < 4; tries++) {
      var ix = pick(r, MIX);
      if (!TYPES[ix].big || rank >= 3) return ix;
    }
    return 0;
  }
  function spawn(net, L, s, v0frac) {
    var v = net.free.pop();
    if (!v) return null;
    var r = net.r, ty = chooseType(r, L.rank);
    v.active = true; v.type = TYPES[ty]; v.ti = ty; v.piece = L; v.prev = null; v.s = s; v.v = (v0frac || 0) * L.v0; v.acc = 0;
    v.drv = 0.9 + r() * 0.22; v.r = rng((net.seed * 7919 + v.id * 104729 + Math.floor(net.time * 10)) >>> 0);
    v.paint = r(); v.go = null; v.plan = null; v.lc = 0; v.blink = 0; v.lcBlink = 0; v.lcT = r() * 0.6; v.stuck = 0; v.wait = 0;
    v.wheel = 0; v.pitch = 0; v.roll = 0; v.red = false; v.brake = false; v.age = 0;
    insert(L.veh, v); net.active++;
    plan(net, v);
    return v;
  }
  function despawn(net, v) {
    remove(v.piece.veh, v); v.active = false; v.piece = null; v.prev = null; v.go = null; v.plan = null; net.free.push(v); net.active--;
  }
  /** Rota: aynı yöndeki şeritlerin tüm çıkışlarından biri seçilir (düz > sağ > sol; ana yollar tercih edilir). */
  function plan(net, v) {
    var L = v.piece, grp = net.groups[L.group], opts = [], w = [];
    var strict = v.type.big;
    for (var pass = 0; pass < 2 && !opts.length; pass++, strict = false) grp.forEach(function (id) {
      net.lanes[id].conns.forEach(function (cid) {
        var c = net.conns[cid], M = net.lanes[c.to];
        if (strict && M.rank < 2 && M.rank < L.rank) return;
        opts.push(c); w.push((c.turn === 0 ? 3 : c.turn < 0 ? 1.3 : 1) * (1 + M.rank * 0.25) * (M.sink && !net.lanes[c.to].border ? 0.35 : 1) / (1 + Math.abs(net.lanes[c.from].idx - L.idx) * 0.5));
      });
    });
    v.plan = opts.length ? opts[pick(v.r, w)] : null;
  }
  function idmAcc(v, v0, gap, dv, rain) {
    var a = v.type.a, b = 2.2, T = (v.type.big ? 1.6 : 1.25) * (rain ? 1.25 : 1), s0 = 2.0;
    var ss = s0 + Math.max(0, v.v * T + v.v * dv / (2 * Math.sqrt(a * b)));
    var g = Math.max(0.1, gap), r = v0 > 0.1 ? v.v / v0 : 3;
    return Math.max(-9, a * (1 - r * r * r * r - (ss / g) * (ss / g)));
  }
  function tail(list) { return list.length ? list[list.length - 1] : null; }

  /** Araç şerit sonundaki bağlantıya girebilir mi? (ışık, yaya, çakışan araç, öncelik, çıkışta yer) */
  function canEnter(net, v, c, rem) {
    var L = v.piece;
    v.red = false;
    if (L.ctrl >= 0) {
      var st = signal(net.ctrls[L.ctrl], L.phase, net.time);
      if (st === 'R') { v.red = true; return false; }
      if (st === 'Y' && rem > v.v * v.v / 6 + 0.5) { v.red = true; return false; }
    }
    if (c.crossIn && c.crossIn.peds > 0) return false;
    if (c.crossOut && c.crossOut.peds > 0) return false;
    var k;
    for (k = 0; k < c.conflicts.length; k++) {
      var cf = net.conns[c.conflicts[k]];
      if (cf.veh.length) return false;
      var fr = net.lanes[cf.from].veh[0];
      if (fr && fr.go === cf) return false;
    }
    if (v.wait < 6) {
      for (k = 0; k < c.yields.length; k++) {
        var c2 = net.conns[c.yields[k]], L2 = net.lanes[c2.from], f = L2.veh[0];
        if (!f || f.plan !== c2) continue;
        if (L2.ctrl >= 0 && signal(net.ctrls[L2.ctrl], L2.phase, net.time) !== 'G') continue;
        var r2 = L2.path.len - f.s;
        if (r2 < 40 && r2 / Math.max(f.v, 1.5) < 3.5) return false;
        if (f.go === c2) return false;
      }
    }
    // Kavşak kutusunu kilitleme: çıkış şeridinde, bağlantıdaki araçlarla birlikte bu araca da yer olmalı.
    var M = net.lanes[c.to], tl = tail(M.veh), need = v.type.len + 1.5;
    for (k = 0; k < c.veh.length; k++) need += c.veh[k].type.len + 2;
    if (tl && tl.s - tl.type.len < need) return false;
    var tc = tail(c.veh);
    if (tc && tc.s - tc.type.len < v.type.len * 0.3 + 2) return false;
    return true;
  }

  /** Öndeki engele boşluk ve hız farkı (aynı parça, sonraki parçalar, durma çizgisi, geçit). */
  function leader(net, v, out) {
    var p = v.piece, list = p.veh, i = list.indexOf(v);
    out.gap = 1e9; out.lv = 0; out.vNext = p.v0;
    if (i > 0) { var Ld = list[i - 1]; out.gap = Ld.s - Ld.type.len - v.s; out.lv = Ld.v; }
    var dist = p.len - v.s;
    if (!p.conn) {
      for (var k = 0; k < p.cross.length; k++) {
        var cr = p.cross[k];
        if (cr.s < v.s - 0.5) continue;
        if (cr.s - v.s > 45) break;
        if (cr.c.peds > 0) { var g = cr.s - 2.6 - v.s; if (g < out.gap) { out.gap = g; out.lv = 0; } }
      }
    }
    if (out.gap < dist) return out;
    var next = null;
    if (!p.conn) {
      if (p.sink) { if (!p.border && dist + 1 < out.gap) { out.gap = dist + 1; out.lv = 0; } return out; }
      if (!v.go) {
        if (dist - 0.3 < out.gap) { out.gap = dist - 0.3; out.lv = 0; }
        return out;
      }
      next = v.go;
    } else next = net.lanes[p.to];
    out.vNext = next.v0;
    var acc = dist;
    for (var hop = 0; hop < 3 && next; hop++) {
      var tl = tail(next.veh);
      if (tl) { var g2 = acc + tl.s - tl.type.len; if (g2 < out.gap) { out.gap = g2; out.lv = tl.v; } return out; }
      acc += next.len;
      if (acc > 90) return out;
      next = next.conn ? net.lanes[next.to] : null;
    }
    return out;
  }

  /**
   * Görüş odağı ağırlığı: araç havuzu kameranın baktığı bölgede yoğunlaşır (uzaktaki araçlar zaten nokta kadar
   * küçüktür). focus yoksa her yer eşit.
   */
  function nearW(net, x, y) {
    if (!net.focus) return 1;
    return 0.03 + Math.exp(-Math.hypot(x - net.focus[0], y - net.focus[1]) / 420);
  }
  function midOf(L) { return L.path.pts[L.path.pts.length >> 1]; }

  var LD = { gap: 0, lv: 0, vNext: 0 };
  /** Simülasyonu dt saniye ilerletir. env: { hour, rain } */
  function step(net, dt, env) {
    env = env || {};
    var sub = Math.max(1, Math.ceil(dt / 0.05)), h = dt / sub;
    for (var q = 0; q < sub; q++) tick(net, h, env);
  }
  function tick(net, dt, env) {
    net.time += dt;
    var rain = !!env.rain, list = net.veh, k, v;
    // 1) İvmeler
    for (k = 0; k < list.length; k++) {
      v = list[k]; if (!v.active) continue;
      var p = v.piece, rem = p.len - v.s;
      if (!p.conn && !v.go && v.plan && !p.sink) {
        if (v.plan.from !== p.id) {
          // İstenen şeride geçilemedi: bu şeridin çıkışlarından biri.
          var alt = p.conns.map(function (id) { return net.conns[id]; }), same = alt.filter(function (c) { return net.lanes[c.to].edge === net.lanes[v.plan.to].edge; });
          if (rem < 30) v.plan = (same.length ? same : alt)[Math.floor(v.r() * (same.length ? same.length : alt.length))] || null;
        }
        // Çıkışı uzun süre dolu kalan sürücü aynı şeritten başka bir çıkışa yönelir.
        if (v.wait > 8 && rem < 6 && !v.red && p.veh[0] === v && p.conns.length > 1) {
          var others = p.conns.filter(function (id) { return id !== v.plan.id; });
          v.plan = net.conns[others[Math.floor(v.r() * others.length)]]; v.wait = 0;
        }
        var commit = Math.max(4, v.v * v.v / 5 + 4);
        if (v.plan && v.plan.from === p.id && rem < commit && canEnter(net, v, v.plan, rem)) v.go = v.plan;
      }
      leader(net, v, LD);
      var v0 = p.v0 * v.drv * (rain ? 0.88 : 1);
      if (!p.conn && v.go) v0 = Math.min(v0, Math.sqrt(LD.vNext * LD.vNext + 2 * 1.8 * Math.max(0, rem)));
      v.acc = idmAcc(v, v0, LD.gap, v.v - LD.lv, rain);
      v.lead = LD.gap;
    }
    // 2) Şerit değiştirme (MOBIL benzeri)
    for (k = 0; k < list.length; k++) {
      v = list[k]; if (!v.active || v.piece.conn) continue;
      v.lcT -= dt;
      if (v.lcT > 0 || Math.abs(v.lc) > 0.3 || v.go) continue;
      v.lcT = 0.6;
      tryLaneChange(net, v, rain);
    }
    // 3) Hareket ve parça geçişleri
    for (k = 0; k < list.length; k++) {
      v = list[k]; if (!v.active) continue;
      v.age += dt;
      v.v = Math.max(0, v.v + v.acc * dt);
      v.s += v.v * dt;
      v.brake = v.acc < -0.7 || v.v < 0.3;
      if (v.lc !== 0) { var dl = Math.min(Math.abs(v.lc), 1.1 * dt); v.lc -= v.lc > 0 ? dl : -dl; }
      if (v.lcBlink > 0) v.lcBlink -= dt;
      if (v.v < 0.15) { v.stuck += dt; if (!v.go) v.wait += dt; } else { v.stuck = 0; v.wait = 0; }
      var guard = 0;
      while (v.active && v.s >= v.piece.len && guard++ < 4) {
        var P = v.piece, over = v.s - P.len;
        if (!P.conn) {
          if (P.sink) { despawn(net, v); break; }
          if (!v.go) { v.s = P.len; v.v = 0; break; }
          // Odağa çok uzak araç bölgeden çıkar (havuz görünen yere döner).
          if (net.focus) { var ep = P.path.pts[P.path.pts.length - 1]; if (Math.hypot(ep[0] - net.focus[0], ep[1] - net.focus[1]) > 1200 && net.r() < 0.6) { despawn(net, v); break; } }
          remove(P.veh, v); v.prev = P; v.piece = v.go; v.go = null; v.s = over; insert(v.piece.veh, v);
        } else {
          remove(P.veh, v); v.prev = P; v.piece = net.lanes[P.to]; v.s = over; insert(v.piece.veh, v); plan(net, v);
        }
      }
      if (!v.active) continue;
      var Pc = v.piece;
      if (Pc.sink && !Pc.border && Pc.len - v.s < 1.6 && v.v < 0.6) { despawn(net, v); continue; }
      // Kilitlenme güvencesi: uzun süre kıpırdamayan araç (kırmızıda bekleyen hariç) bölgeden çıkar; görüş
      // alanından uzaktaysa daha erken.
      if (v.stuck > 25 && !v.red) {
        var far = !net.focus;
        if (!far) { var pe = {}; at(Pc.path, Math.min(v.s, Pc.len), pe); far = Math.hypot(pe.x - net.focus[0], pe.y - net.focus[1]) > 350; }
        if (far || v.stuck > 90) { despawn(net, v); continue; }
      }
      // Sinyal: dönüş planı varsa son 45 m'de ve bağlantıdayken; şerit değiştirirken.
      var turn = Pc.conn ? Pc.turn : v.plan && Pc.len - v.s < 45 ? v.plan.turn : 0;
      v.blink = v.lcBlink > 0 ? v.lcDir : turn;
    }
    // 4) Doğurma
    net.spawnT -= dt;
    var target = Math.round(net.veh.length * density(env.hour === undefined ? 12 : env.hour) * (rain ? 0.85 : 1));
    if (net.spawnT <= 0) {
      net.spawnT = 0.2;
      // Saat ileri alındıysa (büyük açık) ağ hemen doldurulur; normalde araçlar bölge sınırından ve çıkmazlardan girer.
      if (net.active < target * 0.7) fill(net, env.hour === undefined ? 12 : env.hour, rain);
      else for (var n2 = 0; n2 < 3 && net.active < target; n2++) {
        var L = entry(net);
        if (!L) continue;
        var tl = tail(L.veh);
        if (!tl || tl.s - tl.type.len > 14) spawn(net, L, 0, 0.6);
      }
    }
    net.target = target;
  }

  /**
   * Giriş şeridi: bölge sınırı/çıkmaz (gerçek giriş) ya da odağa 350–900 m uzaklıktaki bir kavşaktan çıkan şerit
   * (yan sokaktan katılan araç). Odağa yakın girişler tercih edilir.
   */
  function entry(net) {
    var r = net.r, L, k;
    if (!net.focus || r() < 0.35) {
      for (k = 0; k < 8; k++) {
        L = net.sources[Math.floor(r() * net.sources.length)];
        if (L && r() < nearW(net, L.path.pts[0][0], L.path.pts[0][1]) * 4) return L;
      }
      return net.focus ? null : L;
    }
    for (k = 0; k < 16; k++) {
      L = net.lanes[Math.floor(r() * net.lanes.length)];
      if (L.sink || L.path.len < 20) continue;
      var p0 = L.path.pts[0], d = Math.hypot(p0[0] - net.focus[0], p0[1] - net.focus[1]);
      if (d < 350 || d > 900) continue;
      if (r() < (1 + L.rank) / 7) return L;
    }
    return null;
  }

  function tryLaneChange(net, v, rain) {
    var L = v.piece, rem = L.len - v.s;
    if (rem < 18 || v.v < 1) return;
    var want = v.plan ? net.lanes[v.plan.from] : null, mand = want && want.group === L.group && want.idx !== L.idx ? (want.idx > L.idx ? 1 : -1) : 0;
    var best = null, bestGain = 0.3;
    [L.left, L.right].forEach(function (cid, side) {
      if (cid < 0) return;
      var C = net.lanes[cid], dir = side === 0 ? 1 : -1, sC = v.s * C.path.len / L.path.len;
      var lead = null, fol = null;
      for (var k = 0; k < C.veh.length; k++) { if (C.veh[k].s > sC) lead = C.veh[k]; else { fol = C.veh[k]; break; } }
      var gl = lead ? lead.s - lead.type.len - sC : 200, gf = fol ? sC - v.type.len - fol.s : 200;
      if (gl < 2 || gf < 3) return;
      if (fol && idmAcc(fol, C.v0 * fol.drv, gf, fol.v - v.v, rain) < -3) return;
      var aNew = idmAcc(v, C.v0 * v.drv, gl, lead ? v.v - lead.v : 0, rain);
      var gain = aNew - v.acc + (dir < 0 ? 0.15 : -0.15) + (mand === dir ? 3 : mand === -dir ? -5 : 0);
      if (mand === 0 && rem < 60) gain -= 0.5;
      if (gain > bestGain) { bestGain = gain; best = { C: C, s: sC, dir: dir }; }
    });
    if (!best) return;
    remove(L.veh, v); v.piece = best.C; v.s = best.s; insert(best.C.veh, v);
    v.lc = -best.dir * L.lw; v.lcDir = best.dir; v.lcBlink = 2.6;
  }

  // ------------------------------------------------------------------ duruş (çizim için)
  var PA = {}, PB = {};
  function along(net, v, d, o) {
    var p = v.piece;
    if (d > p.len) {
      var nx = p.conn ? net.lanes[p.to] : v.go || v.plan;
      if (nx && d - p.len <= nx.len) return at(nx.path, d - p.len, o);
      at(p.path, p.len, o); var e = d - p.len; o.x += o.dx * e; o.y += o.dy * e; return o;
    }
    if (d < 0) {
      var pv = v.prev;
      if (pv && pv.len + d >= 0) return at(pv.path, pv.len + d, o);
      at(p.path, 0, o); o.x += o.dx * d; o.y += o.dy * d; return o;
    }
    return at(p.path, d, o);
  }
  /** Aracın dünya duruşu: konum, sapma, yunuslama (yokuş + fren), yalpa (yan eğim). */
  function pose(net, v, dt, o) {
    var t = net.t, ty = v.type, c = v.s - ty.len / 2;
    along(net, v, c + ty.wb / 2, PA); along(net, v, c - ty.wb / 2, PB);
    var dx = PA.x - PB.x, dy = PA.y - PB.y, l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    var nx = -dy, ny = dx, lc = v.lc;
    var x = (PA.x + PB.x) / 2 + nx * lc, y = (PA.y + PB.y) / 2 + ny * lc;
    var flat = !v.piece.bridge && !(v.prev && v.prev.bridge && v.s < ty.len);
    var hf, hr, roll = 0;
    if (flat) {
      hf = t.at(PA.x + nx * lc, PA.y + ny * lc) + LIFT; hr = t.at(PB.x + nx * lc, PB.y + ny * lc) + LIFT;
      var hl = t.at(x + nx * ty.track / 2, y + ny * ty.track / 2), hR = t.at(x - nx * ty.track / 2, y - ny * ty.track / 2);
      roll = Math.atan2(hl - hR, ty.track);
    } else { hf = PA.h; hr = PB.h; }
    var pitch = Math.atan2(hf - hr, ty.wb), k = Math.min(1, dt * 7);
    v.pitch += (pitch + Math.max(-6, Math.min(3, v.acc)) * 0.006 - v.pitch) * k;
    v.roll += (roll - v.roll) * k;
    v.wheel += v.v * dt / ty.r;
    o.x = x; o.y = y; o.h = (hf + hr) / 2; o.yaw = Math.atan2(dy, dx); o.pitch = v.pitch; o.roll = v.roll;
    return o;
  }

  /** Başlangıçta ağı saat yoğunluğuna göre doldurur (şerit uzunluğu ve sınıfıyla ağırlıklı). */
  function fill(net, hour, rain) {
    var target = Math.round(net.veh.length * density(hour) * (rain ? 0.85 : 1)), r = net.r, cand = [], w = [];
    net.lanes.forEach(function (L) { if (L.path.len > 12) { var m = midOf(L); cand.push(L); w.push(L.path.len * (1 + L.rank) * nearW(net, m[0], m[1])); } });
    for (var tries = 0; tries < target * 6 && net.active < target && cand.length; tries++) {
      var L = cand[pick(r, w)], s = 6 + r() * (L.path.len - 10), ok = true;
      for (var k = 0; k < L.veh.length; k++) if (Math.abs(L.veh[k].s - s) < 16) { ok = false; break; }
      if (ok) spawn(net, L, s, 0.5);
    }
  }

  // Şerit ve parçaların ortak uzunluk alanı (len) — parça arayüzü.
  function finalize(net) {
    net.lanes.forEach(function (L) { L.len = L.path.len; });
    net.conns.forEach(function (c) { c.len = c.path.len; });
    return net;
  }

  /** Bir yaya geçidinde araç var mı / yaklaşıyor mu? (yayanın karşıya geçmeye başlaması için) */
  function crossingClear(net, c) {
    var k, v;
    for (k = 0; k < c.conns.length; k++) if (net.conns[c.conns[k]].veh.length) return false;
    for (k = 0; k < c.lanes.length; k++) {
      var e = c.lanes[k], L = net.lanes[e.lane];
      for (var q = 0; q < L.veh.length; q++) {
        v = L.veh[q];
        var d = e.s - v.s;
        if (e.end) { if (v.go && d < 30) return false; continue; }
        if (d > -v.type.len - 1 && d < 3) return false;
        if (d > 0 && d < 45 && v.v > 0.5 && d / v.v < 5) return false;
      }
    }
    return true;
  }

  /**
   * Yol boyası (statik): sinyalli ve işaretli geçitlerde zebra şeritleri, sinyalli yaklaşımlarda durma çizgisi.
   * Dönüş: { pos, nor, uv, col } üçgen listesi (sahne geometrisiyle aynı biçim; X doğu, Y yukarı, Z güney).
   */
  function decor(net) {
    var t = net.t, buf = { pos: [], nor: [], uv: [], col: [] }, W = [0.93, 0.93, 0.91];
    function rect(cx, cy, ux, uy, hl, hw) {
      var nx = -uy, ny = ux;
      var p = [[cx - ux * hl - nx * hw, cy - uy * hl - ny * hw], [cx + ux * hl - nx * hw, cy + uy * hl - ny * hw],
        [cx + ux * hl + nx * hw, cy + uy * hl + ny * hw], [cx - ux * hl + nx * hw, cy - uy * hl + ny * hw]];
      [0, 1, 2, 0, 2, 3].forEach(function (i) {
        var q = p[i];
        buf.pos.push(q[0], t.at(q[0], q[1]) + LIFT + 0.03, -q[1]); buf.nor.push(0, 1, 0); buf.uv.push(0, 0); buf.col.push(W[0], W[1], W[2]);
      });
    }
    net.crossings.forEach(function (c) {
      if (c.kind === 'plain' || net.edges[c.edge].bridge) return;
      var nx = -c.uy, ny = c.ux;
      for (var o = -c.width / 2 + 0.5; o <= c.width / 2 - 0.45; o += 1.0) rect(c.x + nx * o, c.y + ny * o, c.ux, c.uy, 1.5, 0.25);
    });
    net.heads.forEach(function (hd) {
      net.groups[net.lanes[hd.lane].group].forEach(function (id) {
        var L = net.lanes[id], o = {};
        at(L.path, L.path.len - 0.3, o);
        rect(o.x, o.y, o.dx, o.dy, 0.2, L.lw / 2);
      });
    });
    return buf;
  }

  return { TYPES: TYPES, RANK: RANK, decor: decor, VMAX: VMAX, SIG: SIG, rng: rng, mkPath: mkPath, at: at,
    build: function (data, t, info, opts) { return finalize(build(data, t, info, opts)); },
    signal: signal, walkLeft: walkLeft, density: density, step: step, fill: fill, pose: pose, spawn: spawn, crossingClear: crossingClear,
    idmAcc: idmAcc };
})();
`;
