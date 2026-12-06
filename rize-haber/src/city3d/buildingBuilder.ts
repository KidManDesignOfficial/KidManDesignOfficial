/**
 * 3B Rize — binalar. Her bina OSM ayak izinden (`building=*` çokgeni) birebir yükseltilir; dikdörtgene
 * yuvarlanmaz, yer değiştirmez, eklenmez.
 *
 * - Yükseklik: OSM `height` / `building:levels` (veri betiği katSayısına çevirir) × 3,2 m. OSM'de kat bilgisi
 *   olmayan binalarda kat sayısı veri betiğinde tür ve ayak izi alanından belirlenimli tahmin edilir.
 * - Eğim: zemin katı ayak izinin EN DÜŞÜK arazi kotuna oturur; duvar 1,2 m toprağın içine iner (bodrum/temel),
 *   yokuş tarafında bina araziye gömülür. Böylece hiçbir bina havada kalmaz.
 * - Çatı: ayak izi yönlendirilmiş sınır dikdörtgenini (OBB) en az %80 dolduruyorsa kırma (dört yöne eğimli)
 *   kiremit çatı; değilse ayak izi merkezden görülebiliyorsa piramit çatı; ikisi de değilse düz teras çatı + korkuluk.
 *   Camilerde düz damın üstüne kurşun kaplı kubbe.
 * - Cephe: tek bir doku atlası (pencere/dükkân/ev/temel) dünya ölçüsüyle (3 m pencere aralığı × 3,2 m kat)
 *   döşenir; gece pencere ışıkları gölgelendiricide yakılır (mainScene).
 * - Balkon: apartmanların (≥3 kat) en uzun iki cephesinde her katta çıkma döşeme + korkuluk.
 *
 * Saf hesaplar (geometri dizileri) THREE olmadan çalışır ve testlerde doğrulanır.
 */
export const BUILDING_BUILDER_JS = String.raw`
var BuildingBuilder = (function () {
  var FLOOR = 3.2, BAY = 3.0, PLINTH = 1.2;
  // Atlas karoları (mainScene.facadeAtlas ile aynı sıra).
  var TILE = { upper: 0, shop: 1, house: 2, plinth: 3, plain: 4 };

  function hash(n) {
    var x = (n * 2654435761) >>> 0;
    x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13;
    return (x >>> 0) / 4294967295;
  }

  /** Fark kodlu desimetre dizisini metre noktalarına çevirir: [x0, y0, dx1, dy1, ...] */
  function decode(arr, start) {
    var pts = [], x = 0, y = 0;
    for (var k = start; k + 1 < arr.length; k += 2) {
      if (k === start) { x = arr[k]; y = arr[k + 1]; } else { x += arr[k]; y += arr[k + 1]; }
      pts.push([x / 10, y / 10]);
    }
    return pts;
  }

  function area(r) {
    var s = 0;
    for (var k = 0; k < r.length; k++) { var p = r[k], q = r[(k + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; }
    return s / 2;
  }

  function hull(pts) {
    var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lo = [], up = [], k;
    for (k = 0; k < p.length; k++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p[k]) <= 0) lo.pop(); lo.push(p[k]); }
    for (k = p.length - 1; k >= 0; k--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[k]) <= 0) up.pop(); up.push(p[k]); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }

  /** En küçük alanlı yönlendirilmiş sınır dikdörtgeni: merkez, uzun eksen yönü, yarı boyutlar, doluluk oranı. */
  function obb(ring) {
    var h = hull(ring), best = null;
    for (var k = 0; k < h.length; k++) {
      var p = h[k], q = h[(k + 1) % h.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.sqrt(dx * dx + dy * dy);
      if (l < 1e-6) continue;
      var ux = dx / l, uy = dy / l, a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (var m = 0; m < h.length; m++) {
        var a = h[m][0] * ux + h[m][1] * uy, b = -h[m][0] * uy + h[m][1] * ux;
        if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
      }
      var ar = (a1 - a0) * (b1 - b0);
      if (!best || ar < best.area) best = { area: ar, ux: ux, uy: uy, a0: a0, a1: a1, b0: b0, b1: b1 };
    }
    if (!best) return null;
    var ca = (best.a0 + best.a1) / 2, cb = (best.b0 + best.b1) / 2;
    var o = { cx: ca * best.ux - cb * best.uy, cy: ca * best.uy + cb * best.ux, ux: best.ux, uy: best.uy,
      hl: (best.a1 - best.a0) / 2, hw: (best.b1 - best.b0) / 2 };
    if (o.hw > o.hl) { var t = o.hl; o.hl = o.hw; o.hw = t; var ux2 = -o.uy; o.uy = o.ux; o.ux = ux2; }
    o.fill = best.area > 0 ? Math.abs(area(ring)) / best.area : 0;
    return o;
  }

  /** Ayak izi merkezden "görülebilir" mi (piramit çatı yelpazesi ayak izinin dışına taşmaz). */
  function starShaped(ring, cx, cy) {
    for (var k = 0; k < ring.length; k++) {
      var p = ring[k], q = ring[(k + 1) % ring.length];
      if ((p[0] - cx) * (q[1] - cy) - (p[1] - cy) * (q[0] - cx) <= 0.01) return false;
    }
    return true;
  }

  function centroid(ring) {
    var a = 0, cx = 0, cy = 0;
    for (var k = 0; k < ring.length; k++) {
      var p = ring[k], q = ring[(k + 1) % ring.length], c = p[0] * q[1] - q[0] * p[1];
      a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
    }
    if (Math.abs(a) < 1e-9) return [ring[0][0], ring[0][1]];
    return [cx / (3 * a), cy / (3 * a)];
  }

  /** Çatı planı: { type: 'hip' | 'pyramid' | 'flat' | 'dome', rise } */
  function roofPlan(ring, kind, levels) {
    var o = obb(ring), ar = Math.abs(area(ring));
    if (kind === 'mosque') return { type: 'dome', obb: o };
    if (kind === 'roof' || kind === 'construction') return { type: 'flat', parapet: 0, obb: o };
    if (o && o.fill >= 0.8 && ar < 1800 && o.hw >= 2) {
      return { type: 'hip', obb: o, rise: Math.min(4.2, Math.max(1.2, o.hw * 0.55)) };
    }
    var c = centroid(ring);
    if (ar < 900 && starShaped(ring, c[0], c[1])) {
      var minR = 1e9;
      for (var k = 0; k < ring.length; k++) {
        var p = ring[k], q = ring[(k + 1) % ring.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.sqrt(dx * dx + dy * dy) || 1;
        var d = Math.abs((c[0] - p[0]) * dy - (c[1] - p[1]) * dx) / l;
        if (d < minR) minR = d;
      }
      return { type: 'pyramid', c: c, rise: Math.min(3.6, Math.max(1, minR * 0.5)), obb: o };
    }
    return { type: 'flat', parapet: levels >= 3 ? 0.9 : 0.4, obb: o };
  }

  /** Bina yüksekliği (m) — zemin kat dükkân/ev farkı yok; kat başına 3,2 m. Camide kubbe ayrı eklenir. */
  function heightOf(levels, kind) {
    if (kind === 'mosque') return 9.5;
    if (kind === 'roof') return 3.2;
    return Math.max(1, levels) * FLOOR;
  }

  // Rize cephe tonları: beyaz, krem, açık hardal, açık şeftali, açık gri, açık yeşil.
  var WALLS = [[0.94, 0.93, 0.90], [0.93, 0.89, 0.80], [0.90, 0.82, 0.66], [0.93, 0.83, 0.76], [0.82, 0.82, 0.80], [0.86, 0.89, 0.82], [0.95, 0.95, 0.95], [0.80, 0.72, 0.62]];
  // Kiremit tonları + birkaç gri/kurşuni düz dam.
  var TILES = [[0.66, 0.24, 0.16], [0.71, 0.30, 0.19], [0.59, 0.21, 0.15], [0.76, 0.36, 0.24], [0.55, 0.26, 0.20]];

  function Buf() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.tile = []; this.seed = []; }
  Buf.prototype.v = function (x, y, z, nx, ny, nz, u, v, c, tile, seed) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]); this.tile.push(tile); this.seed.push(seed);
  };
  /** Dörtgen (dört köşe, saat yönü tersi dışarıdan bakınca), tek normal. */
  Buf.prototype.quad = function (p, n, uvs, c, tile, seed) {
    var o = [0, 1, 2, 0, 2, 3];
    for (var k = 0; k < 6; k++) { var i = o[k]; this.v(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], uvs[i][0], uvs[i][1], c, tile, seed); }
  };
  Buf.prototype.tri = function (a, b, c3, n, col, seed) {
    this.v(a[0], a[1], a[2], n[0], n[1], n[2], a[3] || 0, a[4] || 0, col, 0, seed);
    this.v(b[0], b[1], b[2], n[0], n[1], n[2], b[3] || 0, b[4] || 0, col, 0, seed);
    this.v(c3[0], c3[1], c3[2], n[0], n[1], n[2], c3[3] || 0, c3[4] || 0, col, 0, seed);
  };

  /** Üçgeni normali istenen yöne (yukarı/aşağı) bakacak sırayla ekler (arka yüz ayıklaması doğru çalışsın). */
  Buf.prototype.triFacing = function (a, b, c3, up, col, seed) {
    var n = triNormal(a, b, c3);
    if ((n[1] >= 0) === up) this.tri(a, b, c3, n, col, seed);
    else this.tri(a, c3, b, [-n[0], -n[1], -n[2]], col, seed);
  };

  function triNormal(a, b, c) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  /** Yassı çokgen üçgenleme (kulak kırpma); ring saat yönü tersi. */
  function earcut(ring) {
    var n = ring.length, idx = [], tris = [], k;
    for (k = 0; k < n; k++) idx.push(k);
    function cross(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
    function inside(p, a, b, c) { return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0; }
    var guard = 0;
    while (idx.length > 3 && guard++ < 4 * n) {
      var cut = false;
      for (k = 0; k < idx.length; k++) {
        var ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length];
        var a = ring[ia], b = ring[ib], c = ring[ic];
        if (cross(a, b, c) <= 1e-9) continue;
        var ok = true;
        for (var m = 0; m < idx.length && ok; m++) {
          var j = idx[m];
          if (j === ia || j === ib || j === ic) continue;
          if (inside(ring[j], a, b, c)) ok = false;
        }
        if (!ok) continue;
        tris.push([ia, ib, ic]); idx.splice(k, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
    return tris;
  }

  /**
   * Tüm binaların geometri dizileri.
   * data: şehir verisi, t: DemTerrain.create sonucu.
   * Dönüş: { walls: Buf, roofs: Buf, balconies: Buf, domes: [{x, y, z, r}], list: [{id, x, y, base, top, levels, known}] }
   */
  function build(data, t, opts) {
    opts = opts || {};
    var walls = new Buf(), roofs = new Buf(), balc = new Buf(), domes = [], list = [];
    for (var bi = 0; bi < data.b.length; bi++) {
      var rec = data.b[bi], id = rec[0], kind = rec[1], levels = rec[2], known = rec[3];
      var ring = decode(rec, 4);
      if (ring.length < 3) continue;
      var r = hash(id), seed = hash(id + 7);
      var minG = 1e9, maxG = -1e9, k;
      for (k = 0; k < ring.length; k++) { var g = t.at(ring[k][0], ring[k][1]); if (g < minG) minG = g; if (g > maxG) maxG = g; }
      var cen = centroid(ring), gc = t.at(cen[0], cen[1]);
      if (gc < minG) minG = gc;
      var base = minG, H = heightOf(levels, kind), top = base + H, bottom = base - PLINTH - Math.min(6, (maxG - minG) * 0.2);
      var wall = kind === 'mosque' ? [0.95, 0.95, 0.93] : kind === 'school' || kind === 'public' ? [0.93, 0.88, 0.74] : WALLS[Math.floor(r * WALLS.length)];
      var upperTile = kind === 'house' || levels <= 2 ? TILE.house : kind === 'mosque' || kind === 'roof' || kind === 'construction' ? TILE.plain : TILE.upper;
      var shopGround = (kind === 'yes' || kind === 'apt' || kind === 'shop') && levels >= 4 && seed < 0.55;
      var groundTop = base + FLOOR;
      // --- Duvarlar: temel bandı + (dükkân) zemin kat + üst katlar; u = cephe boyunca metre / pencere aralığı.
      var perim = 0, longest = [];
      for (k = 0; k < ring.length; k++) {
        var p = ring[k], q = ring[(k + 1) % ring.length], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.sqrt(dx * dx + dy * dy);
        if (L < 0.05) continue;
        var nx = dy / L, nz = dx / L; // dış normal (x, -y düzleminde): (dy, -dx) → three (nx, 0, -(-dx)/L)
        var n = [nx, 0, nz];
        var u0 = perim / BAY, u1 = (perim + L) / BAY;
        var P = function (pt, y) { return [pt[0], y, -pt[1]]; };
        // Temel / bodrum bandı (toprağın içinden zemine kadar).
        walls.quad([P(p, bottom), P(q, bottom), P(q, base + 0.35), P(p, base + 0.35)], n,
          [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], wall, TILE.plinth, seed);
        if (kind === 'mosque' || kind === 'roof' || kind === 'construction' || H <= FLOOR + 0.01) {
          walls.quad([P(p, base + 0.35), P(q, base + 0.35), P(q, top), P(p, top)], n,
            [[u0, 0.11], [u1, 0.11], [u1, H / FLOOR], [u0, H / FLOOR]], wall, kind === 'mosque' ? TILE.plain : upperTile, seed);
        } else {
          walls.quad([P(p, base + 0.35), P(q, base + 0.35), P(q, groundTop), P(p, groundTop)], n,
            [[u0, 0.11], [u1, 0.11], [u1, 1], [u0, 1]], wall, shopGround ? TILE.shop : upperTile, seed);
          walls.quad([P(p, groundTop), P(q, groundTop), P(q, top), P(p, top)], n,
            [[u0, 1], [u1, 1], [u1, H / FLOOR], [u0, H / FLOOR]], wall, upperTile, seed);
        }
        longest.push({ p: p, q: q, L: L, nx: nx, nz: nz });
        perim += L;
      }
      // --- Balkonlar (apartmanlar, ≥3 kat): en uzun iki cephe, her üst katta.
      if (opts.balconies !== false && (kind === 'apt' || (kind === 'yes' && levels >= 4)) && levels >= 3) {
        longest.sort(function (a, b) { return b.L - a.L; });
        for (var e = 0; e < Math.min(2, longest.length); e++) {
          var ed = longest[e];
          if (ed.L < 6) continue;
          var len = Math.min(ed.L * 0.6, 9), mid = 0.5, ux = (ed.q[0] - ed.p[0]) / ed.L, uy = (ed.q[1] - ed.p[1]) / ed.L;
          var mx = ed.p[0] + (ed.q[0] - ed.p[0]) * mid, my = ed.p[1] + (ed.q[1] - ed.p[1]) * mid;
          var ox = ed.nx, oy = -ed.nz; // dış normal (x, y)
          var D = 1.15;
          for (var f = 1; f < levels; f++) {
            var y0 = base + f * FLOOR, a1 = [mx - ux * len / 2, my - uy * len / 2], a2 = [mx + ux * len / 2, my + uy * len / 2];
            var b1 = [a1[0] + ox * D, a1[1] + oy * D], b2 = [a2[0] + ox * D, a2[1] + oy * D];
            var slab = [0.9, 0.9, 0.88];
            balc.quad([[a1[0], y0 + 0.16, -a1[1]], [b1[0], y0 + 0.16, -b1[1]], [b2[0], y0 + 0.16, -b2[1]], [a2[0], y0 + 0.16, -a2[1]]], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], slab, 0, seed);
            balc.quad([[b1[0], y0 - 0.02, -b1[1]], [b2[0], y0 - 0.02, -b2[1]], [b2[0], y0 + 0.16, -b2[1]], [b1[0], y0 + 0.16, -b1[1]]], [ox, 0, -oy], [[0, 0], [0, 0], [0, 0], [0, 0]], slab, 0, seed);
            // Korkuluk (koyu metal/cam, iki yüzlü malzeme).
            balc.quad([[b1[0], y0 + 0.16, -b1[1]], [b2[0], y0 + 0.16, -b2[1]], [b2[0], y0 + 1.05, -b2[1]], [b1[0], y0 + 1.05, -b1[1]]], [ox, 0, -oy], [[0, 0], [0, 0], [0, 0], [0, 0]], [0.32, 0.36, 0.40], 0, seed);
          }
        }
      }
      // --- Çatı
      var plan = roofPlan(ring, kind, levels), tc = TILES[Math.floor(seed * TILES.length)];
      if (plan.type === 'hip') {
        var o = plan.obb, ov = 0.45, hl = o.hl + ov, hw = o.hw + ov, rise = plan.rise;
        var ax = o.ux, ay = o.uy, bx = -o.uy, by = o.ux;
        var C = function (s, w) { return [o.cx + ax * s * hl + bx * w * hw, o.cy + ay * s * hl + by * w * hw]; };
        var e1 = C(-1, -1), e2 = C(1, -1), e3 = C(1, 1), e4 = C(-1, 1);
        var rl = Math.max(0, hl - hw);
        var r1 = [o.cx - ax * rl, o.cy - ay * rl], r2 = [o.cx + ax * rl, o.cy + ay * rl];
        var ey = top - 0.15, ry = top + rise;
        var V = function (pt, y) { return [pt[0], y, -pt[1], (pt[0] * ax + pt[1] * ay) / 1.2, y / 0.9]; };
        var faces = [[e1, e2, r2, r1], [e2, e3, r2], [e3, e4, r1, r2], [e4, e1, r1]];
        for (var fi = 0; fi < faces.length; fi++) {
          var fc = faces[fi], pts = [];
          for (var m = 0; m < fc.length; m++) {
            var isRidge = fc[m] === r1 || fc[m] === r2;
            pts.push(V(fc[m], isRidge ? ry : ey));
          }
          roofs.triFacing(pts[0], pts[1], pts[2], true, tc, seed);
          if (pts.length === 4) roofs.triFacing(pts[0], pts[2], pts[3], true, tc, seed);
        }
        // Saçak altı (alttan bakınca boşluk görünmesin).
        var under = [V(e1, ey), V(e2, ey), V(e3, ey), V(e4, ey)];
        roofs.triFacing(under[0], under[1], under[2], false, [0.45, 0.40, 0.36], seed);
        roofs.triFacing(under[0], under[2], under[3], false, [0.45, 0.40, 0.36], seed);
      } else if (plan.type === 'pyramid') {
        var apex = [plan.c[0], top + plan.rise, -plan.c[1], 0, 0];
        for (k = 0; k < ring.length; k++) {
          var pa = ring[k], pb = ring[(k + 1) % ring.length];
          var A = [pa[0], top, -pa[1], pa[0] / 1.2, 0], B = [pb[0], top, -pb[1], pb[0] / 1.2, 0];
          roofs.triFacing(A, B, apex, true, tc, seed);
        }
      } else {
        // Düz dam (teras): beton/zift grisi + korkuluk duvarı; cami dahil.
        var flat = kind === 'mosque' ? [0.62, 0.64, 0.66] : [0.58 + r * 0.12, 0.57 + r * 0.1, 0.55 + r * 0.08];
        var tris = earcut(ring);
        for (k = 0; k < tris.length; k++) {
          var t0 = ring[tris[k][0]], t1 = ring[tris[k][1]], t2 = ring[tris[k][2]];
          roofs.triFacing([t0[0], top, -t0[1]], [t1[0], top, -t1[1]], [t2[0], top, -t2[1]], true, flat, seed);
        }
        var par = plan.parapet || 0;
        if (par > 0) {
          for (k = 0; k < ring.length; k++) {
            var s0 = ring[k], s1 = ring[(k + 1) % ring.length], ddx = s1[0] - s0[0], ddy = s1[1] - s0[1], LL = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
            walls.quad([[s0[0], top, -s0[1]], [s1[0], top, -s1[1]], [s1[0], top + par, -s1[1]], [s0[0], top + par, -s0[1]]], [ddy / LL, 0, ddx / LL],
              [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], wall, TILE.plain, seed);
            // İç yüz (eğik bakışta karşı korkuluğun içi görünür).
            walls.quad([[s1[0], top, -s1[1]], [s0[0], top, -s0[1]], [s0[0], top + par, -s0[1]], [s1[0], top + par, -s1[1]]], [-ddy / LL, 0, -ddx / LL],
              [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], [wall[0] * 0.85, wall[1] * 0.85, wall[2] * 0.85], TILE.plain, seed);
          }
        }
        if (plan.type === 'dome' && plan.obb) {
          var rr = Math.max(2.5, Math.min(11, Math.min(plan.obb.hw, plan.obb.hl) * 0.78));
          domes.push({ x: plan.obb.cx, y: top + par, z: -plan.obb.cy, r: rr });
        }
      }
      list.push({ id: id, x: cen[0], y: cen[1], base: base, top: top, levels: levels, known: known, roof: plan.type });
    }
    return { walls: walls, roofs: roofs, balconies: balc, domes: domes, list: list };
  }

  return { FLOOR: FLOOR, BAY: BAY, PLINTH: PLINTH, TILE: TILE, hash: hash, decode: decode, area: area, hull: hull, obb: obb,
    centroid: centroid, starShaped: starShaped, roofPlan: roofPlan, heightOf: heightOf, earcut: earcut, build: build };
})();
`;
