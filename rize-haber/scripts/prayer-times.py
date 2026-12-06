#!/usr/bin/env python3
"""
Rize'nin namaz vakitlerini (Diyanet İşleri Başkanlığı'nın resmî vakitleri) uygulamaya gömülecek
biçimde üretir: rize-haber/data/namaz-vakitleri.json

Kullanım (rize-haber klasöründen):
  python3 scripts/prayer-times.py 2026-12-01 2027-12-31

Kaynaklar ve denetim:
  - Ana kaynak: ezanvakti.imsakiyem.com (Diyanet'in yayımladığı yıllık vakitleri sunar).
  - Çapraz denetim: ezanvakti.emushaf.net (Diyanet verisinin ~30 günlük kopyası). İki kaynağın
    örtüşen her gününde altı vaktin ve hicri tarihin birebir aynı olması şarttır; tek bir fark
    varsa dosya YAZILMAZ.
  - Her gün için vakitlerin artan sırada olması ve tarihlerin boşluksuz ardışık gitmesi denetlenir.
  - Hicri tarih ülke genelinde aynıdır; ilçeler arasında fark çıkarsa dosya yazılmaz.

Biçim (yer kazanmak için sıkıştırılmış; uygulama `src/prayer.ts` → `parseBundle` ile okur):
  start   : ilk günün tarihi (YYYY-MM-DD); i. kayıt start + i gününe aittir
  hijri   : her gün için "gün.ay.yıl" (ör. "24.6.1448"; ay 1 = Muharrem, 9 = Ramazan)
  districts[ilçe kimliği]: her gün için "İmsak Güneş Öğle İkindi Akşam Yatsı" (SSDD, boşlukla)
İlçe kimlikleri Diyanet'in kendi kimlikleridir (namazvakitleri.diyanet.gov.tr/tr-TR/<kimlik>).
"""
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.request

# Diyanet'in Rize için ayrı vakit yayımladığı 9 yer. Derepazarı, Güneysu ve Kalkandere'de Rize Merkez vakti
# geçerlidir; uygulama bu ilçelerde merkezin verisini kullanır (src/prayer.ts → timesFrom).
DISTRICTS = ['9799', '9791', '9792', '9793', '9794', '9795', '9796', '9797', '9798']
KEYS = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi']
EMUSHAF_KEYS = ['Imsak', 'Gunes', 'Ogle', 'Ikindi', 'Aksam', 'Yatsi']
OUT = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'namaz-vakitleri.json'


def get_json(url: str):
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'rize-haber-veri-uretici'})
            with urllib.request.urlopen(req, timeout=60) as res:
                return json.load(res)
        except Exception as e:  # ağ hatasında üstel bekleme ile yeniden dene
            last = e
            time.sleep(2 ** attempt)
    raise SystemExit(f'İndirilemedi: {url}: {last}')


def minutes(hhmm: str) -> int:
    h, m = hhmm.split(':')
    assert len(h) == 2 and len(m) == 2, hhmm
    v = int(h) * 60 + int(m)
    assert 0 <= v < 24 * 60, hhmm
    return v


def check_day(where: str, times: list) -> None:
    mins = [minutes(t) for t in times]
    if any(b <= a for a, b in zip(mins, mins[1:])):
        raise SystemExit(f'{where}: vakitler artan sırada değil: {times}')


def main() -> None:
    start, end = (dt.date.fromisoformat(a) for a in sys.argv[1:3])
    n = (end - start).days + 1
    dates = [(start + dt.timedelta(days=i)).isoformat() for i in range(n)]
    hijri = None
    out = {}
    for d in DISTRICTS:
        url = f'https://ezanvakti.imsakiyem.com/api/prayer-times/{d}/range?startDate={start}&endDate={end}&limit=1000'
        body = get_json(url)
        if not body.get('success'):
            raise SystemExit(f'{d}: kaynak başarısız yanıt verdi: {body.get("message")}')
        rows = {}
        for x in body['data']:
            if str(x['district_id']['_id']) != d:
                raise SystemExit(f'{d}: başka ilçenin verisi geldi ({x["district_id"]["_id"]})')
            rows[x['date'][:10]] = x
        missing = [day for day in dates if day not in rows]
        if missing:
            raise SystemExit(f'{d}: {len(missing)} gün eksik (ilki {missing[0]})')
        days, hj = [], []
        for day in dates:
            x = rows[day]
            times = [x['times'][k] for k in KEYS]
            check_day(f'{d} {day}', times)
            days.append(' '.join(t.replace(':', '') for t in times))
            h = x['hijri_date']
            hj.append(f"{int(h['day'])}.{int(h['month'])}.{int(h['year'])}")
        if hijri is None:
            hijri = hj
        elif hj != hijri:
            raise SystemExit(f'{d}: hicri tarihler ilçeler arasında farklı')
        out[d] = days

        # Çapraz denetim: ikinci bağımsız kopyayla örtüşen günler birebir aynı olmalı.
        cross = get_json(f'https://ezanvakti.emushaf.net/vakitler/{d}')
        checked = 0
        for x in cross:
            dd, mm, yy = x['MiladiTarihKisa'].split('.')
            day = f'{yy}-{mm}-{dd}'
            if day not in rows:
                continue
            a = [rows[day]['times'][k] for k in KEYS]
            b = [x[k] for k in EMUSHAF_KEYS]
            ha = hijri[dates.index(day)]
            if a != b or ha != x['HicriTarihKisa']:
                raise SystemExit(f'{d} {day}: kaynaklar uyuşmuyor: {a} {ha} / {b} {x["HicriTarihKisa"]}')
            checked += 1
        print(f'{d}: {n} gün, çapraz denetim {checked} gün birebir', file=sys.stderr)

    data = {
        'schemaVersion': 1,
        'source': 'Diyanet İşleri Başkanlığı',
        'generatedAt': dt.date.today().isoformat(),
        'start': start.isoformat(),
        'hijri': hijri,
        'districts': out,
    }
    # Gün başına bir satır: güncellemelerde fark (diff) okunaklı kalsın.
    lines = ['{']
    for k in ['schemaVersion', 'source', 'generatedAt', 'start']:
        lines.append(f'  {json.dumps(k)}: {json.dumps(data[k], ensure_ascii=False)},')
    lines.append('  "hijri": [' + ', '.join(json.dumps(h) for h in hijri) + '],')
    lines.append('  "districts": {')
    for i, d in enumerate(DISTRICTS):
        sep = ',' if i < len(DISTRICTS) - 1 else ''
        lines.append(f'    "{d}": [' + ', '.join(json.dumps(x) for x in out[d]) + f']{sep}')
    lines.append('  }')
    lines.append('}')
    text = '\n'.join(lines) + '\n'
    json.loads(text)  # geçerli JSON mu
    OUT.write_text(text, encoding='utf-8')
    print(f'Yazıldı: {OUT} ({len(text)} bayt)', file=sys.stderr)


if __name__ == '__main__':
    main()
