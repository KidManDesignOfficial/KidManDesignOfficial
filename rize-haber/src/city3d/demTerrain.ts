/**
 * 3B Rize — arazi (DEM). Veri: `data/rize-sehir-3b.json` → `dem` (AWS Terrain Tiles, 10 m ızgara, desimetre).
 *
 * Koordinatlar: yerel metre, x doğu, y kuzey (başlangıç bölgenin ortası). three.js sahnesinde
 * (X, Y, Z) = (x, yükseklik, -y). Izgarada satır 0 kuzey kenarı, sütun 0 batı kenarıdır.
 *
 * `at(x, y)` yüksekliği arazi ağıyla AYNI üçgenlerden hesaplar (her hücre iki üçgen: a-b-c ve b-d-c);
 * böylece yollar, binalar ve lambalar zemine tam oturur, ne havada kalır ne gömülür.
 *
 * Sayfa kodu metin olarak tutulur (WebView'a gömülür; testler Node'da `new Function` ile çalıştırır).
 * Bu yüzden metinde ters tırnak ve dolar-süslü parantez kullanılmaz.
 */
export const DEM_TERRAIN_JS = String.raw`
var DemTerrain = (function () {
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var LUT = null;

  function b64bytes(s) {
    if (!LUT) { LUT = new Int16Array(128); for (var k = 0; k < 64; k++) LUT[B64.charCodeAt(k)] = k; }
    var n = s.length; while (n > 0 && s.charAt(n - 1) === '=') n--;
    var out = new Uint8Array((n * 3) >> 2), o = 0, acc = 0, bits = 0;
    for (var i = 0; i < n; i++) {
      acc = (acc << 6) | LUT[s.charCodeAt(i)]; bits += 6;
      if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; }
    }
    return out;
  }

  /** dem → { nx, ny, cell, xmin, ymax, width, height, h: Float32Array (m), at, normal, slope } */
  function create(dem, size) {
    var bytes = b64bytes(dem.data);
    var nx = dem.nx, ny = dem.ny, cell = dem.cell;
    var h = new Float32Array(nx * ny);
    for (var k = 0; k < nx * ny; k++) {
      var v = bytes[2 * k] | (bytes[2 * k + 1] << 8);
      if (v & 0x8000) v -= 0x10000;
      h[k] = v / 10;
    }
    var xmin = -size[0] / 2, ymax = size[1] / 2;
    function node(i, j) {
      if (i < 0) i = 0; else if (i > nx - 1) i = nx - 1;
      if (j < 0) j = 0; else if (j > ny - 1) j = ny - 1;
      return h[j * nx + i];
    }
    function at(x, y) {
      var fx = (x - xmin) / cell, fy = (ymax - y) / cell;
      if (fx < 0) fx = 0; else if (fx > nx - 1.000001) fx = nx - 1.000001;
      if (fy < 0) fy = 0; else if (fy > ny - 1.000001) fy = ny - 1.000001;
      var i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j;
      var a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
      if (u + w <= 1) return a + (b - a) * u + (c - a) * w;
      return d + (c - d) * (1 - u) + (b - d) * (1 - w);
    }
    /** Eğim (yükseklik değişimi / yatay mesafe). */
    function slope(x, y) {
      var e = cell * 0.5;
      var gx = (at(x + e, y) - at(x - e, y)) / (2 * e), gy = (at(x, y + e) - at(x, y - e)) / (2 * e);
      return Math.sqrt(gx * gx + gy * gy);
    }
    return { nx: nx, ny: ny, cell: cell, xmin: xmin, ymax: ymax, width: size[0], height: size[1], h: h, at: at, slope: slope, node: node };
  }

  /**
   * Arazi ağı dizileri (bir karo: sütun i0..i1, satır j0..j1; verilmezse tamamı): konum (X, Y, Z), normal
   * (ızgaranın tamamından merkezi farkla — karo kenarlarında dikiş olmaz), doku koordinatı (bölge üzerinde 0..1),
   * üçgen indeksleri.
   */
  function meshArrays(t, i0, j0, i1, j1) {
    if (i0 === undefined) { i0 = 0; j0 = 0; i1 = t.nx - 1; j1 = t.ny - 1; }
    var w = i1 - i0 + 1, hgt = j1 - j0 + 1, n = w * hgt;
    var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var k = (j - j0) * w + (i - i0), x = t.xmin + i * t.cell, y = t.ymax - j * t.cell, hv = t.node(i, j);
      pos[3 * k] = x; pos[3 * k + 1] = hv; pos[3 * k + 2] = -y;
      // Normal: X doğu, Z güney; dh/dx ve dh/dz (z = -y, satır artınca güneye gidilir).
      var dx = (t.node(i + 1, j) - t.node(i - 1, j)) / (2 * t.cell), dz = (t.node(i, j + 1) - t.node(i, j - 1)) / (2 * t.cell);
      var l = Math.sqrt(dx * dx + 1 + dz * dz);
      nor[3 * k] = -dx / l; nor[3 * k + 1] = 1 / l; nor[3 * k + 2] = -dz / l;
      uv[2 * k] = (x - t.xmin) / t.width; uv[2 * k + 1] = (y - (t.ymax - t.height)) / t.height;
    }
    var idx = new Uint32Array((w - 1) * (hgt - 1) * 6), o = 0;
    for (var jj = 0; jj < hgt - 1; jj++) for (var ii = 0; ii < w - 1; ii++) {
      var a = jj * w + ii, b = a + 1, c = a + w, d = c + 1;
      // Yukarıdan bakınca saat yönü tersi: a-c-b ve b-c-d (Z güneye baktığı için c "aşağıda"); at() ile aynı bölünme.
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
    return { pos: pos, nor: nor, uv: uv, index: idx };
  }

  /** Bölgenin dışına uzanan etek: arazinin kenarından ufka doğru alçalan yeşil yamaç (sınır duvarı görünmesin). */
  function skirtArrays(t, reach) {
    var ring = [], k;
    for (k = 0; k < t.nx; k++) ring.push([k, 0]);
    for (k = 1; k < t.ny; k++) ring.push([t.nx - 1, k]);
    for (k = t.nx - 2; k >= 0; k--) ring.push([k, t.ny - 1]);
    for (k = t.ny - 2; k > 0; k--) ring.push([0, k]);
    var cx = t.xmin + t.width / 2, cy = t.ymax - t.height / 2;
    var pos = [], idx = [], n = ring.length;
    for (k = 0; k < n; k++) {
      var i = ring[k][0], j = ring[k][1];
      var x = t.xmin + i * t.cell, y = t.ymax - j * t.cell, hv = t.node(i, j);
      var dx = x - cx, dy = y - cy, l = Math.sqrt(dx * dx + dy * dy) || 1;
      // Deniz tarafında etek su altına iner; karada yamaç biraz yükselip uzaklaşır.
      var far = hv <= 0 ? -6 : hv + Math.min(120, 30 + hv * 0.5);
      pos.push(x, hv, -y, x + dx / l * reach, far, -(y + dy / l * reach));
    }
    for (k = 0; k < n; k++) {
      var a = 2 * k, b = 2 * ((k + 1) % n);
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    return { pos: new Float32Array(pos), index: new Uint32Array(idx) };
  }

  return { b64bytes: b64bytes, create: create, meshArrays: meshArrays, skirtArrays: skirtArrays };
})();
`;
