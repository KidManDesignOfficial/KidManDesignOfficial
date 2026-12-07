# Rize Haber

Rize'deki günlük haberleri, hava durumunu ve namaz vakitlerini gösteren Android uygulaması (React Native + Expo SDK 58).

## Özellikler

| Sekme | İçerik |
|---|---|
| **Haberler** | Saate göre değişen Rize manzarası (Kaçkarlar, Karadeniz, çay tepeleri) ve cam kartlar · Google Haberler üzerinden son 7 günün Rize haberleri · ekran açıkken 5 dk'da bir otomatik yenileme · manşet ve gün başlıkları · kategoriler · arama · Kaydet / Paylaş · başlıktaki **★ Kaydedilenler** |
| **Rizespor** | Maç gecesi stadyum sahnesi (projektörler, tribün flaşları, saha; canlı maçta daha hareketli, Rizespor golünde havai fişek) ve cam kartlar · sıradaki maç kartı (saniye saniye geri sayım, “🍵 Çayını demle” hatırlatması) · **canlı takip:** başlama saatinden 15 dk önce açılan maç penceresinde 20 sn’de bir güncelleme, telefonda saniye saniye ilerleyen dakika ve ilerleme çubuğu · gol, devre arası, maç sonu ve kırmızı kartta ekran efekti (konfeti, flaş, bilgi şeridi) · Süper Lig’de günün skorları · son 5 maç formu, sıra ve puan · sezon özeti (iç saha / deplasman, gol ortalaması, gol yemeden biten maçlar, seri) · fikstür ve sonuçlar · Süper Lig puan durumu · kadro (mevki, yaş, uyruk, sakatlık, maç / gol / asist) ve takım liderleri · **Maç Merkezi:** Özet (maç akışı şeridi, asistli maç anları ve devre ayraçları, hakem ve seyirci), Kadro (sahada gol ve kart işaretli ilk 11’ler, öne çıkanlar, yedekler), İstatistik (hücum, pas, savunma, disiplin) ve Rekabet (puan durumu, iki takımın son 5 maçı, önceki karşılaşmalar) |
| **Çay** | Sabah çay bahçesi sahnesi (kat kat çay tepeleri, şafak güneşi, sis, savrulan yapraklar) ve cam kartlar · buharı tüten ince belli bardak · güncel yaş çay alım fiyatı (resmî kaynak + ilan tarihi) · önceki yıla göre değişim · **Çay Hasadı mini oyunu** (tam ekran; HTML5 Canvas ile kodla çizilir, harici görsel yok; budanmış çay çalısının düz toplama tablasından çıkan sürgünler gerçek bitki gibi büyür: gümüşi tomurcuk → açık yeşil "iki yaprak bir tomurcuk" → uzayıp koyulaşan sert yapraklar; parmakla sürüklenen makas filizleri keser, tomurcuğu kesmek boşa gider, sert yaprak az kilo verir, tek hamlede seri; parıldayan altın filiz tazeyken 3 kat kilo verir; tur ortasında bereket yağmuru filizleri hızlandırır; sepette kilo biriktikçe 8 işçiye kadar ekip kurulur: yevmiyesi sepetten düşer, yazmalı ve küfeli işçi bahçede yürüyüp olgun filizi kendisi keser; 60 sn sonunda toplanan yaş çay alım fiyatıyla liraya çevrilir, en iyi skor saklanır; kurallar `src/harvest/harvestEngine.ts`) · **Çay Bahçem kafe oyunu** (tam ekran, izometrik 2.5B çay bahçesi; HTML5 Canvas ile kodla çizilir, harici görsel yok; müşteri kapıdan girip boş tabureye oturur, balonunda siparişi ve sabır çubuğu belirir; semaver/ocakta hazırlanan ikramı çaycı masaya götürür, müşteri yiyip içtikten sonra masaya para bırakır; menü: ince belli çay → Rize simidi, Laz böreği, muhlama, fındıklı sütlaç; dükkânda masa, ek demlik, geniş ocak, gürbüz ateş, bakır tepsi, Rize bezi örtü, ortanca saksıları, kemençe köşesi; günler ilerledikçe müşteri sıklaşır, ikili sipariş gelir; yağmurlu/sisli günler; kayıt localStorage + AsyncStorage; kurallar `src/cafe/cafeEngine.ts`) · **tutar hesaplayıcı** · yıllara göre fiyat grafiği · kaynak bağlantıları |
| **Ekonomi** | Piyasa ekranı sahnesi (ızgara, mum grafiği, canlı nokta, süzülen ₺ $ € £) ve cam kartlar · **kayan kur bandı** · TCMB döviz kurları (bayraklı) (USD, EUR, GBP, CHF, SAR, RUB, GEL; alış/satış) · gram ve ons altın · döviz çevirici · yaş çay fiyatı · çevrimdışı son veri · 10 dk'da bir otomatik yenileme |
| **Hava** | Anlık durum · 24 saatlik ve 7 günlük tahmin · 12 ilçe, Ayder ve ~480 köy, belde, yayla (eski adlarıyla aranabilir, çevrimdışı) · havaya göre canlanan sahne (güneş, ay/yıldız, bulut, yağmur, şimşek, kar, sis) · isteğe bağlı yağmur sesi |
| **İmsakiye** | Diyanet İşleri Başkanlığı’nın resmî namaz vakitleri: Rize’nin 12 ilçesinin tamamı (Diyanet’in ayrı vakit yayımlamadığı Derepazarı, Güneysu ve Kalkandere’de, Diyanet’in de geçerli saydığı Rize Merkez vakti gösterilir ve bu ekranda belirtilir; seçilen ilçe saklanır) · sıradaki vakte saniye saniye geri sayım ve ilerleme çubuğu · miladi ve hicri tarih, Ramazan günü, arefe ve bayram etiketi · bugünün vakitleri (şu anki vakit vurgulu, geçenler sönük; Ramazan’da “Sahurun sonu” / “İftar”) · aylık imsakiye (ay ay gezinme, bugün ve cumalar belirgin) ve **Ramazan imsakiyesi** · vakte göre değişen gökyüzü sahnesi (seher, sabah, öğle, ikindi, akşam, gece; sahur ve iftarda cami pencereleri yanar) · **çevrimdışı:** Aralık 2026 – Aralık 2027 vakitleri uygulamanın içinde, ağdan ayda bir denetlenir · Diyanet sayfasına kaynak bağlantısı |
| **Keşfet** _(şimdilik kapalı, uygulamada görünmez; `DISCOVER_ENABLED`)_ | **Kuşbakışı:** Rize’ye yukarıdan bakan 3B canlı harita — OpenStreetMap binaları, gerçek yollarda sağdan akan, tek yön kurallarına uyan araçlar (otomobil, sarı taksi, dolmuş, otobüs, kamyon), gece farlar ve sokak lambaları, kamera turu, trafik yoğunluğu, 16 noktaya uçuş (trafik canlandırmadır) · **Bugün:** “Bugün nereye gideyim?” önerileri (hava, mevsim, saat ve uzaklığa göre; gerekçeleriyle, “Başka öner”, akşamları yarın için) · yakındaki gezi yerleri ve lezzet durakları · en çok önerilenler · isteğe bağlı yaklaşık konum (koordinat telefondan çıkmaz) · **Gezi:** 34 yer (yayla, doğa, tarihi yapılar, müze; kaynaklı), uzaklık ve “yakına göre” sıralama, haritada aç, gezi listem, paylaş · **Lezzet:** “Nerede yenir?” (kaynağıyla sık önerilen lokanta, kafe ve pideciler; puan ve fiyat uydurulmaz, harita bağlantısıyla güncel yorumlar) · 14 coğrafi işaretli ürün ve yöresel tatlar · **Kültür:** Rize bezi, horon, kemençe, tulum, şenlikler, pratik bilgiler · **Tarihçe** |
| **Ana ekran widget’ları** | Android ana ekranı için 5 widget, her boyuta ayrı düzen (2×1’den 4×3’e): **Hava Durumu** (büyük sıcaklık, en yüksek/düşük; genişletince yarı saydam panelde önümüzdeki saatler) · **Son Haberler** (yüksekliğe ve başlık uzunluğuna göre 1–4 haber; kaynak ve yayın zamanı, dokunulan haber açılır) · **Döviz, Altın ve Çay** (sembol rozetli satırlar ya da 4×1’de yan yana sütunlar) · **Çaykur Rizespor** (skor tabelası: takım rozetleri, saat ya da skor, canlı maçta kırmızı “CANLI”) · **Hızlı Erişim** (beş sekmeye tek dokunuş, yumuşak tonlu düğmeler) · Android 12+’da başlatıcının köşe yarıçapına uyar · uygulamanın rengi, açık/koyu görünümü, tek renk düzeni ve yazı boyutu · TalkBack için tam cümle açıklamalar · ~30 dk’da bir arka planda tazelenir (yalnızca widget varsa ve yalnızca eklenen widget’ların verisi) · Ayarlar’dan tek dokunuşla ekleme · uygulama simgesine basılı tutunca sekme kısayolları |
| **Ayarlar** (⚙️) | açık/koyu/sistem · 7 renk (Grafit dahil) · **tek renk düzeni** (sahneler, başlıklar ve vurgular seçilen rengin tonlarında; Grafit ile siyah-beyaz) · her sekme için ayrı seçilen arka plan sahnesi (Ayarlar → Arka planlar) · yazı boyutu (Normal/Büyük/Çok büyük) · özelleştirme (arayüz animasyonları, hareketli arka planlar, titreşim, yağmur sesi, açılış ekranı) · varsayılan hava konumu (ilçe veya köy) · bildirimler · kaydedilenleri temizle · hakkında ve veri kaynakları |

Ayarlar başlıktaki ⚙️ düğmesindedir.

### Rizespor verisi hakkında
Maç, puan durumu ve kadro verisi ESPN’in herkese açık ama **belgelenmemiş** veri adreslerinden alınır
(`src/rizespor/api.ts`). Kaynak değişirse yalnızca `src/rizespor/api.ts` ve `src/rizespor/parse.ts` güncellenir;
gerçek yanıt örnekleriyle yazılmış testler (`test/fixtures/espn`) biçim değişikliğini hemen yakalar.
Veri resmî kulüp/TFF verisi değildir ve gecikmeli olabilir. Canlı maçta uygulama açıkken ligin günlük skor
tablosu 20 saniyede bir okunur (`src/rizespor/live.ts`); dakika iki okuma arasında telefonda ilerletilir.
Maç hatırlatmaları telefonda zamanlanır; uygulama kapalıyken gelen skor bildirimleri arka plan görevine bağlı
olduğundan (Android en sık 15 dakikada bir çalıştırır) gecikmeli gelebilir.

Haber metinleri kopyalanmaz; yalnızca başlık, kaynak ve bağlantı gösterilir.

### Namaz vakitleri hakkında
Vakitler **hesaplanmaz**; yalnızca Diyanet İşleri Başkanlığı’nın yayımladığı resmî vakitler gösterilir.
Uygulamaya gömülü `data/namaz-vakitleri.json` dosyasını `scripts/prayer-times.py` üretir
(`python3 scripts/prayer-times.py 2026-12-01 2027-12-31`): betik vakitleri ezanvakti.imsakiyem.com’dan
indirir, ikinci kaynakla (ezanvakti.emushaf.net) gün gün karşılaştırır ve tek bir fark görürse durur.
Uygulama açıkken önümüzdeki 46 günün tamamı elde yoksa ya da son denetim 30 günden eskiyse aynı kaynaklardan
güncel veriyi indirir (`src/prayerData.ts`); her yanıt sıkı biçimde doğrulanır (vakit sırası, öğlenin saat
aralığı, ilçe kodu), bozuk yanıt hiç gösterilmez. Derepazarı, Güneysu ve Kalkandere için Diyanet ayrı vakit
yayımlamaz; uygulama bunu kaynak kartında belirtir. Gömülü veri 2027 sonunda biter; yılda bir betik yeniden
çalıştırılıp dosya güncellenmelidir (ağ açıksa uygulama yine de güncel vakitleri indirir).

**Vakit bildirimi** (`src/prayerAlerts.ts` planı, `src/prayerNotifications.ts` kurulumu): açıkken seçilen
vakitler için önümüzdeki 14 günün bildirimleri telefonun alarm servisine kurulur; uygulama her açıldığında,
ilçe/ayar değişince ve arka plan görevinde pencere ileri kaydırılır (yalnızca değişen bildirimler silinip
eklenir). Tam dakikasında çalması Android 12+ “Alarmlar ve hatırlatıcılar” iznine bağlıdır; izin yoksa
bildirim birkaç dakika gecikebilir ve kart bunu söyler. Ses, `scripts/vakit-tinisi.py` ile sentezlenen özgün
`assets/sounds/vakit_tinisi.wav` dosyasıdır (kayıt ya da telifli ses içermez); ikinci seçenek geliştiricinin
sağladığı kısa ezan kaydı `assets/sounds/ezan_sesi.wav` (2 sn; baştaki sessizlik kırpılmış, ses yükseltilmiş),
üçüncüsü telefonun bildirim sesidir. Android'de kanal sesi sonradan değişmediği için her ses ayrı kanaldadır.

### 3B Rize (önizleme)
Ayarlar → Önizleme → **3B Rize** açılır. Sahnede rastgele yerleştirilmiş bina ya da yol yoktur: binalar, yollar,
deniz, parklar, çay bahçeleri, duraklar ve banklar OpenStreetMap’ten (ODbL), arazi yüksekliği AWS Terrain Tiles’tan
(10 m ızgara) gelir. Veri dosyası `data/rize-sehir-3b.json`, `scripts/rize-city-data.py` ile üretilir
(`python3 scripts/rize-city-data.py --refresh`; ham yanıtlar `.cache/` altında saklanır, depoya girmez).
OSM’de kat sayısı yalnızca 40 binada vardır; diğerlerinin katı yapı türü ve taban alanından tahmin edilir
(bilgi kartı bunu söyler). Yol genişlikleri yol sınıfına göredir. Ağaçlar yalnızca OSM’de yeşil/boş görünen
alanlara belirlenimci ızgarayla dikilir. Modüller `src/city3d/` altındadır (`demTerrain`, `osmFetcher`,
`roadAndSidewalkBuilder`, `buildingBuilder`, `landscapeBuilder`, `dayNightCycle`, `trafficSim`, `pedestrianSim`,
`trafficRender`, `mainScene`); three.js
0.186.1 ilk açılışta jsDelivr’den yüklenir. Uygulama açılışta depodaki güncel veri dosyasını arka planda indirip
bir sonraki açılış için saklar.

**Faz 2 — trafik ve yayalar.** `trafficSim` şerit ağını OSM yol orta çizgilerinden kurar (sağdan akış, OSM
`lanes`/`oneway`, dönel kavşaklar tek yön), kavşaklarda Bezier bağlantılar, öncelik/çakışma kuralları ve iki fazlı
trafik ışıkları üretir; araçlar IDM ile hızlanır/yavaşlar, şerit değiştirir, sabit bir havuzdan (nesne havuzu) gelir.
`pedestrianSim` kaldırım, köşe ve yaya geçidi ağında yürür; ışıklı geçitte yaya yeşilini, ışıksız geçitte araç
boşluğunu bekler. `trafficRender` araçları (dönen tekerlek, eğimde yunuslama/yatma, fren/sinyal/far), ışık
direklerini ve yayaları instanced olarak çizer. Dürüstlük notu: OSM’de bu bölgede yalnızca **1** trafik ışığı
işaretli; diğer ışıklı kavşaklar yol sınıfı ve kol sayısından **kurala dayalı tahmindir**. Hız sınırları OSM’de
çoğunlukla yok; yol sınıfına göre varsayılan kullanılır (kent içi 50 km/sa). Araç ve yayalar gerçek kişiler değil,
saat profiline göre yoğunluğu değişen canlandırmadır ve kameranın baktığı bölgede yoğunlaştırılır.

## Çay fiyatını güncelleme (APK gerekmez)

Yaş çay alım fiyatı yılda bir kez (genellikle Mayıs’ta) açıklanır. Yeni fiyat açıklandığında:

1. `rize-haber/data/cay.json` dosyasında `current`, `history`, `updatedAt`, `notes` ve `links` alanlarını güncelleyin.
   Kaynak (`sourceUrl`) mutlaka resmî bir duyuru olmalı (Tarım ve Orman Bakanlığı / ÇAYKUR).
2. `npm test` çalıştırın (dosyanın biçimi test edilir).
3. Değişikliği deponun **varsayılan dalına** birleştirin.

Uygulama açılışta bu dosyayı `raw.githubusercontent.com/.../HEAD/rize-haber/data/cay.json` adresinden okur ve
doğrular; dosyaya ulaşamazsa son indirdiği ya da APK’ya gömülü kopyayı gösterir. Biçimi bozuk bir dosya asla
gösterilmez.

## APK'yı indirme

1. GitHub'da depoya gidin → **Actions** sekmesi → **Rize Haber APK**.
2. `rize-haber/` klasörüne yapılan her gönderimde otomatik çalışır; elle çalıştırmak için **Run workflow**.
3. Tamamlanan çalışmanın altındaki **Artifacts** bölümünden `rize-haber-apk` dosyasını indirin, zip'i açın.
4. APK'yı telefona atıp kurun (Android "bilinmeyen kaynaklardan yükleme" izni ister).

> Bu APK, Expo'nun hata ayıklama anahtarıyla imzalanır: kendi telefonunuzda denemek için uygundur.
> Kalıcı imza anahtarı tanımlanana kadar APK hata ayıklama anahtarıyla imzalanır (bkz. “İmza anahtarı”).

## İmza anahtarı (Google Play için zorunlu)

Yayın APK'sı, depo **Secrets** bölümünde tanımlı kalıcı anahtarla imzalanır (`plugins/withReleaseSigning.js`).
Tanımlı değilse derleme yine çalışır ama hata ayıklama anahtarı kullanılır ve sayfada uyarı çıkar.

GitHub → depo → **Settings → Secrets and variables → Actions → New repository secret**:

| Ad | Değer |
|---|---|
| `RIZE_KEYSTORE_BASE64` | `rize-haber-release.jks.base64` dosyasının tüm içeriği |
| `RIZE_KEYSTORE_PASSWORD` | `sifreler.txt` içindeki şifre |
| `RIZE_KEY_PASSWORD` | `sifreler.txt` içindeki şifre |
| `RIZE_KEY_ALIAS` | `rizehaber` |

> **Anahtar dosyasını ve şifreyi kaybetmeyin; depoya asla eklemeyin.** Kaybedilirse Play Store'daki
> uygulama bir daha güncellenemez. En az iki ayrı yerde (ör. şifre yöneticisi + harici disk) yedekleyin.

Her derlemede "İmzayı doğrula" adımı APK'nın hangi anahtarla imzalandığını kayda yazar.
Kalıcı anahtara geçildikten sonra telefondaki eski (hata ayıklama imzalı) sürüm **bir kez kaldırılıp**
yenisi kurulmalıdır; Android farklı imzalı sürümün üzerine kurulumu reddeder.

## Gizlilik

[GIZLILIK.md](GIZLILIK.md) – uygulama içinde Ayarlar → Gizlilik politikası.

## Geliştirme

```bash
cd rize-haber
npm install
npm test            # ayrıştırıcı ve yardımcı fonksiyon testleri
npm run typecheck   # TypeScript kontrolü
npm run lint        # ESLint (Expo kuralları)
npx expo start      # telefonda Expo Go ile anlık önizleme
```

## Proje yapısı

```
App.tsx                     Ana yerleşim: başlık + alt sekme çubuğu
src/config.ts               Haber kategorileri (arama sorguları), ilçe koordinatları
src/places.ts               İlçe + köy/belde/yayla listesi, Türkçe duyarsız arama (saf, test edilir)
src/data/rizePlaces.ts      Köy ve yayla konumları — GeoNames (CC BY 4.0), scripts/rize-places.py üretir
src/components/LocationPicker.tsx Konum seçici (arama, ilçeye göre köyler)
src/colors.ts, src/theme.tsx Renkler (vurgu, açık/koyu zemin), yazı ölçekleri ve kullanıcı ayarları
src/mono.ts                  Tek renk düzeni: sahne renk filtresi ve vurgu tonlama (Android renk matrisinin birebir taklidi)
src/net.ts                   Ortak ağ katmanı: zaman aşımı, geçici hatalarda yeniden deneme, anlaşılır hata metinleri
src/backdrops.ts, src/components/Backdrop.tsx  Sekmelerin seçilebilir arka plan sahneleri ve çizimi
src/tea.ts, src/teaData.ts  Çay fiyatı verisi: doğrulama, hesaplama, uzaktan güncelleme
src/harvest/                Çay Hasadı oyunu: kurallar (harvestEngine.ts, Node'da test edilir), Canvas sahnesi ve arayüz (harvestPage.ts); penceresi src/components/TeaHarvestGame.tsx
src/cafe/                   Çay Bahçem kafe oyunu: kurallar (cafeEngine.ts, Node'da test edilir), Canvas sahnesi ve arayüz (cafePage.ts); penceresi src/components/CafeGame.tsx
src/webgame/                Canvas mini oyunlarının ortak WebView (telefon) / iframe (web) köprüsü
data/cay.json               Güncel çay fiyatı (uygulama buradan okur)
data/namaz-vakitleri.json   Gömülü resmî namaz vakitleri (ayrı vakti olan 9 ilçe) — scripts/prayer-times.py üretir
src/prayer.ts               Namaz vakitleri: ayrıştırma, doğrulama, sıradaki vakit, Ramazan/bayram, imsakiye (saf, test edilir)
src/prayerData.ts           Namaz vakitlerinin yüklenmesi: gömülü veri + önbellek + ağdan güncelleme
src/prayerScene.ts          İmsakiye sahnesi: vakte göre gökyüzü ve cam renkleri (saf, test edilir)
src/screens/PrayerScreen.tsx İmsakiye ekranı
src/data/rize.ts            Rize tarihçesi ve çayın hikâyesi (kaynaklarıyla)
src/data/discover.ts        Gezilecek yerler, lezzetler, kültür (kaynaklarıyla)
src/rizespor/                Rizespor: veri okuma (api, parse), canlı takip (live), sezon özeti (season), diziliş, hatırlatmalar
src/screens/rizespor/       Rizespor ekranları: maçlar, puan, kadro, Maç Merkezi, saha, kutlama efektleri
src/components/ui.tsx       Ortak arayüz parçaları
src/rss.ts                  RSS okuyucu (Google Haberler + genel RSS beslemeleri)
src/notifications.ts        Arka plan haber kontrolü ve bildirimler
src/newsDiff.ts             "Hangi haberler yeni?" hesabı
src/newsFeed.ts             Haber akışı: otomatik yenileme, manşet, gün bölümleri, kaynak rozeti
src/storage.ts              Telefonda kalıcı veri (favoriler, ayarlar)
src/widgets/                Ana ekran widget'ları: veri anlık görüntüsü (snapshot, saf), bağlantılar (links), eşitleme (sync), kancalar
src/components/WidgetSettings.tsx Ayarlar → Ana ekran widget'ları
modules/rize-widgets/       Yerel Expo modülü (Kotlin): AppWidgetProvider'lar, RemoteViews düzenleri, kısayollar, JS köprüsü
scripts/widget-icons.py     Widget ve kısayol simgelerini uygulamanın Ionicons yazı tipinden üretir
src/favorites.tsx           Favori durumu
src/components/NewsCard.tsx Haber kartı (kaydet / paylaş)
src/screens/SavedScreen.tsx Kaydedilenler
src/screens/TeaScreen.tsx   Çay fiyatları
src/screens/EconomyScreen.tsx Ekonomi: döviz, altın, çevirici
src/markets.ts              TCMB kur ve altın verisi (ayrıştırma, hesap; saf, test edilir)
src/appState.ts             Uygulama ön planda mı? (otomatik yenilemeler için)
src/screens/RizeScreen.tsx  Rize’yi tanı
src/screens/SettingsScreen.tsx Ayarlar
src/weather.ts              Open-Meteo istemcisi, hava kodu → Türkçe açıklama
src/time.ts                 "5 dk önce", gün adları vb.
src/screens/NewsScreen.tsx  Haber listesi
src/screens/WeatherScreen.tsx Hava durumu (cam kartlar)
src/components/WeatherScene.tsx Canlı hava sahnesi (yerel sürücüde animasyon)
src/components/RizeScene.tsx Haberler arka planı: Rize manzarası, saate göre renk (src/rizeScene.ts)
src/components/StadiumScene.tsx Rizespor maç gecesi sahnesi (renkler: src/rizespor/stadium.ts)
src/components/TeaScene.tsx  Çay arka planı: sabah çay bahçesi (renkler: src/teaScene.ts)
src/components/EconomyScene.tsx Ekonomi arka planı: piyasa ekranı (renkler ve grafikler: src/economyScene.ts)
src/components/HeroCard.tsx  Ekran vitrin kartı (geçiş, filigran, dağ silueti)
src/weatherScene.ts          Hava kodu → sahne (saf, test edilir)
src/rainSound.ts             İsteğe bağlı yağmur sesi (varsayılan kapalı)
design/make-rain-sound.py    Özgün yağmur sesi sentezleyici → assets/sounds/rain.m4a
test/*.test.ts              Birim testleri
```

**Kategori veya ilçe eklemek** için yalnızca `src/config.ts` dosyasını düzenlemek yeterlidir.

## Sonraki adımlar (öneri)

- Yerel haber sitelerinin RSS beslemelerini eklemek (`src/rss.ts` genel RSS'i destekler)
- Anında bildirim (Firebase + küçük sunucu ile; şu anki sistem ~30 dk gecikmeli)
- Google Play yayını: mağaza görselleri ve açıklama metni (imza anahtarı ve gizlilik politikası hazır)
- Hata izleme (ör. Sentry) – kullanıcı cihazlarındaki çökmeleri görmek için
