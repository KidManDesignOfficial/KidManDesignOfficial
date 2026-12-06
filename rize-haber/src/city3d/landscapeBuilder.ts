/**
 * 3B Rize — sahil, yeşil alanlar ve şehir donatısı.
 *
 * - Zemin dokusu: araziye giydirilen tek tuval. Yeşil yamaçlar (eğim ve yüksekliğe göre ton), kentsel zemin
 *   (binaların ve yolların çevresi), OSM alanları (park, çim, okul bahçesi, otopark, meydan, saha, oyun alanı),
 *   OSM çay bahçeleri (`trees=tea_plants`: eş yükselti eğrisi boyunca sıralar) ve kıyı şeridi.
 * - Deniz: OSM kıyı çizgisinden kurulan çokgenler (veri betiği); su yüzeyi mainScene'deki gölgelendiriciyle
 *   dalgalanır ve gökyüzünü/güneşi yansıtır. Kıyı boyunca tahkimat kayaları dizilir.
 * - Ağaçlar: OSM'de tek tek ağaç işaretli değil; ağaçlar yalnızca bina, yol ve deniz OLMAYAN yeşil alanlara
 *   belirlenimli (her açılışta aynı) dağıtılır. Bina/yol/kıyı düzeni hiçbir zaman uydurulmaz.
 * - Lamba ve banklar yolların kaldırım kenarına ve yaya yollarına RoadBuilder'ın verdiği yerlere konur.
 */
export const LANDSCAPE_BUILDER_JS = String.raw`
var LandscapeBuilder = (function () {
  var OCC = 2; // doluluk ızgarası (m)
  var KIND_COLORS = {
    bare: '#9b8a72', school: '#b9b3a6', parking: '#8f8f8d', grass: '#6f9d4c', park: '#5f9446', wood: '#3f6e34',
    orchard: '#5d8a3e', pitch: '#3f9a55', playground: '#c9a27a', plaza: '#c8beb0', beach: '#d8c79f', pier: '#9a9a96',
    breakwater: '#8d8a84', tea: '#4f8a3c'
  };

  function hash2(i, j) {
    var x = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0;
    x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; x ^= x >>> 16;
    return (x >>> 0) / 4294967295;
  }

  function decode(arr, start) {
    var pts = [], x = 0, y = 0;
    for (var k = start; k + 1 < arr.length; k += 2) {
      if (k === start) { x = arr[k]; y = arr[k + 1]; } else { x += arr[k]; y += arr[k + 1]; }
      pts.push([x / 10, y / 10]);
    }
    return pts;
  }

  /** Doluluk ızgarası: 1 bina, 2 taşıt yolu/kaldırım, 3 yaya yolu, 4 deniz; 'urban' = 10 m içinde bina var mı. */
  function occupancy(data, t, roadInfo) {
    var nx = Math.ceil(t.width / OCC), ny = Math.ceil(t.height / OCC), g = new Uint8Array(nx * ny);
    var x0 = t.xmin, y1 = t.ymax;
    function fillPoly(ring, v) {
      var ymin = 1e9, ymax = -1e9, k;
      for (k = 0; k < ring.length; k++) { if (ring[k][1] < ymin) ymin = ring[k][1]; if (ring[k][1] > ymax) ymax = ring[k][1]; }
      var j0 = Math.max(0, Math.floor((y1 - ymax) / OCC)), j1 = Math.min(ny - 1, Math.ceil((y1 - ymin) / OCC));
      for (var j = j0; j <= j1; j++) {
        var y = y1 - (j + 0.5) * OCC, xs = [];
        for (k = 0; k < ring.length; k++) {
          var a = ring[k], b = ring[(k + 1) % ring.length];
          if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]));
        }
        xs.sort(function (p, q) { return p - q; });
        for (k = 0; k + 1 < xs.length; k += 2) {
          var i0 = Math.max(0, Math.ceil((xs[k] - x0) / OCC - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / OCC - 0.5));
          for (var i = i0; i <= i1; i++) if (!g[j * nx + i] || v === 1) g[j * nx + i] = v;
        }
      }
    }
    function stamp(x, y, r, v) {
      var i0 = Math.max(0, Math.floor((x - r - x0) / OCC)), i1 = Math.min(nx - 1, Math.floor((x + r - x0) / OCC));
      var j0 = Math.max(0, Math.floor((y1 - y - r) / OCC)), j1 = Math.min(ny - 1, Math.floor((y1 - y + r) / OCC));
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
        var cx = x0 + (i + 0.5) * OCC, cy = y1 - (j + 0.5) * OCC;
        if ((cx - x) * (cx - x) + (cy - y) * (cy - y) <= r * r && !g[j * nx + i]) g[j * nx + i] = v;
      }
    }
    var k;
    for (k = 0; k < data.sea.length; k++) fillPoly(decode(data.sea[k], 0), 4);
    for (k = 0; k < data.b.length; k++) fillPoly(decode(data.b[k], 4), 1);
    for (k = 0; k < roadInfo.length; k++) {
      var r = roadInfo[k], rad = r.width / 2 + r.sw + 0.8;
      for (var m = 0; m < r.pts.length - 1; m++) {
        var a = r.pts[m], b = r.pts[m + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(L / 1.5));
        for (var s = 0; s <= n; s++) stamp(a[0] + (b[0] - a[0]) * s / n, a[2] + (b[2] - a[2]) * s / n, rad, r.car ? 2 : 3);
      }
    }
    // Kentsel çevre: 12 m içinde bina olan hücreler (bahçe/avlu; ağaç seyrek).
    var cn = Math.ceil(nx / 5), cm = Math.ceil(ny / 5), coarse = new Uint8Array(cn * cm);
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) if (g[j * nx + i] === 1) coarse[Math.floor(j / 5) * cn + Math.floor(i / 5)] = 1;
    var urban = new Uint8Array(cn * cm);
    for (var jj = 0; jj < cm; jj++) for (var ii = 0; ii < cn; ii++) {
      var u = 0;
      for (var dj = -1; dj <= 1 && !u; dj++) for (var di = -1; di <= 1 && !u; di++) {
        var a2 = ii + di, b2 = jj + dj;
        if (a2 >= 0 && b2 >= 0 && a2 < cn && b2 < cm && coarse[b2 * cn + a2]) u = 1;
      }
      urban[jj * cn + ii] = u;
    }
    return {
      nx: nx, ny: ny, grid: g, cn: cn, cm: cm, urbanGrid: urban,
      at: function (x, y) { var i = Math.floor((x - x0) / OCC), j = Math.floor((y1 - y) / OCC); return i < 0 || j < 0 || i >= nx || j >= ny ? 255 : g[j * nx + i]; },
      urban: function (x, y) { var i = Math.floor((x - x0) / (OCC * 5)), j = Math.floor((y1 - y) / (OCC * 5)); return i < 0 || j < 0 || i >= cn || j >= cm ? 0 : urban[j * cn + i]; }
    };
  }

  function pointIn(ring, x, y) {
    var inside = false;
    for (var k = 0, j = ring.length - 1; k < ring.length; j = k++) {
      var a = ring[k], b = ring[j];
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])) inside = !inside;
    }
    return inside;
  }

  /** Ağaç yerleri: [x, zemin, y, ölçek, tür(0 yapraklı / 1 iğne yapraklı)] — yalnızca boş yeşil zemin. */
  function trees(data, t, occ, limit) {
    var areas = [], k;
    for (k = 0; k < data.a.length; k++) {
      var kind = data.areaKinds[data.a[k][0]];
      if (data.a[k][1] === -1) continue;
      areas.push({ kind: kind, ring: decode(data.a[k], 1) });
    }
    function areaAt(x, y) {
      for (var m = areas.length - 1; m >= 0; m--) if (pointIn(areas[m].ring, x, y)) return areas[m].kind;
      return null;
    }
    var out = [], cell = 7.5;
    var ni = Math.floor(t.width / cell), nj = Math.floor(t.height / cell);
    for (var j = 0; j < nj; j++) for (var i = 0; i < ni; i++) {
      var h = hash2(i, j);
      var x = t.xmin + (i + 0.15 + 0.7 * hash2(i + 911, j)) * cell, y = t.ymax - (j + 0.15 + 0.7 * hash2(i, j + 577)) * cell;
      var o = occ.at(x, y);
      if (o !== 0) continue;
      var g = t.at(x, y);
      if (g < 1.5) continue;
      // Ağacın tacı (≈3 m) bina ya da yola taşmasın.
      if (occ.at(x + 2.5, y) === 1 || occ.at(x - 2.5, y) === 1 || occ.at(x, y + 2.5) === 1 || occ.at(x, y - 2.5) === 1) continue;
      var kind = areaAt(x, y), p;
      if (kind === 'tea' || kind === 'pitch' || kind === 'parking' || kind === 'plaza' || kind === 'playground' || kind === 'bare' || kind === 'school' || kind === 'beach') continue;
      if (kind === 'wood') p = 0.85;
      else if (kind === 'park') p = 0.45;
      else if (kind === 'grass') p = 0.18;
      else p = occ.urban(x, y) ? 0.12 : 0.5;
      if (h > p) continue;
      var conifer = g > 90 ? hash2(j, i) < 0.35 : hash2(j, i) < 0.12;
      out.push([x, g, y, 0.75 + hash2(i * 3, j * 7) * 0.6, conifer ? 1 : 0]);
    }
    // Sınır: en yakın olanlar önce kalsın diye bölge ortasına uzaklığa göre seyreltme.
    if (limit && out.length > limit) {
      out.sort(function (a, b) { return (a[0] * a[0] + a[2] * a[2]) - (b[0] * b[0] + b[2] * b[2]); });
      out.length = limit;
    }
    return out;
  }

  /** OSM çay bahçelerinde eş yükselti eğrisi boyunca çay sıraları: [x, zemin, y, ölçek]. */
  function teaBushes(data, t, occ) {
    var out = [];
    for (var k = 0; k < data.a.length; k++) {
      if (data.areaKinds[data.a[k][0]] !== 'tea' || data.a[k][1] === -1) continue;
      var ring = decode(data.a[k], 1), cx = 0, cy = 0, m;
      for (m = 0; m < ring.length; m++) { cx += ring[m][0]; cy += ring[m][1]; }
      cx /= ring.length; cy /= ring.length;
      // Ortalama eğim yönü: sıralar buna dik (eş yükselti).
      var e = 6, gx = (t.at(cx + e, cy) - t.at(cx - e, cy)), gy = (t.at(cx, cy + e) - t.at(cx, cy - e)), gl = Math.hypot(gx, gy);
      var dx = gl > 0.05 ? -gy / gl : 1, dy = gl > 0.05 ? gx / gl : 0; // sıra yönü
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
      for (m = 0; m < ring.length; m++) { minx = Math.min(minx, ring[m][0]); maxx = Math.max(maxx, ring[m][0]); miny = Math.min(miny, ring[m][1]); maxy = Math.max(maxy, ring[m][1]); }
      var R = Math.hypot(maxx - minx, maxy - miny) / 2 + 2;
      for (var a = -R; a <= R; a += 1.7) for (var b = -R; b <= R; b += 1.25) {
        var x = cx + dx * b - dy * a, y = cy + dy * b + dx * a;
        if (!pointIn(ring, x, y) || occ.at(x, y) !== 0) continue;
        out.push([x, t.at(x, y), y, 0.85 + hash2(Math.round(x * 3), Math.round(y * 3)) * 0.3]);
      }
    }
    return out;
  }

  /** Kıyı çizgisi parçaları (deniz çokgenlerinin bölge sınırında OLMAYAN kenarları). */
  function coastEdges(data, t) {
    var out = [], e = 0.3, xmax = t.xmin + t.width, ymin = t.ymax - t.height;
    function onBorder(p) { return Math.abs(p[0] - t.xmin) < e || Math.abs(p[0] - xmax) < e || Math.abs(p[1] - t.ymax) < e || Math.abs(p[1] - ymin) < e; }
    for (var k = 0; k < data.sea.length; k++) {
      var ring = decode(data.sea[k], 0);
      for (var m = 0; m < ring.length; m++) {
        var a = ring[m], b = ring[(m + 1) % ring.length];
        if (onBorder(a) && onBorder(b)) continue;
        out.push([a, b]);
      }
    }
    return out;
  }

  /** Kıyı tahkimat kayaları: [x, y(yükseklik), yKuzey, ölçek, dönüş] kıyı boyunca, deniz tarafına. */
  function rocks(edges) {
    var out = [], n = 0;
    for (var k = 0; k < edges.length; k++) {
      var a = edges[k][0], b = edges[k][1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.5) continue;
      // Deniz çokgeni saat yönünde kurulur (veri betiği): kenarın sağı deniz.
      var nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
      for (var s = 0.8; s < L; s += 2.1) {
        var h = hash2(k * 131 + Math.round(s * 10), 7), u = s / L, off = 0.8 + h * 1.6;
        out.push([a[0] + (b[0] - a[0]) * u + nx * off, -0.35 - h * 0.5, a[1] + (b[1] - a[1]) * u + ny * off, 1.0 + h * 0.9, h * 6.28]);
        n++;
      }
    }
    return out;
  }

  function makeCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    var c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }

  /** Zemin dokusunu tuvale boyar (ctx: CanvasRenderingContext2D). */
  function paintGround(ctx, W, Hc, data, t, occ, roadInfo, teaRows) {
    var sx = W / t.width, sy = Hc / t.height;
    function px(p) { return [(p[0] - t.xmin) * sx, (t.ymax - p[1]) * sy]; }
    // 1) Taban (yarım DEM hücresi çözünürlüğünde hesaplanıp yumuşak büyütülür): yükseklik + eğime göre yeşil
    //    tonları; kentsel çevrede grimsi bahçe/avlu; deniz tabanı. Üstüne ince taneli doğal doku.
    var bw = Math.ceil(t.width / 5), bh = Math.ceil(t.height / 5);
    var base = makeCanvas(bw, bh), bctx = base.getContext('2d'), img = bctx.createImageData(bw, bh), d = img.data;
    for (var j = 0; j < bh; j++) {
      var y = t.ymax - (j + 0.5) * 5;
      for (var i = 0; i < bw; i++) {
        var x = t.xmin + (i + 0.5) * 5, h = t.at(x, y), o = (j * bw + i) * 4;
        var nse = hash2(i >> 1, j >> 1) * 0.10 + hash2(i >> 3, j >> 3) * 0.14;
        if (h < 0) { d[o] = 52; d[o + 1] = 78; d[o + 2] = 74; d[o + 3] = 255; continue; }
        var sl = Math.min(1, t.slope(x, y) * 1.6), hi = Math.min(1, h / 220);
        var r = 74 + 30 * hi - 24 * sl, g = 112 + 18 * hi - 22 * sl, b = 52 + 8 * hi - 12 * sl;
        if (occ.urban(x, y)) { r = r * 0.55 + 122 * 0.45; g = g * 0.55 + 124 * 0.45; b = b * 0.55 + 104 * 0.45; }
        var f = 0.88 + nse;
        d[o] = r * f; d[o + 1] = g * f; d[o + 2] = b * f; d[o + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, 0, 0, W, Hc);
    var grain = makeCanvas(128, 128), gctx = grain.getContext('2d'), gi = gctx.createImageData(128, 128);
    for (var q0 = 0; q0 < 128 * 128; q0++) {
      var v = 128 + (hash2(q0 & 127, q0 >> 7) - 0.5) * 90;
      gi.data[q0 * 4] = v; gi.data[q0 * 4 + 1] = v; gi.data[q0 * 4 + 2] = v; gi.data[q0 * 4 + 3] = 255;
    }
    gctx.putImageData(gi, 0, 0);
    ctx.save(); ctx.globalAlpha = 0.22; ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, W, Hc);
    ctx.restore();
    // 2) Kıyı şeridi (çakıl/taş) ve sığ su.
    var k, m, ring;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    var edges = coastEdges(data, t);
    ctx.strokeStyle = 'rgba(70,110,105,0.9)'; ctx.lineWidth = 14 * sx;
    ctx.beginPath(); for (k = 0; k < edges.length; k++) { var a = px(edges[k][0]), b = px(edges[k][1]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke();
    ctx.strokeStyle = '#8f8a80'; ctx.lineWidth = 5 * sx; ctx.stroke();
    // 3) OSM alanları.
    for (k = 0; k < data.a.length; k++) {
      var kind = data.areaKinds[data.a[k][0]];
      ring = decode(data.a[k], data.a[k][1] === -1 ? 2 : 1);
      ctx.beginPath();
      for (m = 0; m < ring.length; m++) { var p = px(ring[m]); if (m) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
      if (data.a[k][1] === -1) { ctx.strokeStyle = KIND_COLORS[kind] || '#888'; ctx.lineWidth = 6 * sx; ctx.stroke(); continue; }
      ctx.closePath();
      ctx.fillStyle = KIND_COLORS[kind] || '#7a9a5a'; ctx.fill();
      if (kind === 'pitch') { ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, 0.25 * sx); ctx.stroke(); }
      if (kind === 'parking') {
        ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(235,235,235,0.55)'; ctx.lineWidth = Math.max(1, 0.15 * sx);
        for (var q = -t.width; q < t.width; q += 2.6) { ctx.beginPath(); ctx.moveTo((q - t.xmin) * sx, 0); ctx.lineTo((q - t.xmin) * sx, Hc); ctx.stroke(); }
        ctx.restore();
      }
    }
    // 4) Çay sıraları: koyu yeşil zemin üstünde sıra araları (toprak yolu).
    ctx.fillStyle = 'rgba(92,72,48,0.55)';
    for (k = 0; k < teaRows.length; k++) { var tp = px([teaRows[k][0], teaRows[k][2]]); ctx.fillRect(tp[0] - 0.6 * sx, tp[1] - 0.6 * sy, 1.2 * sx, 1.2 * sy); }
    // 5) Bina çevresi (avlu/kaldırım betonu) ve bina altı.
    ctx.strokeStyle = 'rgba(150,146,136,0.65)'; ctx.lineWidth = 3.5 * sx; ctx.fillStyle = '#6d6a64';
    for (k = 0; k < data.b.length; k++) {
      ring = decode(data.b[k], 4);
      ctx.beginPath();
      for (m = 0; m < ring.length; m++) { var bp = px(ring[m]); if (m) ctx.lineTo(bp[0], bp[1]); else ctx.moveTo(bp[0], bp[1]); }
      ctx.closePath(); ctx.stroke(); ctx.fill();
    }
    // 6) Yol izleri (3B yolun altında; kenar dikişleri görünmesin).
    for (k = 0; k < roadInfo.length; k++) {
      var r = roadInfo[k];
      ctx.strokeStyle = r.car ? '#55565a' : '#9c958a';
      ctx.lineWidth = (r.width + 2 * r.sw + (r.car ? 0.6 : 0.2)) * sx;
      ctx.beginPath();
      for (m = 0; m < r.pts.length; m++) { var rp = px([r.pts[m][0], r.pts[m][2]]); if (m) ctx.lineTo(rp[0], rp[1]); else ctx.moveTo(rp[0], rp[1]); }
      ctx.stroke();
    }
  }

  return { OCC: OCC, KIND_COLORS: KIND_COLORS, hash2: hash2, decode: decode, occupancy: occupancy, pointIn: pointIn, trees: trees,
    teaBushes: teaBushes, coastEdges: coastEdges, rocks: rocks, paintGround: paintGround };
})();
`;
