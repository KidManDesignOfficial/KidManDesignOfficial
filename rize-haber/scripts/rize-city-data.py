#!/usr/bin/env python3
"""
Rize Merkez 3B şehir verisini üretir: `data/rize-sehir-3b.json` (Keşfet → 3B Rize).

Kaynaklar (hiçbir bina, yol veya kıyı çizgisi uydurulmaz):
- OpenStreetMap (ODbL): binalar (`building=*` ayak izleri birebir), yollar (`highway=*`), kıyı çizgisi
  (`natural=coastline`), park/yeşil alanlar, otobüs durağı, lamba, sinyal ve yaya geçidi noktaları.
  Önce Overpass API denenir; ulaşılamazsa aynı veri resmî OSM API'sinden (`/api/0.6/map`) parça parça alınır.
- AWS Terrain Tiles (Terrarium PNG, Mapzen/Tilezen derlemesi; SRTM vb.): arazi yükseklik ızgarası.

Ham yanıtlar `.cache/rize-sehir/` altında saklanır (yeniden işlemek için tekrar indirilmez; Overpass ve
OSM API sunucuları yorulmaz). Yenilemek için: `python3 scripts/rize-city-data.py --refresh`.

Çıktı biçimi (yerel koordinatlar: başlangıç = bölgenin ortası, x doğu, y kuzey, desimetre tamsayı):
  v, generated, origin [lat, lon], bbox [güney, batı, kuzey, doğu], size [genişlik, yükseklik] (m), sources
  dem: {nx, ny, cell, data}  -- data: base64, int16 LE, desimetre; satır 0 = kuzey kenarı, sütun 0 = batı
  b:   [osmId, tür, katSayısı, katBilinen(0/1), x0, y0, dx1, dy1, ...]   -- bina ayak izi (saat yönü tersi)
  r:   [sınıf, şerit(0=etiket yok), tekYön(1/-1/0), köprüKatmanı, x0, y0, dx1, dy1, ...]   -- yol ekseni
  sea: [[x0, y0, dx1, dy1, ...], ...]   -- deniz çokgenleri (kıyı çizgisinden, bölgeye kırpılmış)
  a:   [tür, x0, y0, dx1, dy1, ...]     -- alanlar (park, çim, çay bahçesi, okul bahçesi, otopark, meydan)
  p:   [tür, x, y]                      -- noktalar (durak, lamba, sinyal, yaya geçidi, bank, ağaç)
Kat sayısı OSM'de yoksa tür + ayak izi alanından belirlenimli olarak tahmin edilir (katBilinen = 0).
"""
from __future__ import annotations

import base64
import json
import math
import os
import struct
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zlib
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'rize-sehir-3b.json')
CACHE = os.path.join(ROOT, '.cache', 'rize-sehir')

# Rize Merkez: batıda Rize Kalesi, doğuda Çarşı/Pazar Cd., kuzeyde Karadeniz ve sahil yolu (D010),
# güneyde Ziraat Tepesi (çay bahçesi) yamaçları.
SOUTH, WEST, NORTH, EAST = 41.0130, 40.5030, 41.0340, 40.5350
LAT0, LON0 = (SOUTH + NORTH) / 2, (WEST + EAST) / 2
DEM_ZOOM = 15
DEM_CELL = 10.0  # m

UA = 'rize-haber-city-data/1.0 (one-off data build)'
OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
OSM_API = 'https://api.openstreetmap.org/api/0.6/map'

# ---------------------------------------------------------------- projeksiyon
_phi = math.radians(LAT0)
M_PER_DEG_LAT = 111132.954 - 559.822 * math.cos(2 * _phi) + 1.175 * math.cos(4 * _phi)
M_PER_DEG_LON = 111412.84 * math.cos(_phi) - 93.5 * math.cos(3 * _phi)


def project(lat: float, lon: float) -> tuple[float, float]:
    return (lon - LON0) * M_PER_DEG_LON, (lat - LAT0) * M_PER_DEG_LAT


XMIN, YMIN = project(SOUTH, WEST)
XMAX, YMAX = project(NORTH, EAST)

# ---------------------------------------------------------------- indirme


def http(url: str, data: bytes | None = None, timeout: int = 180) -> bytes:
    req = urllib.request.Request(url, data=data, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def cached(name: str, fetch, refresh: bool) -> bytes:
    path = os.path.join(CACHE, name)
    if not refresh and os.path.exists(path):
        with open(path, 'rb') as f:
            return f.read()
    body = fetch()
    os.makedirs(CACHE, exist_ok=True)
    with open(path, 'wb') as f:
        f.write(body)
    return body


OVERPASS_QUERY = f"""[out:json][timeout:120][bbox:{SOUTH},{WEST},{NORTH},{EAST}];
(way[building];way[highway];way[natural];way[landuse];way[leisure];way[amenity];way[man_made];
 relation[type=multipolygon];
 node[highway~"^(street_lamp|traffic_signals|crossing|bus_stop)$"];node[natural=tree];node[amenity=bench];);
(._;>;);out body;"""


class Osm:
    def __init__(self) -> None:
        self.nodes: dict[int, tuple[float, float, dict]] = {}
        self.ways: dict[int, tuple[list[int], dict]] = {}
        self.rels: dict[int, tuple[list[tuple[str, int, str]], dict]] = {}

    def add_xml(self, body: bytes) -> None:
        for e in ET.fromstring(body):
            tags = {t.get('k'): t.get('v') for t in e.findall('tag')}
            i = int(e.get('id', '0'))
            if e.tag == 'node':
                self.nodes[i] = (float(e.get('lat')), float(e.get('lon')), tags)
            elif e.tag == 'way':
                self.ways[i] = ([int(n.get('ref')) for n in e.findall('nd')], tags)
            elif e.tag == 'relation':
                self.rels[i] = ([(m.get('type'), int(m.get('ref')), m.get('role') or '') for m in e.findall('member')], tags)

    def add_json(self, body: bytes) -> None:
        for e in json.loads(body)['elements']:
            tags = e.get('tags', {})
            if e['type'] == 'node':
                self.nodes[e['id']] = (e['lat'], e['lon'], tags)
            elif e['type'] == 'way':
                self.ways[e['id']] = (e['nodes'], tags)
            elif e['type'] == 'relation':
                self.rels[e['id']] = ([(m['type'], m['ref'], m.get('role', '')) for m in e['members']], tags)


def fetch_osm(refresh: bool) -> Osm:
    osm = Osm()
    if not refresh and os.path.exists(os.path.join(CACHE, 'overpass.json')):
        osm.add_json(cached('overpass.json', lambda: b'', False))
        return osm
    if refresh or not os.path.exists(os.path.join(CACHE, 'osmapi-0.osm')):
        for url in OVERPASS:
            try:
                body = http(url, urllib.parse.urlencode({'data': OVERPASS_QUERY}).encode())
                json.loads(body)
                os.makedirs(CACHE, exist_ok=True)
                with open(os.path.join(CACHE, 'overpass.json'), 'wb') as f:
                    f.write(body)
                osm.add_json(body)
                print(f'OSM: Overpass ({url})')
                return osm
            except Exception as err:  # noqa: BLE001 — bir sonraki kaynağa geçilir
                print(f'Overpass ulaşılamadı ({url}): {err}', file=sys.stderr)
    # Yedek: resmî OSM API, 3×3 parça (her çağrı 50.000 düğüm sınırının altında kalır).
    n = 3
    for k in range(n * n):
        r, c = divmod(k, n)
        s = SOUTH + (NORTH - SOUTH) * r / n
        w = WEST + (EAST - WEST) * c / n
        box = f'{w:.5f},{s:.5f},{w + (EAST - WEST) / n:.5f},{s + (NORTH - SOUTH) / n:.5f}'

        def get(box: str = box) -> bytes:
            time.sleep(1)
            return http(f'{OSM_API}?bbox={box}')

        osm.add_xml(cached(f'osmapi-{k}.osm', get, refresh))
    print('OSM: resmî OSM API (/map, 9 parça)')
    return osm


# ---------------------------------------------------------------- PNG (Terrarium) çözücü


def decode_png_rgb(data: bytes) -> tuple[int, int, bytes]:
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    i, idat, w = 8, b'', 0
    while i < len(data):
        n = struct.unpack('>I', data[i:i + 4])[0]
        t = data[i + 4:i + 8]
        if t == b'IHDR':
            w, h, depth, ctype, _, _, inter = struct.unpack('>IIBBBBB', data[i + 8:i + 21])
            assert depth == 8 and ctype in (2, 6) and inter == 0, 'desteklenmeyen PNG'
            bpp = 3 if ctype == 2 else 4
        elif t == b'IDAT':
            idat += data[i + 8:i + 8 + n]
        i += 12 + n
    raw = zlib.decompress(idat)
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        f = raw[p]
        line = bytearray(raw[p + 1:p + 1 + stride])
        p += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + ((a + b) >> 1)) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    if bpp == 4:
        out = bytearray(b for k in range(0, len(out), 4) for b in out[k:k + 3])
    return w, h, bytes(out)


def tile_xy(lat: float, lon: float, z: int) -> tuple[float, float]:
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def build_dem(refresh: bool):
    x0, y0 = tile_xy(NORTH, WEST, DEM_ZOOM)
    x1, y1 = tile_xy(SOUTH, EAST, DEM_ZOOM)
    tiles = {}
    for tx in range(int(x0 - 0.01), int(x1 + 0.01) + 1):  # kenarda çift doğrusal örnek için pay
        for ty in range(int(y0 - 0.01), int(y1 + 0.01) + 1):
            url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{DEM_ZOOM}/{tx}/{ty}.png'
            body = cached(f'terrarium-{DEM_ZOOM}-{tx}-{ty}.png', lambda url=url: http(url), refresh)
            w, h, px = decode_png_rgb(body)
            tiles[(tx, ty)] = px

    def elev_px(gx: int, gy: int) -> float:
        tx, ty = gx // 256, gy // 256
        px = tiles[(tx, ty)]
        k = ((gy % 256) * 256 + gx % 256) * 3
        return px[k] * 256 + px[k + 1] + px[k + 2] / 256 - 32768

    def elev(lat: float, lon: float) -> float:
        fx, fy = tile_xy(lat, lon, DEM_ZOOM)
        fx, fy = fx * 256 - 0.5, fy * 256 - 0.5
        ix, iy = int(math.floor(fx)), int(math.floor(fy))
        ax, ay = fx - ix, fy - iy
        return ((elev_px(ix, iy) * (1 - ax) + elev_px(ix + 1, iy) * ax) * (1 - ay)
                + (elev_px(ix, iy + 1) * (1 - ax) + elev_px(ix + 1, iy + 1) * ax) * ay)

    nx = int(math.ceil((XMAX - XMIN) / DEM_CELL)) + 1
    ny = int(math.ceil((YMAX - YMIN) / DEM_CELL)) + 1
    grid = []
    for j in range(ny):
        y = YMAX - j * DEM_CELL
        lat = LAT0 + y / M_PER_DEG_LAT
        row = []
        for i in range(nx):
            x = XMIN + i * DEM_CELL
            row.append(elev(lat, LON0 + x / M_PER_DEG_LON))
        grid.append(row)
    return nx, ny, grid


# ---------------------------------------------------------------- geometri yardımcıları


def area2(ring) -> float:
    s = 0.0
    for k in range(len(ring)):
        x0, y0 = ring[k]
        x1, y1 = ring[(k + 1) % len(ring)]
        s += x0 * y1 - x1 * y0
    return s / 2


def clean_ring(pts):
    """Kapanış tekrarını, çift noktaları ve 5 cm'den az sapan ara noktaları atar; saat yönü tersine çevirir."""
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    out = []
    for p in pts:
        if not out or math.dist(out[-1], p) > 0.05:
            out.append(p)
    if len(out) > 1 and math.dist(out[0], out[-1]) <= 0.05:
        out.pop()
    changed = True
    while changed and len(out) > 3:
        changed = False
        for k in range(len(out)):
            a, b, c = out[k - 1], out[k], out[(k + 1) % len(out)]
            ab = math.dist(a, c)
            if ab < 1e-6:
                continue
            d = abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / ab
            if d < 0.05:
                out.pop(k)
                changed = True
                break
    if len(out) >= 3 and area2(out) < 0:
        out.reverse()
    return out


def clip_polygon(ring, xmin, ymin, xmax, ymax):
    """Sutherland–Hodgman: çokgeni dikdörtgene kırpar."""
    def clip(pts, inside, cut):
        out = []
        for k in range(len(pts)):
            p, q = pts[k - 1], pts[k]
            if inside(q):
                if not inside(p):
                    out.append(cut(p, q))
                out.append(q)
            elif inside(p):
                out.append(cut(p, q))
        return out

    def at_x(xc):
        return lambda p, q: (xc, p[1] + (q[1] - p[1]) * (xc - p[0]) / (q[0] - p[0]))

    def at_y(yc):
        return lambda p, q: (p[0] + (q[0] - p[0]) * (yc - p[1]) / (q[1] - p[1]), yc)

    pts = ring
    for inside, cut in ((lambda p: p[0] >= xmin, at_x(xmin)), (lambda p: p[0] <= xmax, at_x(xmax)),
                        (lambda p: p[1] >= ymin, at_y(ymin)), (lambda p: p[1] <= ymax, at_y(ymax))):
        pts = clip(pts, inside, cut)
        if not pts:
            return []
    return pts


def clip_polyline(pts, xmin, ymin, xmax, ymax):
    """Çizgiyi dikdörtgene kırpar (Liang–Barsky); dışarı çıkıp giren çizgi parçalara bölünür."""
    parts, cur = [], []
    for k in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[k], pts[k + 1]
        dx, dy = x1 - x0, y1 - y0
        t0, t1, ok = 0.0, 1.0, True
        for p, q in ((-dx, x0 - xmin), (dx, xmax - x0), (-dy, y0 - ymin), (dy, ymax - y0)):
            if p == 0:
                if q < 0:
                    ok = False
                    break
            else:
                t = q / p
                if p < 0:
                    t0 = max(t0, t)
                else:
                    t1 = min(t1, t)
        if not ok or t0 > t1:
            if len(cur) > 1:
                parts.append(cur)
            cur = []
            continue
        a = (x0 + dx * t0, y0 + dy * t0)
        b = (x0 + dx * t1, y0 + dy * t1)
        if not cur:
            cur = [a]
        elif math.dist(cur[-1], a) > 1e-6:
            if len(cur) > 1:
                parts.append(cur)
            cur = [a]
        cur.append(b)
        if t1 < 1:
            parts.append(cur)
            cur = []
    if len(cur) > 1:
        parts.append(cur)
    return parts


def point_in(ring, x, y) -> bool:
    inside = False
    for k in range(len(ring)):
        x0, y0 = ring[k - 1]
        x1, y1 = ring[k]
        if (y0 > y) != (y1 > y) and x < x0 + (x1 - x0) * (y - y0) / (y1 - y0):
            inside = not inside
    return inside


def encode(pts) -> list[int]:
    """İlk nokta mutlak, sonrakiler bir öncekine göre fark (desimetre)."""
    out, px, py = [], 0, 0
    for k, (x, y) in enumerate(pts):
        ix, iy = round(x * 10), round(y * 10)
        if k == 0:
            out += [ix, iy]
        else:
            out += [ix - px, iy - py]
        px, py = ix, iy
    return out


# ---------------------------------------------------------------- deniz (kıyı çizgisinden)


def sea_polygons(osm: Osm, ways_pts):
    """OSM kıyı çizgisi kuralı: çizginin solu kara, sağı deniz. Zincirler bölgeye kırpılır ve bölge kenarı
    boyunca saat yönünde yürünerek deniz çokgenleri kapatılır."""
    chains = []
    segs = [list(osm.ways[w][0]) for w in osm.ways if osm.ways[w][1].get('natural') == 'coastline']
    # Uç uca ekleyerek zincir kur.
    while segs:
        ch = segs.pop()
        grown = True
        while grown:
            grown = False
            for s in segs:
                if s[0] == ch[-1]:
                    ch += s[1:]
                elif s[-1] == ch[0]:
                    ch = s[:-1] + ch
                else:
                    continue
                segs.remove(s)
                grown = True
                break
        chains.append(ch)
    pieces = []
    for ch in chains:
        pts = [project(*osm.nodes[n][:2]) for n in ch if n in osm.nodes]
        if ch[0] == ch[-1] and all(XMIN < x < XMAX and YMIN < y < YMAX for x, y in pts):
            # Bölgenin içinde kapalı ada: denizin içindeki kara; şimdilik kara olarak deniz çokgenlerinden çıkarılmaz.
            continue
        pieces += clip_polyline(pts, XMIN, YMIN, XMAX, YMAX)
    if not pieces:
        return []

    W, H = XMAX - XMIN, YMAX - YMIN

    def perim(p) -> float:
        """Bölge kenarında saat yönünde konum: batı kenarı (aşağıdan yukarı), kuzey, doğu, güney."""
        x, y = p
        e = 1e-3
        if abs(x - XMIN) < e:
            return y - YMIN
        if abs(y - YMAX) < e:
            return H + (x - XMIN)
        if abs(x - XMAX) < e:
            return H + W + (YMAX - y)
        return 2 * H + W + (XMAX - x)

    corners = [(H, (XMIN, YMAX)), (H + W, (XMAX, YMAX)), (2 * H + W, (XMAX, YMIN)), (2 * H + 2 * W, (XMIN, YMIN))]
    total = 2 * (W + H)
    open_pieces = [p for p in pieces if math.dist(p[0], p[-1]) > 1e-6]
    starts = sorted(((perim(p[0]), k) for k, p in enumerate(open_pieces)))
    used, polys = set(), []
    for _, k0 in starts:
        if k0 in used:
            continue
        ring, k = [], k0
        while k not in used:
            used.add(k)
            ring += open_pieces[k]
            t_end = perim(open_pieces[k][-1])
            # Saat yönünde ilerleyip ilk giriş noktasını bul.
            best, best_d = None, None
            for t_s, j in starts:
                d = (t_s - t_end) % total
                if best_d is None or d < best_d:
                    best, best_d = j, d
            for t_c, c in sorted(corners, key=lambda tc: (tc[0] - t_end) % total):
                if 0 < (t_c - t_end) % total < best_d:
                    ring.append(c)
            k = best
        if len(ring) >= 3:
            polys.append(ring)
    return polys


# ---------------------------------------------------------------- sınıflandırma

ROAD_CLASSES = ['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary',
                'tertiary_link', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian', 'footway',
                'path', 'steps', 'track', 'cycleway']

AREA_KINDS = {
    ('leisure', 'park'): 'park', ('leisure', 'garden'): 'park', ('landuse', 'grass'): 'grass',
    ('landuse', 'meadow'): 'grass', ('landuse', 'village_green'): 'grass', ('landuse', 'recreation_ground'): 'grass',
    ('landuse', 'forest'): 'wood', ('natural', 'wood'): 'wood', ('natural', 'scrub'): 'wood',
    ('landuse', 'orchard'): 'orchard', ('landuse', 'farmland'): 'orchard', ('leisure', 'pitch'): 'pitch',
    ('leisure', 'playground'): 'playground', ('amenity', 'school'): 'school', ('amenity', 'hospital'): 'school',
    ('amenity', 'parking'): 'parking', ('amenity', 'place_of_worship'): 'plaza', ('landuse', 'religious'): 'plaza',
    ('highway', 'pedestrian'): 'plaza', ('place', 'square'): 'plaza', ('natural', 'beach'): 'beach',
    ('natural', 'sand'): 'beach', ('landuse', 'construction'): 'bare', ('landuse', 'brownfield'): 'bare',
    ('man_made', 'pier'): 'pier', ('man_made', 'breakwater'): 'breakwater',
}
AREA_ORDER = ['bare', 'school', 'parking', 'grass', 'park', 'wood', 'orchard', 'pitch', 'playground', 'plaza', 'beach',
              'pier', 'breakwater', 'tea']


def area_kind(tags: dict) -> str | None:
    if tags.get('crop') == 'tea' or tags.get('trees') == 'tea_plants':
        return 'tea'
    if tags.get('highway') == 'pedestrian' and tags.get('area') != 'yes':
        return None
    for (k, v), kind in AREA_KINDS.items():
        if tags.get(k) == v:
            return kind
    return None


def stable_hash(i: int) -> float:
    x = (i * 2654435761) & 0xFFFFFFFF
    x ^= x >> 15
    x = (x * 2246822519) & 0xFFFFFFFF
    x ^= x >> 13
    return x / 0xFFFFFFFF


def estimate_levels(osm_id: int, kind: str, area: float) -> int:
    """OSM'de kat sayısı yoksa: tür + ayak izi alanından belirlenimli tahmin (Rize Merkez yapı stoğuna göre).
    Aynı bina her üretimde aynı sonucu alır (OSM kimliğinden türetilen ±1 kat değişkenlik)."""
    if kind in ('house', 'detached', 'bungalow', 'semidetached_house', 'cabin', 'hut', 'shed', 'garage', 'garages'):
        return 2 if kind in ('house', 'detached', 'semidetached_house') else 1
    if kind in ('roof', 'construction', 'kiosk'):
        return 1
    if kind == 'mosque':
        return 3
    if kind in ('school', 'public', 'civic', 'government', 'university'):
        return 4
    if kind == 'hospital':
        return 6
    if kind in ('commercial', 'retail', 'hotel', 'office'):
        return 5
    j = stable_hash(osm_id)
    if kind == 'apartments' or kind == 'residential':
        base = 4 if area < 120 else 5 if area < 220 else 6 if area < 400 else 7
    else:
        base = 1 if area < 35 else 2 if area < 70 else 3 if area < 130 else 5 if area < 300 else 6 if area < 700 else 4
    if base >= 3:
        base += -1 if j < 0.25 else 1 if j > 0.8 else 0
    return max(1, base)


KIND_CODES = {'apartments': 'apt', 'residential': 'apt', 'house': 'house', 'detached': 'house',
              'semidetached_house': 'house', 'mosque': 'mosque', 'school': 'school', 'hospital': 'public',
              'public': 'public', 'civic': 'public', 'government': 'public', 'commercial': 'shop', 'retail': 'shop',
              'hotel': 'shop', 'office': 'shop', 'roof': 'roof', 'construction': 'construction'}


def ring_of(osm: Osm, refs):
    pts = [project(*osm.nodes[n][:2]) for n in refs if n in osm.nodes]
    return pts if len(pts) == len(refs) else None


def assemble_outer(osm: Osm, members):
    """Çoklu çokgen ilişkisinin dış halkalarını uç uca ekleyerek kurar."""
    segs = [list(osm.ways[r][0]) for t, r, role in members if t == 'way' and role in ('outer', '') and r in osm.ways]
    rings = []
    while segs:
        ch = segs.pop()
        grown = True
        while ch[0] != ch[-1] and grown:
            grown = False
            for s in segs:
                if s[0] == ch[-1]:
                    ch += s[1:]
                elif s[-1] == ch[-1]:
                    ch += s[::-1][1:]
                elif s[-1] == ch[0]:
                    ch = s[:-1] + ch
                elif s[0] == ch[0]:
                    ch = s[::-1][:-1] + ch
                else:
                    continue
                segs.remove(s)
                grown = True
                break
        if ch[0] == ch[-1]:
            rings.append(ch)
    return rings


def main() -> None:
    refresh = '--refresh' in sys.argv
    osm = fetch_osm(refresh)
    nx, ny, grid = build_dem(refresh)

    # --- Deniz
    sea = sea_polygons(osm, None)

    # --- DEM düzeltmesi: deniz hücreleri su altında, kara hücreleri su üstünde kalır (SRTM kıyıyı ve
    #     sonradan doldurulan sahil dolgusunu doğru göstermez; kıyı çizgisi OSM'den alınır).
    sea_area = sum(abs(area2(r)) for r in sea)
    for j in range(ny):
        y = YMAX - j * DEM_CELL
        for i in range(nx):
            x = XMIN + i * DEM_CELL
            in_sea = any(point_in(r, x, y) for r in sea)
            h = grid[j][i]
            grid[j][i] = min(h, -3.0) if in_sea else max(h, 0.6)
    # Hafif yumuşatma (SRTM basamaklarını giderir; deniz/kara ayrımını korur).
    sm = [row[:] for row in grid]
    for j in range(1, ny - 1):
        for i in range(1, nx - 1):
            if grid[j][i] <= 0:
                continue
            acc = wsum = 0.0
            for dj in (-1, 0, 1):
                for di in (-1, 0, 1):
                    v = grid[j + dj][i + di]
                    if v <= 0:
                        continue
                    w = 4 if di == dj == 0 else 2 if di == 0 or dj == 0 else 1
                    acc += v * w
                    wsum += w
            sm[j][i] = max(0.6, acc / wsum)
    grid = sm
    dem_bytes = b''.join(struct.pack('<h', max(-32768, min(32767, round(h * 10)))) for row in grid for h in row)

    # --- Binalar
    buildings = []
    known = 0
    for wid, (refs, tags) in osm.ways.items():
        b = tags.get('building')
        if not b or b == 'no' or refs[0] != refs[-1]:
            continue
        pts = ring_of(osm, refs)
        if not pts:
            continue
        ring = clean_ring(pts)
        if len(ring) < 3:
            continue
        cx = sum(p[0] for p in ring) / len(ring)
        cy = sum(p[1] for p in ring) / len(ring)
        if not (XMIN < cx < XMAX and YMIN < cy < YMAX):
            continue
        if any(not (XMIN - 5 < x < XMAX + 5 and YMIN - 5 < y < YMAX + 5) for x, y in ring):
            continue
        area = area2(ring)
        lv = None
        if tags.get('height'):
            try:
                lv = max(1, round(float(tags['height'].replace('m', '').strip()) / 3.2))
            except ValueError:
                lv = None
        if lv is None and tags.get('building:levels'):
            try:
                lv = max(1, round(float(tags['building:levels'].replace(',', '.'))))
            except ValueError:
                lv = None
        kb = 1 if lv is not None else 0
        known += kb
        if tags.get('amenity') == 'place_of_worship' and tags.get('religion') == 'muslim':
            b = 'mosque'
        if lv is None:
            lv = estimate_levels(wid, b, area)
        buildings.append([wid, KIND_CODES.get(b, 'yes'), lv, kb] + encode(ring))

    # --- Yollar
    roads = []
    for wid, (refs, tags) in osm.ways.items():
        hw = tags.get('highway')
        if hw not in ROAD_CLASSES:
            continue
        if tags.get('area') == 'yes':
            continue
        if tags.get('tunnel') in ('yes', 'building_passage', 'culvert') or tags.get('covered') == 'yes':
            continue
        try:
            layer = int(tags.get('layer', '0'))
        except ValueError:
            layer = 0
        if layer < 0:
            continue
        pts = ring_of(osm, refs)
        if not pts:
            continue
        lanes = 0
        try:
            lanes = int(tags.get('lanes', '0'))
        except ValueError:
            pass
        ow = tags.get('oneway')
        oneway = 1 if ow in ('yes', '1', 'true') or (hw in ('trunk', 'trunk_link', 'primary_link') and ow != 'no' and
                                                     hw != 'trunk') else -1 if ow == '-1' else 0
        if hw == 'trunk' and ow is None:
            oneway = 0
        # OSM: dönel kavşak (junction=roundabout/circular) etiketsiz de tek yöndür; çizgi yönü akış yönüdür.
        if tags.get('junction') in ('roundabout', 'circular') and ow not in ('no', '-1'):
            oneway = 1
        bridge = max(1, layer) if tags.get('bridge') and tags.get('bridge') != 'no' else 0
        for part in clip_polyline(pts, XMIN, YMIN, XMAX, YMAX):
            if len(part) >= 2:
                roads.append([ROAD_CLASSES.index(hw), lanes, oneway, bridge] + encode(part))

    # --- Alanlar
    areas = []

    def add_area(kind, ring):
        ring = clean_ring(ring)
        if len(ring) < 3:
            return
        ring = clip_polygon(ring, XMIN, YMIN, XMAX, YMAX)
        if len(ring) >= 3 and abs(area2(ring)) > 4:
            areas.append([AREA_ORDER.index(kind)] + encode(ring))

    for wid, (refs, tags) in osm.ways.items():
        if refs[0] != refs[-1] or tags.get('building'):
            continue
        kind = area_kind(tags)
        if kind is None and tags.get('highway') == 'pedestrian' and tags.get('area') == 'yes':
            kind = 'plaza'
        if kind:
            pts = ring_of(osm, refs)
            if pts:
                add_area(kind, pts)
    # Mendirek ve iskeleler çoğunlukla çizgi olarak çizilir: 6 m genişlikte şerit olarak eklenir.
    for wid, (refs, tags) in osm.ways.items():
        if tags.get('man_made') in ('breakwater', 'groyne', 'pier') and refs[0] != refs[-1]:
            pts = ring_of(osm, refs)
            if pts:
                for part in clip_polyline(pts, XMIN, YMIN, XMAX, YMAX):
                    areas.append([AREA_ORDER.index('breakwater' if tags['man_made'] != 'pier' else 'pier'), -1] + encode(part))
    for rid, (members, tags) in osm.rels.items():
        if tags.get('type') != 'multipolygon' or tags.get('building'):
            continue
        kind = area_kind(tags)
        if not kind:
            continue
        for refs in assemble_outer(osm, members):
            pts = ring_of(osm, refs)
            if pts:
                add_area(kind, pts)
    areas.sort(key=lambda a: a[0])

    # --- Noktalar
    pts_out = []
    kinds = {'street_lamp': 'lamp', 'traffic_signals': 'signal', 'crossing': 'crossing', 'bus_stop': 'bus'}
    for nid, (lat, lon, tags) in osm.nodes.items():
        kind = kinds.get(tags.get('highway', '')) or ('tree' if tags.get('natural') == 'tree' else
                                                     'bench' if tags.get('amenity') == 'bench' else None)
        if not kind:
            continue
        x, y = project(lat, lon)
        if XMIN < x < XMAX and YMIN < y < YMAX:
            pts_out.append([kind, round(x * 10), round(y * 10)])
    pts_out.sort()

    buildings.sort(key=lambda b: b[0])
    roads.sort(key=lambda r: (r[0], r[4], r[5]))
    out = {
        'v': 1,
        'generated': date.today().isoformat(),
        'origin': [round(LAT0, 6), round(LON0, 6)],
        'bbox': [SOUTH, WEST, NORTH, EAST],
        'size': [round(XMAX - XMIN, 1), round(YMAX - YMIN, 1)],
        'sources': {
            'osm': '© OpenStreetMap katkıda bulunanlar (ODbL)',
            'dem': 'AWS Terrain Tiles (Terrarium; Mapzen/Tilezen, SRTM ve diğerleri)',
        },
        'stats': {'buildings': len(buildings), 'levelsKnown': known, 'roads': len(roads), 'areas': len(areas),
                  'seaArea': round(sea_area)},
        'roadClasses': ROAD_CLASSES,
        'areaKinds': AREA_ORDER,
        'dem': {'nx': nx, 'ny': ny, 'cell': DEM_CELL, 'data': base64.b64encode(dem_bytes).decode()},
        'b': buildings,
        'r': roads,
        'sea': [encode(r) for r in sea],
        'a': areas,
        'p': pts_out,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    hmin = min(min(r) for r in grid)
    hmax = max(max(r) for r in grid)
    print(f'{OUT}: {os.path.getsize(OUT) // 1024} KB · {len(buildings)} bina ({known} kat bilgili) · '
          f'{len(roads)} yol · {len(sea)} deniz çokgeni ({sea_area / 1e6:.2f} km²) · {len(areas)} alan · '
          f'{len(pts_out)} nokta · DEM {nx}×{ny} ({hmin:.0f}…{hmax:.0f} m)')


if __name__ == '__main__':
    main()
