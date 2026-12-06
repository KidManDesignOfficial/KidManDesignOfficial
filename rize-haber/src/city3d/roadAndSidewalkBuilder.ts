/**
 * 3B Rize — yollar, kaldırımlar, bordürler, şerit çizgileri, köprüler ve merdivenli ara sokaklar.
 *
 * Yol eksenleri OSM `highway=*` çizgileridir (veri betiği bölgeye kırpar, tünelleri ve yeraltı katmanlarını atar).
 * Rize Merkez verisinde yol genişliği ve kaldırım etiketi bulunmadığından genişlik ve kaldırım, OSM yol
 * sınıfına göre Türkiye kent içi tipik ölçülerinden alınır (`lanes` etiketi varsa şerit sayısı × şerit genişliği).
 *
 * - Yol yüzeyi araziye serilir (arazinin aynı üçgenlerinden yükseklik, +12 cm); kavşaklarda üst üste binen
 *   yollar aynı dünya koordinatlı dokuyu kullandığından dikiş görünmez.
 * - Kaldırım: yol kenarından ofsetlenmiş, yoldan 15 cm yüksek şerit; iç kenarda bordür yüzü, dış kenarda toprağa
 *   inen yüz. Kavşaklarda, kesişen yolun genişliği + kaldırımı kadar kesilir (kaldırım karşı yolu kesmez).
 * - Çizgiler: iki yönlü ana yollarda kesikli orta çizgi, çok şeritli tek yönlü yollarda şerit çizgileri,
 *   D010 ve ana caddelerde kenar çizgileri; kavşak içinde çizilmez.
 * - Köprüler (OSM `bridge`): uçlar arasında doğrusal tabliye, altındaki yoldan en az 5,5 m açıklık, korkuluk
 *   ve ayaklar. Merdivenler (`highway=steps`): araziye göre basamaklar (≤16 cm rıht).
 */
export const ROAD_BUILDER_JS = String.raw`
var RoadBuilder = (function () {
  // w2: iki yönlü toplam genişlik, w1: tek yönlü; sw: kaldırım genişliği (her iki yan); pave: kaplama
  var STYLE = {
    trunk: { w2: 15, w1: 7.6, laneW: 3.5, sw: 0, edge: 1, center: 1, car: 1 },
    trunk_link: { w2: 8, w1: 5, laneW: 3.5, sw: 0, edge: 1, car: 1 },
    primary: { w2: 10.5, w1: 7, laneW: 3.3, sw: 2.6, edge: 1, center: 1, car: 1 },
    primary_link: { w2: 7, w1: 4.6, laneW: 3.3, sw: 0, edge: 1, car: 1 },
    secondary: { w2: 8.5, w1: 6.4, laneW: 3.2, sw: 2.3, center: 1, car: 1 },
    secondary_link: { w2: 6.5, w1: 4.4, laneW: 3.2, sw: 1.8, car: 1 },
    tertiary: { w2: 7.4, w1: 5.6, laneW: 3.1, sw: 2.0, center: 1, car: 1 },
    tertiary_link: { w2: 6, w1: 4.2, laneW: 3.1, sw: 1.6, car: 1 },
    residential: { w2: 6, w1: 4.6, laneW: 3, sw: 1.6, car: 1 },
    unclassified: { w2: 6, w1: 4.6, laneW: 3, sw: 1.4, car: 1 },
    living_street: { w2: 5, w1: 4, laneW: 2.8, sw: 0, pave: 'stone', car: 1 },
    service: { w2: 4, w1: 3.4, laneW: 3, sw: 0, car: 1 },
    pedestrian: { w2: 5.5, w1: 5.5, sw: 0, pave: 'stone' },
    footway: { w2: 2.4, w1: 2.4, sw: 0, pave: 'tile' },
    path: { w2: 1.6, w1: 1.6, sw: 0, pave: 'gravel' },
    steps: { w2: 2.4, w1: 2.4, sw: 0, pave: 'steps' },
    track: { w2: 3, w1: 3, sw: 0, pave: 'gravel' },
    cycleway: { w2: 2.2, w1: 2.2, sw: 0, pave: 'tile' }
  };
  var LIFT = 0.12, CURB = 0.15, STEP = 5.0;
  var ASPHALT = [0.30, 0.31, 0.33], STONE = [0.62, 0.58, 0.54], TILE = [0.72, 0.68, 0.64], GRAVEL = [0.62, 0.56, 0.46],
    WALK = [0.74, 0.71, 0.68], CURBC = [0.80, 0.80, 0.78], CONCRETE = [0.66, 0.66, 0.64];

  function style(cls) { return STYLE[cls] || STYLE.service; }

  /** Taşıt yolu genişliği (m). lanes: OSM şerit sayısı (0 = etiket yok). */
  function widthOf(cls, lanes, oneway) {
    var s = style(cls);
    if (lanes > 0 && s.laneW) return Math.max(s.w1 * 0.7, lanes * s.laneW + (s.edge ? 0.6 : 0));
    return oneway ? s.w1 : s.w2;
  }

  function decode(arr, start) {
    var pts = [], x = 0, y = 0;
    for (var k = start; k + 1 < arr.length; k += 2) {
      if (k === start) { x = arr[k]; y = arr[k + 1]; } else { x += arr[k]; y += arr[k + 1]; }
      pts.push([x / 10, y / 10]);
    }
    return pts;
  }
  function key(p) { return Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10); }

  /** Kayıtları çözer ve kavşakları bulur (aynı OSM düğümü = aynı desimetre koordinatı). */
  function prepare(data) {
    var roads = [], nodes = {}, k, i;
    for (k = 0; k < data.r.length; k++) {
      var rec = data.r[k], cls = data.roadClasses[rec[0]], pts = decode(rec, 4);
      if (pts.length < 2) continue;
      var st = style(cls), w = widthOf(cls, rec[1], rec[2] !== 0);
      var rd = { i: roads.length, cls: cls, lanes: rec[1], oneway: rec[2], bridge: rec[3], pts: pts, width: w, sw: st.sw, st: st };
      roads.push(rd);
      for (i = 0; i < pts.length; i++) {
        var kk = key(pts[i]);
        (nodes[kk] = nodes[kk] || []).push({ r: rd.i, v: i });
      }
    }
    // Her yolun her köşesi için: kesişen diğer yolların en büyük yarı genişliği (+kaldırımı).
    for (k = 0; k < roads.length; k++) {
      var r = roads[k];
      r.cuts = [];
      for (i = 0; i < r.pts.length; i++) {
        var list = nodes[key(r.pts[i])];
        if (!list || list.length < 2) continue;
        var reach = 0, others = 0;
        for (var m = 0; m < list.length; m++) {
          if (list[m].r === r.i && list[m].v === i) continue;
          var o = roads[list[m].r];
          others++;
          if (!o.st.car && !r.st.car) continue;
          var e = o.width / 2 + o.sw;
          if (!o.st.car) e = o.width / 2 + 0.3;
          if (e > reach) reach = e;
        }
        if (others > 0) r.cuts.push({ v: i, reach: reach, own: r.width / 2 + r.sw });
      }
    }
    return { roads: roads, nodes: nodes };
  }

  /** Çizgiyi en çok 'step' metre aralıkla ve istenen yay uzunluklarında (kesim sınırları) örnekler. */
  function resample(pts, step, extra) {
    var s = [0], k;
    for (k = 1; k < pts.length; k++) s.push(s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    var L = s[s.length - 1], want = [];
    for (k = 0; k < pts.length; k++) want.push(s[k]);
    for (k = 0; k < (extra || []).length; k++) if (extra[k] > 0 && extra[k] < L) want.push(extra[k]);
    want.sort(function (a, b) { return a - b; });
    var out = [], last = -1;
    for (k = 0; k < want.length; k++) {
      var t = want[k];
      if (last >= 0 && t - last < 0.05) continue;
      if (last >= 0) {
        var n = Math.ceil((t - last) / step);
        for (var j = 1; j < n; j++) out.push(at(last + (t - last) * j / n));
      }
      out.push(at(t));
      last = t;
    }
    function at(t) {
      var i = 1;
      while (i < s.length - 1 && s[i] < t) i++;
      var a = pts[i - 1], b = pts[i], seg = s[i] - s[i - 1] || 1, u = (t - s[i - 1]) / seg;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, t];
    }
    return { pts: out, length: L, arc: s };
  }

  /** Her örnek noktasında sola dönük birim normal (dönüşlerde açıortay, kırılma sınırlı). */
  function normals(pts) {
    var n = [], k;
    for (k = 0; k < pts.length; k++) {
      var a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      var p0 = k > 0 ? pts[k - 1] : pts[k], p1 = pts[k], p2 = k < pts.length - 1 ? pts[k + 1] : pts[k];
      var d1x = p1[0] - p0[0], d1y = p1[1] - p0[1], d2x = p2[0] - p1[0], d2y = p2[1] - p1[1];
      var l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
      if (l1 < 1e-6) { d1x = d2x; d1y = d2y; l1 = l2; }
      if (l2 < 1e-6) { d2x = d1x; d2y = d1y; l2 = l1; }
      if (l1 < 1e-6) { d1x = b[0] - a[0]; d1y = b[1] - a[1]; l1 = Math.hypot(d1x, d1y) || 1; d2x = d1x; d2y = d1y; l2 = l1; }
      var n1x = -d1y / l1, n1y = d1x / l1, n2x = -d2y / l2, n2y = d2x / l2;
      var mx = n1x + n2x, my = n1y + n2y, ml = Math.hypot(mx, my) || 1;
      mx /= ml; my /= ml;
      var c = mx * n1x + my * n1y, sc = 1 / Math.max(0.5, c);
      n.push([mx * sc, my * sc]);
    }
    return n;
  }

  /** Köprü tabliyesi yüksekliği: uçlar arası doğrusal, altta en az 5,5 m × katman açıklık. */
  function bridgeProfile(rs, t, layer) {
    var P = rs.pts, L = rs.length, h0 = t.at(P[0][0], P[0][1]) + LIFT, h1 = t.at(P[P.length - 1][0], P[P.length - 1][1]) + LIFT, out = [];
    for (var k = 0; k < P.length; k++) {
      var s = P[k][2], u = L > 0 ? s / L : 0, base = h0 + (h1 - h0) * u, g = t.at(P[k][0], P[k][1]);
      var ramp = Math.min(1, s / 30, (L - s) / 30);
      out.push(Math.max(base, g + LIFT + 5.5 * Math.max(1, layer) * Math.max(0, ramp)));
    }
    return out;
  }

  function Buf() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  Buf.prototype.v = function (x, y, z, n, c) {
    this.pos.push(x, y, -z); this.nor.push(n[0], n[1], n[2]); this.uv.push(x / 6, z / 6); this.col.push(c[0], c[1], c[2]);
  };
  /** Dörtgen: a, b (alt/sol) → c, d; normal verilen yönde. Noktalar [x, h, y] (y kuzey). */
  Buf.prototype.quad = function (a, b, c, d, n, col) {
    this.v(a[0], a[1], a[2], n, col); this.v(b[0], b[1], b[2], n, col); this.v(c[0], c[1], c[2], n, col);
    this.v(a[0], a[1], a[2], n, col); this.v(c[0], c[1], c[2], n, col); this.v(d[0], d[1], d[2], n, col);
  };

  /** Yatay şerit: sol kenar (l) ve sağ kenar (r) noktaları [x, h, y]; yukarı bakar. */
  function strip(buf, L, R, col) {
    for (var k = 0; k < L.length - 1; k++) {
      // Yukarıdan bakınca saat yönü tersi: R[k] → R[k+1] → L[k+1] → L[k]
      buf.quad(R[k], R[k + 1], L[k + 1], L[k], [0, 1, 0], col);
    }
  }
  /** Dikey yüz (bordür, kaldırım dışı, korkuluk): üst ve alt çizgiler; normal dışa (out: sola +1 / sağa -1). */
  function wall(buf, top, bot, nrm, out, col) {
    for (var k = 0; k < top.length - 1; k++) {
      var nx = (nrm[k][0] + nrm[k + 1][0]) / 2 * out, ny = (nrm[k][1] + nrm[k + 1][1]) / 2 * out, l = Math.hypot(nx, ny) || 1;
      var n = [nx / l, 0, -ny / l];
      if (out > 0) buf.quad(bot[k + 1], bot[k], top[k], top[k + 1], n, col);
      else buf.quad(bot[k], bot[k + 1], top[k + 1], top[k], n, col);
    }
  }

  function inCut(s, cuts, extra) {
    for (var k = 0; k < cuts.length; k++) if (Math.abs(s - cuts[k].s) < cuts[k].reach + (extra || 0)) return true;
    return false;
  }

  /**
   * Tüm yol geometrisi.
   * Dönüş: { asphalt, paving, marks, concrete: Buf; info: [{cls, pts:[[x,h,y]], width, sw, oneway, car}], lamps: [[x,h,y,açı]], benches: [...] }
   */
  function build(data, t) {
    var prep = prepare(data), asphalt = new Buf(), paving = new Buf(), marks = new Buf(), concrete = new Buf();
    var info = [], lamps = [], benches = [];
    for (var ri = 0; ri < prep.roads.length; ri++) {
      var r = prep.roads[ri], st = r.st, hw = r.width / 2;
      // Kavşak kesimlerinin yay uzunlukları.
      var arc0 = resample(r.pts, 1e9, []).arc, cuts = [], extra = [], k;
      for (k = 0; k < r.cuts.length; k++) {
        var c = r.cuts[k], s = arc0[c.v];
        cuts.push({ s: s, reach: c.reach + 0.4 });
        extra.push(s - c.reach - 0.4, s + c.reach + 0.4);
      }
      var rs = resample(r.pts, STEP, extra), P = rs.pts, N = normals(P);
      if (P.length < 2) continue;
      var H = r.bridge ? bridgeProfile(rs, t, r.bridge) : null;
      var col = st.pave === 'stone' ? STONE : st.pave === 'tile' ? TILE : st.pave === 'gravel' ? GRAVEL : st.pave === 'steps' ? STONE : ASPHALT;
      var target = st.pave && st.pave !== 'steps' ? paving : asphalt;
      var lift = st.car ? LIFT : 0.07;
      var Lp = [], Rp = [], C = [];
      for (k = 0; k < P.length; k++) {
        var x = P[k][0], y = P[k][1], nx = N[k][0], ny = N[k][1];
        var lx = x + nx * hw, ly = y + ny * hw, rx = x - nx * hw, ry = y - ny * hw;
        // Köprü tabliyesi yan eğimde de toprağa girmesin: iki kenarın zemini de hesaba katılır.
        if (H) H[k] = Math.max(H[k], t.at(lx, ly) + lift, t.at(rx, ry) + lift);
        var hc = H ? H[k] : t.at(x, y) + lift;
        Lp.push([lx, H ? H[k] : t.at(lx, ly) + lift, ly]);
        Rp.push([rx, H ? H[k] : t.at(rx, ry) + lift, ry]);
        C.push([x, hc, y]);
      }
      info.push({ cls: r.cls, pts: C, width: r.width, sw: r.sw, oneway: r.oneway, car: !!st.car, bridge: r.bridge, lanes: r.lanes });

      if (st.pave === 'steps') { buildSteps(paving, P, N, hw, t); continue; }
      strip(target, Lp, Rp, col);

      // --- Köprü: tabliye kenarı, korkuluk, alt yüz ve ayaklar.
      if (H) {
        var lb = [], rb = [], lt = [], rt = [], ld = [], rdk = [];
        for (k = 0; k < P.length; k++) {
          lb.push([Lp[k][0], H[k] - 1.1, Lp[k][2]]); rb.push([Rp[k][0], H[k] - 1.1, Rp[k][2]]);
          lt.push([Lp[k][0], H[k] + 0.95, Lp[k][2]]); rt.push([Rp[k][0], H[k] + 0.95, Rp[k][2]]);
          ld.push([Lp[k][0], H[k], Lp[k][2]]); rdk.push([Rp[k][0], H[k], Rp[k][2]]);
        }
        // Dış yüzler (tabliye kenarı + korkuluk) ve korkuluğun yola bakan iç yüzleri.
        wall(concrete, lt, lb, N, 1, CONCRETE); wall(concrete, rt, rb, N, -1, CONCRETE);
        wall(concrete, lt, ld, N, -1, [0.72, 0.72, 0.70]); wall(concrete, rt, rdk, N, 1, [0.72, 0.72, 0.70]);
        strip(concrete, rb, lb, [0.48, 0.48, 0.47]);
        for (k = 0; k < P.length; k += 8) {
          var g = t.at(P[k][0], P[k][1]);
          if (H[k] - g < 2.5) continue;
          pillar(concrete, P[k][0], P[k][1], g - 0.5, H[k] - 1.1, Math.min(1.4, hw * 0.35));
        }
      }

      // --- Kaldırım + bordür (kavşaklarda kesilir).
      if (r.sw > 0 && !H) {
        for (var side = -1; side <= 1; side += 2) {
          var run = [];
          for (k = 0; k <= P.length; k++) {
            var ok = k < P.length && !inCut(P[k][2], cuts, 0);
            if (ok) run.push(k);
            if ((!ok || k === P.length) && run.length >= 2) sidewalk(paving, P, N, run, side, hw, r.sw, t);
            if (!ok) run = [];
          }
        }
      }

      // --- Şerit çizgileri.
      if (st.car && !st.pave) {
        var lanes = r.lanes > 0 ? r.lanes : r.oneway ? (r.width >= 6.4 ? 2 : 1) : (r.width >= 12 ? 4 : 2);
        var dashed = function (off, dash, gap, wd, colr) { lineAlong(marks, P, N, H, off, dash, gap, wd, cuts, t, colr); };
        var white = [0.92, 0.92, 0.90];
        if (!r.oneway && st.center && r.width >= 6.5) dashed(0, r.cls === 'trunk' ? 0 : 3, 5, 0.14, white);
        if (lanes >= 2) {
          var perDir = r.oneway ? lanes : lanes / 2;
          for (var ln = 1; ln < perDir; ln++) {
            var off = r.oneway ? hw - (r.width / lanes) * ln : (r.width / lanes) * ln;
            if (r.oneway) dashed(off, 3, 6, 0.12, white);
            else { dashed(off, 3, 6, 0.12, white); dashed(-off, 3, 6, 0.12, white); }
          }
        }
        if (st.edge) { dashed(hw - 0.35, 0, 0, 0.14, white); dashed(-(hw - 0.35), 0, 0, 0.14, white); }
      }

      // --- Sokak lambası yerleri (kaldırım dışında, kavşak dışında; iki yanda dönüşümlü).
      if (st.car && r.cls !== 'service' && r.cls !== 'living_street') {
        var every = r.cls === 'trunk' ? 34 : 28, n0 = 0;
        for (var s2 = 8; s2 < rs.length - 4; s2 += every) {
          if (inCut(s2, cuts, 2)) continue;
          var q = pointAt(P, N, s2);
          var sd = r.cls === 'trunk' ? (n0 % 2 ? 1 : 1) : (n0 % 2 ? 1 : -1);
          var d = hw + (r.sw > 0 ? r.sw - 0.45 : 0.7);
          var lx2 = q.x + q.nx * d * sd, ly2 = q.y + q.ny * d * sd;
          var hh = H ? null : t.at(lx2, ly2) + (r.sw > 0 ? LIFT + CURB : 0);
          if (hh !== null) lamps.push([lx2, hh, ly2, Math.atan2(-q.ny * sd, -q.nx * sd)]);
          n0++;
        }
      } else if ((r.cls === 'footway' || r.cls === 'pedestrian') && rs.length > 12) {
        for (var s3 = 6; s3 < rs.length - 3; s3 += 22) {
          var q2 = pointAt(P, N, s3), d2 = hw + 0.5;
          var bx = q2.x + q2.nx * d2, by = q2.y + q2.ny * d2;
          lamps.push([bx, t.at(bx, by), by, Math.atan2(-q2.ny, -q2.nx)]);
          var cx = q2.x - q2.nx * (hw + 0.6), cy = q2.y - q2.ny * (hw + 0.6);
          if ((Math.round(s3 / 22) % 2) === 0) benches.push([cx, t.at(cx, cy), cy, Math.atan2(q2.ny, q2.nx)]);
        }
      }
    }
    return { asphalt: asphalt, paving: paving, marks: marks, concrete: concrete, info: info, lamps: lamps, benches: benches, roads: prep.roads };
  }

  function pointAt(P, N, s) {
    var k = 1;
    while (k < P.length - 1 && P[k][2] < s) k++;
    var a = P[k - 1], b = P[k], u = (s - a[2]) / ((b[2] - a[2]) || 1);
    var nx = N[k - 1][0] + (N[k][0] - N[k - 1][0]) * u, ny = N[k - 1][1] + (N[k][1] - N[k - 1][1]) * u, l = Math.hypot(nx, ny) || 1;
    return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, nx: nx / l, ny: ny / l };
  }

  function sidewalk(buf, P, N, run, side, hw, sw, t) {
    var inner = [], outer = [], innerLow = [], outerLow = [], nr = [], k;
    for (var m = 0; m < run.length; m++) {
      k = run[m];
      var nx = N[k][0] * side, ny = N[k][1] * side;
      var ix = P[k][0] + nx * hw, iy = P[k][1] + ny * hw, ox = P[k][0] + nx * (hw + sw), oy = P[k][1] + ny * (hw + sw);
      var gi = t.at(ix, iy), go = t.at(ox, oy), top = Math.max(gi, go) + LIFT + CURB;
      inner.push([ix, top, iy]); outer.push([ox, top, oy]);
      innerLow.push([ix, gi + LIFT - 0.02, iy]); outerLow.push([ox, go - 0.3, oy]);
      nr.push(N[k]);
    }
    if (side > 0) strip(buf, outer, inner, WALK); else strip(buf, inner, outer, WALK);
    // Bordür yüzü yola (içe), dış yüz dışa bakar.
    wall(buf, inner, innerLow, nr, -side, CURBC);
    wall(buf, outer, outerLow, nr, side, [0.6, 0.58, 0.55]);
  }

  /** Yol boyunca çizgi (kesikli: dash > 0; düz: dash = 0); kavşak içinde çizilmez. */
  function lineAlong(buf, P, N, H, off, dash, gap, wd, cuts, t, col) {
    var L = P[P.length - 1][2], s = 1.0;
    var seg = dash > 0 ? dash : 3, adv = dash > 0 ? dash + gap : 3;
    for (; s < L - 1; s += adv) {
      var s1 = Math.min(L - 1, s + seg);
      if (inCut(s, cuts, 1.5) || inCut(s1, cuts, 1.5)) continue;
      var a = pointAt(P, N, s), b = pointAt(P, N, s1);
      var ax = a.x + a.nx * off, ay = a.y + a.ny * off, bx = b.x + b.nx * off, by = b.y + b.ny * off;
      var ha = H ? interpH(P, H, s) + 0.02 : t.at(ax, ay) + LIFT + 0.02, hb = H ? interpH(P, H, s1) + 0.02 : t.at(bx, by) + LIFT + 0.02;
      var w = wd / 2;
      buf.quad([bx - b.nx * w, hb, by - b.ny * w], [bx + b.nx * w, hb, by + b.ny * w], [ax + a.nx * w, ha, ay + a.ny * w], [ax - a.nx * w, ha, ay - a.ny * w], [0, 1, 0], col);
    }
  }
  function interpH(P, H, s) {
    var k = 1;
    while (k < P.length - 1 && P[k][2] < s) k++;
    var u = (s - P[k - 1][2]) / ((P[k][2] - P[k - 1][2]) || 1);
    return H[k - 1] + (H[k] - H[k - 1]) * u;
  }

  function pillar(buf, x, y, h0, h1, r) {
    var c = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
    for (var k = 0; k < 4; k++) {
      var a = c[k], b = c[(k + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      buf.quad([a[0], h0, a[1]], [b[0], h0, b[1]], [b[0], h1, b[1]], [a[0], h1, a[1]], [dy / l, 0, dx / l], CONCRETE);
    }
  }

  /** Merdiven: araziyi izleyen basamaklar (rıht ≤ 16 cm), iki yanda alçak duvar. */
  function buildSteps(buf, P, N, hw, t) {
    for (var k = 0; k < P.length - 1; k++) {
      var a = P[k], b = P[k + 1], ha = t.at(a[0], a[1]) + 0.05, hb = t.at(b[0], b[1]) + 0.05;
      var n = Math.max(1, Math.ceil(Math.abs(hb - ha) / 0.16));
      for (var i = 0; i < n; i++) {
        var u0 = i / n, u1 = (i + 1) / n, h = ha + (hb - ha) * (hb > ha ? u1 : u0);
        var x0 = a[0] + (b[0] - a[0]) * u0, y0 = a[1] + (b[1] - a[1]) * u0, x1 = a[0] + (b[0] - a[0]) * u1, y1 = a[1] + (b[1] - a[1]) * u1;
        var nx = (N[k][0] + N[k + 1][0]) / 2, ny = (N[k][1] + N[k + 1][1]) / 2;
        var shade = i % 2 ? [0.70, 0.67, 0.63] : [0.64, 0.61, 0.57];
        buf.quad([x0 - nx * hw, h, y0 - ny * hw], [x1 - nx * hw, h, y1 - ny * hw], [x1 + nx * hw, h, y1 + ny * hw], [x0 + nx * hw, h, y0 + ny * hw], [0, 1, 0], shade);
        // Rıht (basamak yüzü).
        var hPrev = ha + (hb - ha) * (hb > ha ? u0 : u1);
        var ex = hb > ha ? x0 : x1, ey = hb > ha ? y0 : y1, dx = (b[0] - a[0]), dy = (b[1] - a[1]), l = Math.hypot(dx, dy) || 1, sg = hb > ha ? -1 : 1;
        buf.quad([ex + nx * hw, Math.min(h, hPrev), ey + ny * hw], [ex - nx * hw, Math.min(h, hPrev), ey - ny * hw], [ex - nx * hw, Math.max(h, hPrev), ey - ny * hw], [ex + nx * hw, Math.max(h, hPrev), ey + ny * hw], [sg * dx / l, 0, -sg * dy / l], [0.55, 0.52, 0.49]);
      }
    }
  }

  return { STYLE: STYLE, LIFT: LIFT, CURB: CURB, style: style, widthOf: widthOf, decode: decode, prepare: prepare, resample: resample,
    normals: normals, bridgeProfile: bridgeProfile, build: build };
})();
`;
