/**
 * 3B Rize — yayalar (Faz 2).
 *
 * Yaya ağı gerçek yol verisinden kurulur:
 * - Kaldırımlar: kaldırımlı taşıt yollarının (OSM sınıfına göre, Faz 1'deki kaldırımla aynı ölçü) iki yanı; kavşak
 *   köşelerinde kaldırımlar birbirine bağlanır.
 * - Yaya geçitleri: trafik modülünün geçitleri (sinyalli kavşak kolları, OSM `crossing`, yaya yolunun yolu kestiği
 *   düğümler, kaldırımlı kavşak kolları). Sinyalli geçitte yaya, kendi kolu kırmızıyken ve karşıya yetecek süre
 *   kaldıysa geçer; diğerlerinde yaklaşan araç yoksa (boşluk kabulü) geçer. Geçitteki yayaya araçlar yol verir.
 * - OSM yaya yolları, yaya caddeleri, patikalar ve merdivenler; uçları en yakın kaldırıma bağlanır.
 * Yayalar sabit bir havuzdan alınır; sayıları günün saatine ve yağmura göre değişir. Yokuşta ve merdivende yavaşlar.
 */
export const PEDESTRIAN_SIM_JS = String.raw`
var PedestrianSim = (function () {
  var LIFT = 0.12, CURB = 0.15;
  var WALK_KINDS = { footway: 1.3, pedestrian: 3, path: 0.8, steps: 0.6, cycleway: 0.6 };

  function key(x, y) { return Math.round(x * 10) + ',' + Math.round(y * 10); }

  function build(data, t, roadInfo, net, opts) {
    opts = opts || {};
    var TS = TrafficSim, nodes = [], edges = [], k;
    function addNode(x, y, h) { var n = { id: nodes.length, x: x, y: y, h: h, edges: [] }; nodes.push(n); return n; }
    function addEdge(a, b, pts, kind, extra) {
      if (a === b) return null;
      var p = pts && pts.length >= 2 ? pts : [[a.x, a.y, a.h], [b.x, b.y, b.h]];
      var e = { id: edges.length, a: a.id, b: b.id, path: TS.mkPath(p), kind: kind, cross: null, half: 0.6, w: 1 };
      if (extra) for (var q in extra) e[q] = extra[q];
      if (e.path.len < 0.05) return null;
      edges.push(e); a.edges.push(e.id); b.edges.push(e.id);
      return e;
    }
    var swH = function (x, y) { return t.at(x, y) + LIFT + CURB; };

    // --- Kaldırımlar (yol ortası geçitlerde bölünür) ve uç düğümleri.
    var ends = {};
    function endKey(n, e, side) { return n + ':' + e + ':' + side; }
    var mids = {};
    net.crossings.forEach(function (c) { if (c.mid) (mids[c.edge] = mids[c.edge] || []).push(c); });
    net.edges.forEach(function (e) {
      if (!(e.sw > 0) || e.bridge) return;
      var na = net.nodes[e.a], nb = net.nodes[e.b];
      var armA = na.arms.filter(function (a) { return a.e === e.id && a.end === 0; })[0], armB = nb.arms.filter(function (a) { return a.e === e.id && a.end === 1; })[0];
      var ta = na.arms.length < 2 ? 0 : armA.box + (armA.cross ? 1.6 : 0), tb = nb.arms.length < 2 ? 0 : armB.box + (armB.cross ? 1.6 : 0);
      if (ta + tb > e.path.len - 1) return;
      var cuts = [ta], ms = (mids[e.id] || []).slice().sort(function (p, q) { return p.s - q.s; });
      ms.forEach(function (c) { if (c.s > ta + 1 && c.s < e.path.len - tb - 1) cuts.push(c.s); });
      cuts.push(e.path.len - tb);
      [1, -1].forEach(function (side) {
        var off = side * (e.width / 2 + e.sw / 2), prev = null;
        for (var q = 0; q < cuts.length - 1; q++) {
          var base = cutPath(e.path, cuts[q], cuts[q + 1]), N = RoadBuilder.normals(base), pts = [];
          for (var z = 0; z < base.length; z++) { var x = base[z][0] + N[z][0] * off, y = base[z][1] + N[z][1] * off; pts.push([x, y, swH(x, y)]); }
          var A = prev || addNode(pts[0][0], pts[0][1], pts[0][2]), B = addNode(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[pts.length - 1][2]);
          addEdge(A, B, pts, 'walk', { half: Math.max(0.3, e.sw / 2 - 0.35) });
          if (q === 0) ends[endKey(e.a, e.id, side)] = A;
          if (q === cuts.length - 2) ends[endKey(e.b, e.id, side)] = B;
          if (q < cuts.length - 2) { var mc = ms.filter(function (c) { return c.s === cuts[q + 1]; })[0]; (mc.sideNodes = mc.sideNodes || {})[side] = B; }
          prev = B;
        }
      });
    });
    function cutPath(path, d0, d1) {
      var out = [], o = {};
      TS.at(path, d0, o); out.push([o.x, o.y, o.h]);
      for (var q = 1; q < path.pts.length - 1; q++) if (path.s[q] > d0 + 0.05 && path.s[q] < d1 - 0.05) out.push(path.pts[q].slice());
      TS.at(path, d1, o); out.push([o.x, o.y, o.h]);
      return out;
    }
    function sideOf(arm, outward) { var left = arm.end === 0 ? 1 : -1; return outward === 'left' ? left : -left; }

    // --- Köşeler ve kavşak geçitleri.
    net.nodes.forEach(function (n) {
      var m = n.arms.length;
      if (!m) return;
      for (var i = 0; i < m; i++) {
        var ai = n.arms[i], aj = n.arms[(i + 1) % m];
        if (m === 1) aj = ai;
        var A = ends[endKey(n.id, ai.e, sideOf(ai, 'left'))], B = ends[endKey(n.id, aj.e, sideOf(aj, 'right'))];
        if (A && B && A !== B) {
          var ctl = cornerCtl(A, ai, B, aj), pts = [];
          for (var q = 0; q <= 6; q++) {
            var u = q / 6, w = 1 - u, x = w * w * A.x + 2 * w * u * ctl[0] + u * u * B.x, y = w * w * A.y + 2 * w * u * ctl[1] + u * u * B.y;
            pts.push([x, y, swH(x, y)]);
          }
          addEdge(A, B, pts, m === 1 ? 'end' : 'corner', { half: 0.4 });
        }
        if (m === 1) break;
      }
      n.arms.forEach(function (a) {
        if (!a.cross) return;
        var R = ends[endKey(n.id, a.e, sideOf(a, 'right'))], L = ends[endKey(n.id, a.e, sideOf(a, 'left'))];
        if (!R || !L) return;
        var e = addEdge(R, L, roadLine(R, L), 'cross', { cross: a.cross, half: 1.2 });
        if (e) a.cross.ped = e.id;
      });
    });
    net.crossings.forEach(function (c) {
      if (!c.mid || !c.sideNodes || !c.sideNodes[1] || !c.sideNodes[-1]) return;
      var e = addEdge(c.sideNodes[-1], c.sideNodes[1], roadLine(c.sideNodes[-1], c.sideNodes[1]), 'cross', { cross: c, half: 1.2 });
      if (e) c.ped = e.id;
    });
    function roadLine(A, B) {
      var pts = [];
      for (var q = 0; q <= 4; q++) { var u = q / 4, x = A.x + (B.x - A.x) * u, y = A.y + (B.y - A.y) * u; pts.push([x, y, q === 0 ? A.h : q === 4 ? B.h : t.at(x, y) + LIFT]); }
      return pts;
    }
    function cornerCtl(A, ai, B, aj) {
      // İki kaldırım çizgisinin (kol yönünde, düğüme doğru) kesişimi; paralel ya da uzaksa orta nokta.
      var dx1 = -ai.ux, dy1 = -ai.uy, dx2 = -aj.ux, dy2 = -aj.uy, den = dx1 * dy2 - dy1 * dx2;
      var mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      if (Math.abs(den) < 0.15) return [mx, my];
      var u = ((B.x - A.x) * dy2 - (B.y - A.y) * dx2) / den, x = A.x + dx1 * u, y = A.y + dy1 * u;
      if (Math.hypot(x - mx, y - my) > 14) return [mx, my];
      return [x, y];
    }

    // --- OSM yaya yolları: paylaşılan düğümlerden bölünür; taşıt yoluna değen uçlar kaldırıma bağlanır.
    var carKey = {};
    net.edges.forEach(function (e) { e.path.pts.forEach(function (p) { carKey[key(p[0], p[1])] = e; }); });
    var fcount = {}, feet = [];
    roadInfo.forEach(function (ri) {
      if (ri.car || !WALK_KINDS[ri.cls] || ri.bridge) return;
      var P = ri.pts.map(function (p) { return [p[0], p[2], p[1]]; });
      feet.push({ cls: ri.cls, P: P, half: Math.max(0.3, ri.width / 2 - 0.3) });
      P.forEach(function (p) { var kk = key(p[0], p[1]); fcount[kk] = (fcount[kk] || 0) + 1; });
    });
    var fnode = {};
    function footNode(p) { var kk = key(p[0], p[1]); return fnode[kk] || (fnode[kk] = addNode(p[0], p[1], p[2])); }
    var snaps = [];
    feet.forEach(function (f) {
      var start = 0;
      for (var v = 1; v < f.P.length; v++) {
        var kk = key(f.P[v][0], f.P[v][1]);
        if (v !== f.P.length - 1 && fcount[kk] < 2 && !carKey[kk]) continue;
        var pts = f.P.slice(start, v + 1);
        var aCar = carKey[key(pts[0][0], pts[0][1])], bCar = carKey[key(pts[pts.length - 1][0], pts[pts.length - 1][1])];
        start = v;
        // Taşıt yolunun içine giren kısım kesilir; yeni uç kaldırıma bağlanacak.
        var path = TS.mkPath(pts), d0 = aCar ? aCar.width / 2 + Math.max(aCar.sw, 0.8) : 0, d1 = bCar ? bCar.width / 2 + Math.max(bCar.sw, 0.8) : 0;
        if (d0 + d1 > path.len - 0.8) continue;
        var cp = cutPath(path, d0, path.len - d1);
        var A = aCar ? addNode(cp[0][0], cp[0][1], cp[0][2]) : footNode(pts[0]);
        var B = bCar ? addNode(cp[cp.length - 1][0], cp[cp.length - 1][1], cp[cp.length - 1][2]) : footNode(pts[pts.length - 1]);
        addEdge(A, B, cp, f.cls === 'steps' ? 'steps' : 'foot', { half: f.half, w: WALK_KINDS[f.cls] });
        if (aCar) snaps.push(A); if (bCar) snaps.push(B);
      }
    });
    // Uçları en yakın kaldırım/köşe noktasına (≤ 9 m) bağla; gerekirse kaldırım kenarı bölünür.
    snaps.forEach(function (n) {
      var best = null, bd = 9;
      edges.forEach(function (e) {
        if (e.kind !== 'walk' && e.kind !== 'corner') return;
        var P = e.path.pts;
        for (var q = 0; q < P.length - 1; q++) {
          var ax = P[q][0], ay = P[q][1], dx = P[q + 1][0] - ax, dy = P[q + 1][1] - ay, L2 = dx * dx + dy * dy || 1e-9;
          var u = Math.max(0, Math.min(1, ((n.x - ax) * dx + (n.y - ay) * dy) / L2)), d = Math.hypot(n.x - ax - dx * u, n.y - ay - dy * u);
          if (d < bd) { bd = d; best = { e: e, s: e.path.s[q] + Math.sqrt(L2) * u }; }
        }
      });
      if (!best) return;
      var target = splitEdge(best.e, best.s);
      if (target && target !== n) addEdge(n, target, null, 'link', { half: 0.3 });
    });
    function splitEdge(e, s) {
      var A = nodes[e.a], B = nodes[e.b];
      if (s < 1.0) return A;
      if (s > e.path.len - 1.0) return B;
      var o = {}; TS.at(e.path, s, o);
      var M = addNode(o.x, o.y, o.h), p1 = cutPath(e.path, 0, s), p2 = cutPath(e.path, s, e.path.len);
      e.path = TS.mkPath(p1); e.b = M.id; M.edges.push(e.id);
      B.edges.splice(B.edges.indexOf(e.id), 1);
      addEdge(M, B, p2, e.kind, { half: e.half, w: e.w });
      return M;
    }

    var pool = opts.pool || 300, peds = [], free = [];
    for (k = 0; k < pool; k++) { var p = { id: k, active: false }; peds.push(p); free.push(p); }
    var spawnable = edges.filter(function (e) { return e.kind !== 'cross' && e.kind !== 'link' && e.path.len > 3; });
    return { nodes: nodes, edges: edges, peds: peds, free: free, active: 0, time: 0, spawnT: 0, r: TS.rng(opts.seed || 7), net: net, t: t,
      spawnable: spawnable, spawnW: spawnable.map(function (e) { return e.path.len * (e.w || 1); }) };
  }

  function density(hour) {
    var P = [0.06, 0.04, 0.03, 0.03, 0.03, 0.06, 0.15, 0.4, 0.62, 0.6, 0.7, 0.8, 0.9, 0.9, 0.85, 0.85, 0.9, 1, 1, 0.95, 0.8, 0.6, 0.35, 0.15];
    var h = ((hour % 24) + 24) % 24, a = Math.floor(h), u = h - a;
    return P[a] + (P[(a + 1) % 24] - P[a]) * u;
  }
  function weightedPick(r, w) {
    var sum = 0, k; for (k = 0; k < w.length; k++) sum += w[k];
    var x = r() * sum; for (k = 0; k < w.length; k++) { x -= w[k]; if (x <= 0) return k; }
    return w.length - 1;
  }
  function spawn(ps, e, s, dir) {
    var p = ps.free.pop(); if (!p) return null;
    var r = ps.r;
    p.active = true; p.e = e; p.s = s; p.dir = dir; p.spd = 1.15 + r() * 0.45; p.lat = 0.25 + r() * 0.75; p.phase = r() * 6.28;
    p.state = 'walk'; p.waitT = 0; p.cross = null; p.fade = 0; p.out = false; p.look = 0;
    p.shirt = r(); p.pants = r(); p.skin = r(); p.tall = 0.93 + r() * 0.14; p.umb = r();
    ps.active++;
    return p;
  }
  function kill(ps, p) {
    if (p.cross) { p.cross.peds--; p.cross = null; }
    p.active = false; ps.free.push(p); ps.active--;
  }
  /**
   * Doğurma kenarı: uzunlukla ağırlıklı; kameranın baktığı yer (focus) verilmişse yakın kenarlar tercih edilir
   * (yayalar uzaktan çizilmediği için havuz görünen bölgede yoğunlaşır).
   */
  function pickEdge(ps) {
    var e = null;
    for (var tries = 0; tries < 24; tries++) {
      e = ps.spawnable[weightedPick(ps.r, ps.spawnW)];
      if (!ps.focus) return e;
      var m = e.path.pts[e.path.pts.length >> 1], d = Math.hypot(m[0] - ps.focus[0], m[1] - ps.focus[1]);
      if (ps.r() < 0.06 + 0.94 * Math.exp(-d / 280)) return e;
    }
    return e;
  }
  function fill(ps, hour, rain, fadeIn) {
    var target = Math.round(ps.peds.length * density(hour) * (rain ? 0.55 : 1));
    while (ps.active < target && ps.spawnable.length) {
      var e = pickEdge(ps);
      var p = spawn(ps, e, ps.r() * e.path.len, ps.r() < 0.5 ? 1 : -1);
      if (p) p.fade = fadeIn ? 0 : 1;
    }
  }
  function canStart(ps, e, p) {
    var c = e.cross; if (!c) return true;
    var need = e.path.len / (p.spd * 1.15) + 1.5;
    if (c.ctrl >= 0) return TrafficSim.walkLeft(ps.net.ctrls[c.ctrl], c.phase, ps.net.time) >= need;
    return TrafficSim.crossingClear(ps.net, c);
  }
  function choose(ps, p, node, from) {
    var opts = [], w = [];
    node.edges.forEach(function (id) {
      if (id === from && node.edges.length > 1) return;
      var e = ps.edges[id];
      opts.push(e); w.push((e.kind === 'cross' ? 0.7 : 1) * (e.w || 1));
    });
    return opts.length ? opts[weightedPick(p.rr || ps.r, w)] : null;
  }

  var O = {};
  /** dt saniye ilerletir. env: { hour, rain } */
  function step(ps, dt, env) {
    env = env || {};
    ps.time += dt;
    var target = Math.round(ps.peds.length * density(env.hour === undefined ? 12 : env.hour) * (env.rain ? 0.55 : 1));
    ps.target = target;
    for (var k = 0; k < ps.peds.length; k++) {
      var p = ps.peds[k]; if (!p.active) continue;
      if (p.out) { p.fade -= dt * 1.6; if (p.fade <= 0) kill(ps, p); continue; }
      if (p.fade < 1) p.fade = Math.min(1, p.fade + dt * 1.6);
      // Bakılan bölgeden çok uzaktaki yaya zamanla "binaya girer"; yeri yakında doğan biriyle dolar.
      if (ps.focus && p.state === 'walk' && ps.r() < dt * 0.25) {
        TrafficSim.at(p.e.path, p.s, O);
        if (Math.hypot(O.x - ps.focus[0], O.y - ps.focus[1]) > 750) { p.out = true; continue; }
      }
      if (p.state === 'wait') {
        p.waitT += dt; p.look -= dt;
        if (p.look <= 0) {
          p.look = 0.4;
          var ce = ps.edges[p.next];
          if (canStart(ps, ce, p)) { enter(ps, p, ce, p.node); }
          else if (p.waitT > 70) { p.state = 'walk'; p.waitT = 0; }
        }
        continue;
      }
      var e = p.e, f = 1;
      TrafficSim.at(e.path, p.s, O);
      if (e.kind === 'steps') f = 0.55;
      else {
        var ahead = Math.min(e.path.len, Math.max(0, p.s + p.dir * 2)), h0 = O.h, o2 = {};
        TrafficSim.at(e.path, ahead, o2);
        var grade = (o2.h - h0) / Math.max(0.5, Math.abs(ahead - p.s));
        f = grade > 0 ? 1 / (1 + grade * 3.5) : 1 / (1 - grade * 1.2);
      }
      if (e.kind === 'cross') f *= 1.15;
      p.v = p.spd * f;
      p.s += p.dir * p.v * dt;
      p.phase += p.v * dt * 4.2;
      if (p.s >= e.path.len || p.s <= 0) {
        var node = ps.nodes[p.dir > 0 ? e.b : e.a];
        if (p.cross) { p.cross.peds--; p.cross = null; }
        // Hedef sayının üstündeyse bir kısmı "binaya girer" (yavaşça kaybolur).
        if (ps.active > target && ps.r() < 0.35) { p.out = true; p.s = Math.max(0, Math.min(e.path.len, p.s)); continue; }
        var nx = choose(ps, p, node, e.id);
        if (!nx) { p.dir = -p.dir; p.s = Math.max(0, Math.min(e.path.len, p.s)); continue; }
        if (nx.cross && !canStart(ps, nx, p)) {
          p.state = 'wait'; p.waitT = 0; p.look = 0.4; p.next = nx.id; p.node = node.id; p.s = Math.max(0, Math.min(e.path.len, p.s));
          continue;
        }
        enter(ps, p, nx, node.id);
      }
    }
    ps.spawnT -= dt;
    if (ps.spawnT <= 0) {
      ps.spawnT = 0.15;
      if (ps.active < target * 0.7) fill(ps, env.hour === undefined ? 12 : env.hour, env.rain, true);
      else if (ps.active < target && ps.spawnable.length) {
        var se = pickEdge(ps);
        spawn(ps, se, ps.r() * se.path.len, ps.r() < 0.5 ? 1 : -1);
      }
    }
  }
  function enter(ps, p, e, nodeId) {
    p.state = 'walk'; p.waitT = 0;
    p.e = e; p.dir = e.a === nodeId ? 1 : -1; p.s = p.dir > 0 ? 0 : e.path.len;
    if (e.cross) { p.cross = e.cross; e.cross.peds++; }
  }

  /** Çizim duruşu: konum, yön, yürüyüş fazı ve genliği. */
  function pose(ps, p, o) {
    var e = p.state === 'wait' ? ps.edges[p.next] : p.e, s = p.s;
    if (p.state === 'wait') {
      var n = ps.nodes[p.node], fwd = e.a === p.node ? 1 : -1;
      TrafficSim.at(e.path, fwd > 0 ? 0.3 : e.path.len - 0.3, O);
      var dx = O.dx * fwd, dy = O.dy * fwd, side = (p.id % 5 - 2) * 0.45, back = 0.6 + (p.id % 3) * 0.5;
      o.x = n.x - dx * back - dy * side; o.y = n.y - dy * back + dx * side; o.h = n.h; o.yaw = Math.atan2(dy, dx); o.amp = 0;
      return o;
    }
    TrafficSim.at(e.path, s, O);
    var lat = (p.dir > 0 ? -1 : 1) * p.lat * (e.half || 0.6), nx = -O.dy, ny = O.dx;
    o.x = O.x + nx * lat; o.y = O.y + ny * lat; o.h = O.h;
    o.yaw = Math.atan2(O.dy * p.dir, O.dx * p.dir); o.amp = p.out ? 0.2 : 1;
    return o;
  }

  return { build: build, step: step, fill: fill, pose: pose, density: density };
})();
`;
