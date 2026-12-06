/**
 * 3B Rize — gece/gündüz döngüsü ve iklim.
 *
 * Güneşin konumu Rize'nin gerçek enlem/boylamı ve simülasyon saatiyle hesaplanır (NOAA'nın basitleştirilmiş
 * güneş konumu formülü; ±0,5° doğruluk). Böylece gün doğumu/batımı mevsime göre doğru saatte olur ve gölgeler
 * gerçek yönden düşer. Türkiye saati UTC+3'tür (yaz saati uygulanmaz).
 *
 * Gökyüzü, ışık ve sis renkleri güneş yüksekliğine göre anahtar karelerden ara değerlenir. Gece katsayısı
 * pencere ışıklarını, sokak lambalarını ve ışık havuzlarını yakar. Yağmur ve yamaç sisi açılıp kapatılabilir.
 */
export const DAY_NIGHT_JS = String.raw`
var DayNight = (function () {
  var RAD = Math.PI / 180;
  var TR_OFFSET_MIN = 180; // UTC+3

  /** Güneş konumu: { alt (°), az (° kuzeyden saat yönünde) } */
  function sunPosition(ms, lat, lon) {
    var d = ms / 86400000 + 2440587.5 - 2451545.0;
    var g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    var e = (23.439 - 0.00000036 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    var lst = (gmst * 15 + lon) * RAD, H = lst - ra, phi = lat * RAD;
    var alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    var az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(H));
    return { alt: alt / RAD, az: ((az / RAD) + 360) % 360 };
  }

  /** Sahne yönü (three: X doğu, Y yukarı, Z güney) birim vektör. */
  function sunVector(p) {
    var a = p.alt * RAD, z = p.az * RAD;
    return [Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)];
  }

  /** Türkiye saatiyle günün dakikası (0..1440). */
  function localMinutes(ms) {
    var m = (ms / 60000 + TR_OFFSET_MIN) % 1440;
    return m < 0 ? m + 1440 : m;
  }
  /** Aynı gün içinde verilen yerel saate (dakika) ayarlanmış zaman. */
  function atLocalMinutes(ms, minutes) {
    return ms - localMinutes(ms) * 60000 + minutes * 60000;
  }

  function hex(c) { return [parseInt(c.substr(1, 2), 16) / 255, parseInt(c.substr(3, 2), 16) / 255, parseInt(c.substr(5, 2), 16) / 255]; }
  // Güneş yüksekliği (°) → renk anahtar kareleri.
  var KEYS = [
    { a: -18, zen: '#03060f', hor: '#0a1222', sun: '#000000', fog: '#0b1322' },
    { a: -8, zen: '#0d1734', hor: '#2a2c48', sun: '#2a2240', fog: '#1e2436' },
    { a: -2, zen: '#22386a', hor: '#c06a52', sun: '#ff6a2a', fog: '#6a5a66' },
    { a: 3, zen: '#3a64a8', hor: '#f0a060', sun: '#ff9a4a', fog: '#b39a8c' },
    { a: 10, zen: '#3f74c2', hor: '#f2d0a6', sun: '#ffd29a', fog: '#c9c8c2' },
    { a: 25, zen: '#3a76cc', hor: '#c4dcf0', sun: '#fff1dc', fog: '#c2d4e2' },
    { a: 60, zen: '#2f6fd0', hor: '#cfe3f6', sun: '#fffaf2', fog: '#cddff0' }
  ];
  function lerp3(a, b, u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }
  function smooth(e0, e1, x) { var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

  /**
   * Işık/renk durumu. weather: { rain: bool, fog: bool }
   * Dönüş: { zenith, horizon, fog, sunColor, sunI, hemiSky, hemiGround, hemiI, night, lamps, windows, fogDensity, stars }
   */
  function state(alt, minutes, weather) {
    var k = 0;
    while (k < KEYS.length - 2 && alt > KEYS[k + 1].a) k++;
    var A = KEYS[k], B = KEYS[k + 1], u = Math.min(1, Math.max(0, (alt - A.a) / (B.a - A.a)));
    var s = {
      zenith: lerp3(hex(A.zen), hex(B.zen), u), horizon: lerp3(hex(A.hor), hex(B.hor), u),
      fog: lerp3(hex(A.fog), hex(B.fog), u), sunColor: lerp3(hex(A.sun), hex(B.sun), u)
    };
    s.sunI = 3.0 * smooth(-1.5, 12, alt);
    s.night = 1 - smooth(-7, 3, alt);
    s.hemiI = 0.28 + 1.05 * smooth(-10, 20, alt);
    s.hemiSky = lerp3([0.45, 0.55, 0.85], [0.80, 0.88, 1.0], smooth(-6, 20, alt));
    s.hemiGround = lerp3([0.10, 0.10, 0.14], [0.42, 0.40, 0.33], smooth(-6, 20, alt));
    s.lamps = alt < 4 ? 1 : 0;
    s.stars = smooth(-4, -14, alt);
    // Yanan pencere oranı: akşam yüksek, gece yarısından sonra düşük, sabaha karşı biraz artar.
    var h = minutes / 60;
    var occ = h >= 17 && h < 23 ? 0.62 : h >= 23 || h < 1 ? 0.4 : h < 5 ? 0.14 : h < 8 ? 0.34 : 0.22;
    s.windows = occ * Math.max(s.night, 0.0);
    s.fogDensity = 0.00016;
    if (weather && weather.rain) {
      var grey = [0.55, 0.58, 0.62];
      s.zenith = lerp3(s.zenith, lerp3(grey, [0.05, 0.06, 0.08], s.night), 0.7);
      s.horizon = lerp3(s.horizon, lerp3(grey, [0.08, 0.09, 0.11], s.night), 0.7);
      s.fog = lerp3(s.fog, lerp3([0.62, 0.65, 0.68], [0.08, 0.09, 0.11], s.night), 0.75);
      s.sunI *= 0.3; s.hemiI *= 0.85; s.stars = 0;
      s.fogDensity += 0.00055;
      s.windows = Math.min(0.75, s.windows + 0.12 * (1 - s.night) + 0.1 * s.night);
    }
    if (weather && weather.fog) {
      s.fog = lerp3(s.fog, lerp3([0.80, 0.82, 0.83], [0.12, 0.13, 0.15], s.night), 0.6);
      s.fogDensity += 0.00032;
      s.sunI *= 0.6; s.stars = 0;
    }
    return s;
  }

  /** Saat metni (TR). */
  function clock(minutes) {
    var h = Math.floor(minutes / 60) % 24, m = Math.floor(minutes % 60);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  // Zaman akış hızları (simülasyon saniyesi / gerçek saniye).
  var SPEEDS = [
    { v: 0, label: 'Durdu' },
    { v: 1, label: 'Gerçek' },
    { v: 120, label: '×120' },
    { v: 600, label: '×600' },
    { v: 2400, label: '×2400' }
  ];

  return { sunPosition: sunPosition, sunVector: sunVector, localMinutes: localMinutes, atLocalMinutes: atLocalMinutes, state: state,
    clock: clock, SPEEDS: SPEEDS, smooth: smooth };
})();
`;
