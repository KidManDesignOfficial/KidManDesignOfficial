import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { BUILDING_BUILDER_JS } from '../src/city3d/buildingBuilder.ts';
import { parseCityData, newerCityData, type CityData } from '../src/city3d/cityData.ts';
import { DAY_NIGHT_JS } from '../src/city3d/dayNightCycle.ts';
import { DEM_TERRAIN_JS } from '../src/city3d/demTerrain.ts';
import { LANDSCAPE_BUILDER_JS } from '../src/city3d/landscapeBuilder.ts';
import { CITY3D_PAGE_JS, THREE_URL, city3dHtml } from '../src/city3d/mainScene.ts';
import { ROAD_BUILDER_JS } from '../src/city3d/roadAndSidewalkBuilder.ts';

const RAW = JSON.parse(readFileSync(new URL('../data/rize-sehir-3b.json', import.meta.url), 'utf8'));
const DATA = parseCityData(RAW) as CityData;

type Any = any;
const M: Any = new Function(
  DEM_TERRAIN_JS + BUILDING_BUILDER_JS + ROAD_BUILDER_JS + LANDSCAPE_BUILDER_JS + DAY_NIGHT_JS + '; return { DemTerrain, BuildingBuilder, RoadBuilder, LandscapeBuilder, DayNight };',
)();
const T: Any = M.DemTerrain.create(DATA.dem, DATA.size);
const BUILT: Any = M.BuildingBuilder.build(DATA, T);
const ROADS: Any = M.RoadBuilder.build(DATA, T);

function decode(arr: number[], start: number): [number, number][] {
  return M.BuildingBuilder.decode(arr, start);
}
function signedArea(r: [number, number][]) {
  let s = 0;
  for (let k = 0; k < r.length; k++) {
    const p = r[k], q = r[(k + 1) % r.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}
/** Üçgenin köşe sırasından çıkan normal ile saklanan normalin aynı yöne baktığını doğrular (arka yüz ayıklaması). */
function windingMismatches(buf: Any, sample = 1): number {
  let bad = 0;
  for (let t = 0; t < buf.pos.length / 9; t += sample) {
    const o = t * 9, p = buf.pos;
    const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2];
    const vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) continue;
    const d = (nx * buf.nor[o] + ny * buf.nor[o + 1] + nz * buf.nor[o + 2]) / l;
    if (d < 0.2) bad++;
  }
  return bad;
}

test('veri: gerçek OSM/DEM verisi, biçim ve bölge sınırları', () => {
  assert.ok(DATA, 'parseCityData veriyi kabul etmeli');
  assert.match(DATA.sources.osm, /OpenStreetMap/);
  assert.match(DATA.sources.dem, /Terrain Tiles/);
  assert.equal(DATA.b.length, DATA.stats.buildings);
  assert.ok(DATA.b.length > 2500, 'Rize Merkez binaları');
  assert.ok(DATA.r.length > 400);
  assert.equal(DATA.b.filter((b) => b[3] === 1).length, DATA.stats.levelsKnown);
  const hx = DATA.size[0] / 2 + 5, hy = DATA.size[1] / 2 + 5;
  const ids = new Set<number>();
  for (const b of DATA.b as number[][]) {
    assert.ok(!ids.has(b[0]), 'her OSM binası bir kez');
    ids.add(b[0]);
    const ring = decode(b, 4);
    assert.ok(ring.length >= 3);
    assert.ok(signedArea(ring) > 0, 'ayak izi saat yönü tersi');
    for (const [x, y] of ring) assert.ok(Math.abs(x) <= hx && Math.abs(y) <= hy);
    assert.ok(b[2] >= 1 && b[2] <= 60);
  }
  for (const r of DATA.r) assert.ok(r[0] >= 0 && r[0] < DATA.roadClasses.length);
  assert.ok(DATA.sea.length >= 1);
  for (const s of DATA.sea) assert.ok(signedArea(decode(s, 0)) < 0, 'deniz çokgeni saat yönünde (kıyı çizgisi kuralı: sağ taraf deniz)');
});

test('veri doğrulaması bozuk girdiyi reddeder ve en yeni kopyayı seçer', () => {
  assert.equal(parseCityData(null), null);
  assert.equal(parseCityData({ ...RAW, v: 2 }), null);
  assert.equal(parseCityData({ ...RAW, generated: 'dün' }), null);
  assert.equal(parseCityData({ ...RAW, dem: { ...RAW.dem, nx: RAW.dem.nx + 1 } }), null);
  assert.equal(parseCityData({ ...RAW, b: [] }), null);
  assert.equal(parseCityData({ ...RAW, b: [[1, 'apt', 0, 0, 0, 0, 10, 0, 0, 10]] }), null);
  assert.equal(parseCityData({ ...RAW, r: [[99, 0, 0, 0, 0, 0, 1, 1]] }), null);
  const newer = { ...DATA, generated: '2099-01-01' } as CityData;
  assert.equal(newerCityData(DATA, newer), newer);
  assert.equal(newerCityData(newer, DATA), newer);
  assert.equal(newerCityData(null, DATA), DATA);
});

test('arazi: deniz su altında, yamaçlar yükselir; at() ağ üçgenleriyle aynı', () => {
  // Kuzeydoğu köşesi Karadeniz, güney yamaçlar (Ziraat Tepesi yönü) yüksek.
  assert.ok(T.at(DATA.size[0] / 2 - 30, DATA.size[1] / 2 - 30) < 0);
  assert.ok(T.at(0, -DATA.size[1] / 2 + 100) > 40);
  for (let k = 0; k < 400; k++) {
    const i = (k * 37) % T.nx, j = (k * 53) % T.ny;
    assert.ok(Math.abs(T.at(T.xmin + i * T.cell, T.ymax - j * T.cell) - T.h[j * T.nx + i]) < 1e-3);
  }
  // Bir hücrenin içinde, iki üçgenin ortak kenarında süreklilik.
  const x = T.xmin + 50 * T.cell, y = T.ymax - 60 * T.cell;
  const a = T.at(x + T.cell * 0.5 - 1e-6, y - T.cell * 0.5), b = T.at(x + T.cell * 0.5 + 1e-6, y - T.cell * 0.5);
  assert.ok(Math.abs(a - b) < 1e-3);
  const mesh = M.DemTerrain.meshArrays(T, 0, 0, 10, 10);
  assert.equal(mesh.index.length, 10 * 10 * 6);
  for (let k = 0; k < mesh.nor.length; k += 3) assert.ok(Math.abs(Math.hypot(mesh.nor[k], mesh.nor[k + 1], mesh.nor[k + 2]) - 1) < 1e-4);
  const full = M.DemTerrain.meshArrays(T);
  assert.equal(full.pos.length, T.nx * T.ny * 3);
});

test('binalar: ayak izi birebir, hiçbiri havada değil, temel toprağa iner', () => {
  assert.equal(BUILT.list.length, DATA.b.length);
  const byId = new Map<number, Any>(BUILT.list.map((b: Any) => [b.id, b]));
  for (const rec of DATA.b as number[][]) {
    const info = byId.get(rec[0]);
    const ring = decode(rec, 4);
    for (const [x, y] of ring) assert.ok(info.base <= T.at(x, y) + 1e-6, 'zemin kat en düşük kota oturur');
    assert.ok(Math.abs(info.top - info.base - M.BuildingBuilder.heightOf(rec[2], rec[1])) < 1e-6);
  }
  // Duvar alt kenarları zeminin altında (bodrum/temel toprağa iner).
  let minRel = Infinity;
  for (let k = 0; k < BUILT.walls.pos.length; k += 3) {
    const rel = BUILT.walls.pos[k + 1] - T.at(BUILT.walls.pos[k], -BUILT.walls.pos[k + 2]);
    if (rel < minRel) minRel = rel;
  }
  assert.ok(minRel < -1);
  assert.ok(BUILT.domes.length >= 10, 'camilerde kubbe');
  assert.equal(windingMismatches(BUILT.walls, 3), 0, 'duvarlar dışa bakar');
  assert.equal(windingMismatches(BUILT.roofs), 0, 'çatılar yukarı bakar');
  for (const arr of [BUILT.walls.pos, BUILT.roofs.pos, BUILT.balconies.pos]) assert.ok(arr.every(Number.isFinite));
});

test('çatı planı: dikdörtgende kırma çatı, karmaşık izde piramit/düz, camide kubbe', () => {
  const B = M.BuildingBuilder;
  const a = 0.5, ca = Math.cos(a), sa = Math.sin(a);
  const rect = [[0, 0], [20, 0], [20, 10], [0, 10]].map(([x, y]) => [x * ca - y * sa, x * sa + y * ca]);
  const o = B.obb(rect);
  assert.ok(Math.abs(o.hl - 10) < 1e-6 && Math.abs(o.hw - 5) < 1e-6 && o.fill > 0.999);
  assert.equal(B.roofPlan(rect, 'apt', 5).type, 'hip');
  const L = [[0, 0], [30, 0], [30, 8], [8, 8], [8, 30], [0, 30]];
  assert.notEqual(B.roofPlan(L, 'apt', 5).type, 'hip');
  assert.equal(B.roofPlan(rect, 'mosque', 3).type, 'dome');
  assert.equal(B.heightOf(5, 'apt'), 16);
  const tris = B.earcut(L);
  assert.equal(tris.length, L.length - 2);
});

test('yollar: sınıfa göre genişlik, araziye oturur, köprü açıklığı', () => {
  const R = M.RoadBuilder;
  assert.equal(R.widthOf('residential', 0, false), 6);
  assert.equal(R.widthOf('residential', 0, true), 4.6);
  assert.ok(R.widthOf('trunk', 0, false) > R.widthOf('primary', 0, false));
  assert.ok(Math.abs(R.widthOf('primary', 4, false) - (4 * 3.3 + 0.6)) < 1e-9);
  // Taşıt yolu yüzeyi arazinin üstünde (köprüler hariç her köşe ≥ zemin + 10 cm).
  const P = ROADS.asphalt.pos;
  let below = 0;
  for (let k = 0; k < P.length; k += 3) if (P[k + 1] < T.at(P[k], -P[k + 2]) + 0.1 - 1e-6) below++;
  assert.equal(below, 0);
  // OSM'de dönüş yarıçapı yarı genişlikten küçük çok keskin köşelerde iç kenar katlanır; bu üçgenler arka yüz
  // olarak çizilmez (komşu üçgenler örter). Oran binde 2'nin altında kalmalı.
  assert.ok(windingMismatches(ROADS.asphalt) / (ROADS.asphalt.pos.length / 9) < 0.002, 'yol yüzeyi yukarı bakar');
  assert.equal(windingMismatches(ROADS.marks), 0);
  // Köprüler: uzun köprülerin (≥ 60 m; kavşak üst geçitleri) ortasında altından geçilebilir ≥ 5 m açıklık;
  // dere üstündeki kısa köprüler de zeminden yukarıda.
  const bridges = ROADS.info.filter((r: Any) => r.bridge);
  assert.ok(bridges.length > 0);
  for (const b of bridges) {
    let len = 0;
    for (let i = 1; i < b.pts.length; i++) len += Math.hypot(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][2] - b.pts[i - 1][2]);
    const mid = b.pts[b.pts.length >> 1], clear = mid[1] - T.at(mid[0], mid[2]);
    assert.ok(clear >= (len >= 60 ? 5 : 0.5), 'köprü açıklığı ' + clear.toFixed(1) + ' m (' + len.toFixed(0) + ' m)');
  }
  assert.ok(ROADS.lamps.length > 500);
});

test('kaldırımlar kavşakta kesilir, karşı yolun üstünden geçmez', () => {
  const data = {
    roadClasses: DATA.roadClasses,
    r: [
      [DATA.roadClasses.indexOf('residential'), 0, 0, 0, -600, 0, 600, 0],
      [DATA.roadClasses.indexOf('residential'), 0, 0, 0, 0, -600, 0, 600],
    ],
  };
  // Düz arazi.
  const flat = { at: () => 5 };
  // Kesişim düğümü iki yolda da bulunsun diye köşe ekle (OSM'de ortak düğüm).
  data.r[0] = [data.r[0][0], 0, 0, 0, -600, 0, 600, 0, 600, 0];
  data.r[1] = [data.r[1][0], 0, 0, 0, 0, -600, 0, 600, 0, 600];
  const res = M.RoadBuilder.build(data, flat);
  const reach = 3 + 1.6; // karşı yolun yarı genişliği + kaldırımı
  const P = res.paving.pos;
  for (let k = 0; k < P.length; k += 3) {
    const x = P[k], y = -P[k + 2];
    assert.ok(Math.abs(x) >= reach - 1e-6 || Math.abs(y) >= reach - 1e-6, 'kaldırım kavşak alanına girmez');
  }
  assert.ok(P.length > 0, 'kaldırım var');
  for (let k = 0; k < res.marks.pos.length; k += 3) {
    assert.ok(Math.hypot(res.marks.pos[k], res.marks.pos[k + 2]) > reach, 'şerit çizgisi kavşakta çizilmez');
  }
});

test('yeşil alan ve kıyı: ağaçlar bina/yol/denize düşmez, kayalar deniz tarafında', () => {
  const L = M.LandscapeBuilder;
  const occ = L.occupancy(DATA, T, ROADS.info);
  const trees = L.trees(DATA, T, occ, 0);
  assert.ok(trees.length > 2000);
  for (const t of trees) {
    assert.equal(occ.at(t[0], t[2]), 0);
    assert.ok(t[1] > 1);
  }
  // Ağaçlar her açılışta aynı yerde (belirlenimli).
  assert.deepEqual(L.trees(DATA, T, occ, 0).slice(0, 50), trees.slice(0, 50));
  const tea = L.teaBushes(DATA, T, occ);
  assert.ok(tea.length > 100, 'OSM çay bahçelerinde çay sıraları');
  const edges = L.coastEdges(DATA, T);
  assert.ok(edges.length > 10);
  const rocks = L.rocks(edges);
  let inSea = 0;
  for (const r of rocks) if (occ.at(r[0], r[2]) === 4 || T.at(r[0], r[2]) < 0.6) inSea++;
  assert.ok(inSea / rocks.length > 0.8, 'tahkimat kayaları denizde/kıyıda');
});

test('gece-gündüz: Rize için gerçek gün doğumu/batımı ve ışık durumu', () => {
  const D = M.DayNight;
  const riseSet = (iso: string) => {
    const base = Date.parse(iso + 'T00:00:00+03:00');
    let rise = -1, set = -1, prev = -90, max = -90;
    for (let m = 0; m < 1440; m++) {
      const p = D.sunPosition(base + m * 60000, DATA.origin[0], DATA.origin[1]);
      if (prev < -0.833 && p.alt >= -0.833) rise = m;
      if (prev >= -0.833 && p.alt < -0.833) set = m;
      prev = p.alt;
      max = Math.max(max, p.alt);
    }
    return { rise, set, max };
  };
  const june = riseSet('2026-06-21'), dec = riseSet('2026-12-21');
  // Rize: 21 Haziran ≈ 04:46–19:54, 21 Aralık ≈ 07:40–16:53 (TSİ); öğle yüksekliği 90 − 41 ± 23,44.
  assert.ok(Math.abs(june.rise - (4 * 60 + 46)) <= 4 && Math.abs(june.set - (19 * 60 + 54)) <= 4);
  assert.ok(Math.abs(dec.rise - (7 * 60 + 40)) <= 4 && Math.abs(dec.set - (16 * 60 + 53)) <= 4);
  assert.ok(Math.abs(june.max - 72.4) < 0.6 && Math.abs(dec.max - 25.5) < 0.6);
  const night = D.state(-20, 22 * 60, {}), day = D.state(40, 12 * 60, {});
  assert.equal(night.lamps, 1);
  assert.equal(day.lamps, 0);
  assert.ok(night.night > 0.99 && day.night < 0.01);
  assert.ok(night.windows > 0.5 && day.windows === 0);
  assert.ok(D.state(40, 720, { rain: true }).sunI < day.sunI * 0.5);
  assert.ok(D.state(40, 720, { fog: true }).fogDensity >= day.fogDensity * 2.5);
  assert.equal(D.clock(7 * 60 + 5), '07:05');
  const ms = Date.parse('2026-12-06T10:00:00Z');
  assert.equal(Math.round(D.localMinutes(D.atLocalMinutes(ms, 19 * 60 + 30))), 19 * 60 + 30);
  const v = D.sunVector({ alt: 0, az: 90 });
  assert.ok(Math.abs(v[0] - 1) < 1e-9 && Math.abs(v[1]) < 1e-9, 'doğu = +X');
});

test('sayfa: gömülebilir, sabit three.js sürümü, atıflar ve kaçış', () => {
  for (const js of [DEM_TERRAIN_JS, BUILDING_BUILDER_JS, ROAD_BUILDER_JS, LANDSCAPE_BUILDER_JS, DAY_NIGHT_JS, CITY3D_PAGE_JS]) {
    assert.ok(!js.includes('`') && !js.includes('${'), 'metin şablonu içermez');
    assert.doesNotThrow(() => new Function(js));
  }
  assert.match(THREE_URL, /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@\d+\.\d+\.\d+\/build\/three\.module\.js$/);
  const evil = { ...DATA, generated: '2026-01-01', stats: { ...DATA.stats, note: '</script><script>alert(1)</script>' } };
  const html = city3dHtml({ data: evil });
  assert.ok(!html.includes('</script><script>alert'), '< kaçışlı');
  assert.ok(html.includes('© OpenStreetMap katkıda bulunanlar'));
  assert.ok(html.includes('AWS Terrain Tiles'));
  assert.ok(html.includes('window.city3dCmd'));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  for (const s of scripts) assert.doesNotThrow(() => new Function(s));
});
