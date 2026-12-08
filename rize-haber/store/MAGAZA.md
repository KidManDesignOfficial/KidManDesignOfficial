# Rize Haber – Google Play Yayın Rehberi

Bu klasör Play Console’a girilecek her şeyi içerir. Sırayla ilerleyin; her adımda ne yazacağınız hazır.

| Dosya | Ne için |
|---|---|
| `uygulama-simgesi-512.png` | Mağaza simgesi (512×512) |
| `one-cikan-gorsel-1024x500.png` | Öne çıkan görsel |
| `ekran-goruntuleri/01…08.png` | Telefon ekran görüntüleri (1080×1920, 8 adet, 1.30.0 arayüzü; Android 14 emülatöründe 411 dp ekrandan): haberler, Rizespor, yaş çay fiyatı, döviz-altın, hava, namaz vakitleri, çay oyunları, fikstür |
| `ACIKLAMA.txt` | Tam açıklama (kopyala-yapıştır) |
| `SURUM-NOTLARI.txt` | “Bu sürümdeki yenilikler” |

Yüklenecek paket: GitHub → Actions → son başarılı **Rize Haber APK** çalışması → Artifacts →
**`rize-haber-aab-google-play`** (içinden çıkan `.aab` dosyası). APK değil, **AAB** yüklenir.
AAB 90 gün saklanır; süresi geçtiyse aynı sayfada **Re-run all jobs** ile yeniden üretin.

**Güncel paket:** sürüm adı **1.30.0**, sürüm kodu **44**, hedef Android 16 (API 36), Play’in yeni uygulama
şartını karşılar. Paket kalıcı **Rize Haber** anahtarıyla imzalanır (derleme kaydında “✅ AAB kalıcı Rize Haber
anahtarıyla imzalandı” satırı görünmelidir).

**Yayın öncesi denetim (1.30.0):** 64 bit yerel kitaplıklar 16 KB sayfa boyutuna hizalı (Play şartı) · R8
küçültme açık, eşleme (mapping) ve yerel hata ayıklama sembolleri AAB’nin içinde (Play Console çökme
kayıtlarını kendiliğinden okunur hâle getirir) · cihaza göre indirme boyutu yaklaşık 12–14 MB · emülatör
testi her derlemede Android 8.0 (360 dp dar ekran, güncellenmemiş WebView), 14 ve 16’da (411 dp, Türkiye saat dilimi)
altı sekmeyi, oyunları, 3B Rize’yi, internetsiz açılışı, büyük yazıyı, koyu görünümü ve 1.500 rastgele dokunuşu
dener; çökme, ANR ya da JavaScript hatası derlemeyi düşürür (emülatörün kendisi koparsa bir kez yeniden denenir) ·
eski WebView’larda da 3B ve oyun katmanları tam ekran; 3B açılamazsa nedeni (internet / eski WebView / WebGL)
doğru söylenir · saati henüz açıklanmamış maçlarda kaynağın yer tutucu saati gösterilmez, hatırlatma kurulmaz ·
her sekme ayrı bir hata güvencesiyle sarılı (bir bölümdeki sorun uygulamayı kapatmaz) · çevrimdışı önbellek
sınırı 6 MB’tan 25 MB’a çıkarıldı (bugünkü kullanım ~2 MB) · kullanılmayan konum servisleri manifestten çıkarıldı.

### Başlamadan önce (5 dakika)

- [ ] İmza anahtarının (`.jks`) ve şifresinin **en az iki ayrı yerde** yedeği var (ör. USB bellek + şifreli bulut).
      Bu anahtar kaybolursa uygulama güncellenemez; Play’de anahtar sıfırlama talebi günler sürer.
- [ ] GitHub → Settings → Secrets’ta `RIZE_KEYSTORE_BASE64` ve `RIZE_KEYSTORE_PASSWORD` tanımlı (derleme bunu doğrular).
- [ ] 12’den fazla testçi adayınızın Gmail adresi hazır (aile, arkadaş, Rizespor/Rize grupları).
- [ ] Ödeme için banka/kredi kartı (25 $ tek seferlik kayıt ücreti) ve kimlik kartı/pasaport.
- [ ] Bu daldaki değişiklikler **varsayılan dala birleştirildi** (“Birleştir”). Gizlilik politikası bağlantısı,
      çay fiyatı ve 3B harita güncellemeleri varsayılan daldaki dosyaları gösterir; birleştirilmeden Play’e
      verilen gizlilik politikası bağlantısı eski metni açar.

---

## 0. Önemli: kapalı test zorunluluğu (en uzun adım)

13 Kasım 2023’ten sonra açılan **kişisel** geliştirici hesapları, uygulamayı herkese açmadan önce
**en az 12 test kullanıcısıyla, 14 gün kesintisiz kapalı test** yapmak zorundadır. Testçilerin 14 gün
boyunca testte kalması gerekir; erken ayrılan sayılmaz. Bu yüzden ilk iş kapalı testi başlatmaktır.
Tavsiye: güvenlik payı için **15–20 kişi** davet edin.

---

## 1. Geliştirici hesabı

1. <https://play.google.com/console> → Google hesabınızla kaydolun → **Kişisel** hesap.
2. Tek seferlik **25 ABD doları** kayıt ücreti, kimlik doğrulama ve telefon doğrulaması.
3. Geliştirici adı: **KIDMAN** · İletişim e-postası: **cikskral03@gmail.com**

## 2. Uygulama oluştur

**Tüm uygulamalar → Uygulama oluştur**

| Alan | Değer |
|---|---|
| Uygulama adı | `Rize Haber` |
| Varsayılan dil | Türkçe – tr-TR |
| Uygulama mı, oyun mu? | Uygulama |
| Ücretsiz mi, ücretli mi? | Ücretsiz |
| Beyanlar | Geliştirici Programı Politikaları ve ABD ihracat yasaları kutularını işaretleyin |

## 3. Mağaza girişi (Büyüme → Mağaza varlığı → Ana mağaza girişi)

| Alan | Değer |
|---|---|
| Uygulama adı (en fazla 30) | `Rize Haber` |
| Kısa açıklama (en fazla 80) | `Rize’nin haberleri, Rizespor, çay fiyatı, döviz-altın, hava ve namaz vakitleri.` (79 karakter) |
| Tam açıklama (en fazla 4000) | `ACIKLAMA.txt` dosyasının tamamı (3.655 karakter) |
| Uygulama simgesi | `uygulama-simgesi-512.png` |
| Öne çıkan görsel | `one-cikan-gorsel-1024x500.png` |
| Telefon ekran görüntüleri | `ekran-goruntuleri/` içindeki 8 dosya, numara sırasıyla |

**Mağaza ayarları:** Uygulama kategorisi **Haberler ve Dergiler** · E-posta **cikskral03@gmail.com** ·
Web sitesi (isteğe bağlı) `https://github.com/KidManDesignOfficial/KidManDesignOfficial/tree/HEAD/rize-haber`

## 4. Uygulama içeriği (Politika → Uygulama içeriği)

### Gizlilik politikası
`https://github.com/KidManDesignOfficial/KidManDesignOfficial/blob/HEAD/rize-haber/GIZLILIK.md`

### Reklamlar
**Hayır**, uygulamam reklam içermiyor.

### Reklam kimliği (Advertising ID)
**Hayır**, uygulama reklam kimliğini kullanmıyor. (`AD_ID` izni pakette bilerek engellenmiştir; derleme
kaydındaki “İzinleri listele” adımı bunu her sürümde denetler.)

### Uygulama erişimi
**Tüm işlevler özel erişim gerektirmeden kullanılabilir** (hesap/giriş yok).

### İçerik derecelendirmesi (IARC anketi)
- E-posta: cikskral03@gmail.com · Kategori: **Referans, Haber veya Eğitim**
- Sorulara uygulamaya göre dürüstçe yanıt verin. Uygulamanın gerçek durumu:
  - Kullanıcılar birbirleriyle **iletişim kuramaz**, içerik **paylaşamaz/yükleyemez** (paylaş düğmesi yalnızca telefonun paylaşım menüsünü açar).
  - **Konum izni yok**, **uygulama içi satın alma yok**, **kumar yok**, **reklam yok**.
  - Uygulama kendi şiddet/cinsellik içeriği üretmez; üçüncü taraf haber başlıkları gösterir (asayiş haberleri olabilir).
  - Çay sekmesindeki iki mini oyun (Çay Hasadı, Çay Bahçem) şiddet, kumar/şans oyunu, gerçek parayla satın alma ya
    da sohbet içermez; oyun içi “para” yalnızca oyunun kendi puanıdır. “Simüle kumar” sorusuna **Hayır**.

### Hedef kitle ve içerik
- Hedef yaş grubu: **18 ve üzeri** (haber uygulaması; çocuklara yönelik değil).
- Uygulama çocukların ilgisini çekecek şekilde tasarlanmadı: **Hayır**.

### Haber uygulamaları beyanı (zorunlu)
| Soru | Yanıt |
|---|---|
| Haber/dergi uygulaması mı? | **Evet** |
| İçeriğin tamamı/çoğu üçüncü taraflardan mı? (toplayıcı) | **Evet** – başlıklar Google Haberler üzerinden, kaynakları belirtilerek |
| Ana kuruluş türü | **Bireysel geliştirici** |
| İletişim | KIDMAN · cikskral03@gmail.com (uygulama içinde: Ayarlar → İletişim) |

Not: Google 29 Ekim 2026’da bu beyana yeni sorular ekledi; formda ek soru çıkarsa yukarıdaki gerçek
durumla yanıtlayın. Uygulama zaten kurallara uyuyor: her haberde kaynak var, içerik günceldir
(son 7–30 gün), iletişim bilgisi uygulama içinde kolay bulunur.

### Veri güvenliği
| Soru | Yanıt |
|---|---|
| Uygulama gerekli kullanıcı veri türlerinden herhangi birini topluyor ya da paylaşıyor mu? | **Hayır** |

Gerekçe (form açıklaması isterse): Uygulamada hesap, analitik, reklam ve konum izni yoktur. Ayarlar ve
kaydedilen haberler yalnızca cihazda saklanır. İçerik (haber, hava, maç, çay fiyatı, döviz ve altın) herkese
açık servislerden okunur; bu isteklerde kullanıcıya ait veri gönderilmez (hava isteğinde yalnızca listeden
seçilen yerin bilinen koordinatı gider, telefonun konumu değil). 3B Rize önizlemesi açıldığında çizim
kitaplığı jsDelivr’den indirilir; bu istekte de kullanıcı verisi yoktur. Tüm bağlantılar HTTPS’tir.

Not: Pakette bildirim kütüphanesinin getirdiği Firebase Cloud Messaging bileşeni vardır, ancak uygulamada
Firebase yapılandırması (`google-services.json`) **yoktur**; bileşen başlatılmaz, sunucu bildirimi, cihaz
kimliği ya da analitik verisi oluşmaz. Bütün bildirimler telefonda üretilir. Bu yüzden Veri güvenliği yanıtı
“Hayır” olarak kalır.

Paketteki izinler (derleme kaydı → “İzinleri listele”): İnternet, bildirim, titreşim, ses ayarları (yağmur
sesi), açılışta başlama ve arka plan işi (bildirimler için), alarmlar ve hatırlatıcılar
(`SCHEDULE_EXACT_ALARM`: namaz vakti bildiriminin vakit girdiği dakikada çalması için; kullanıcı açar, Play beyanı
gerektirmez. `USE_EXACT_ALARM` kullanılmaz). Konum, mikrofon, kamera, depolama ve reklam
kimliği **yoktur**. `FOREGROUND_SERVICE` izni arka plan iş kütüphanesinden (WorkManager) gelir; pakette
hiçbir `FOREGROUND_SERVICE_*` türü yoktur, bu yüzden Play’in “Ön plan hizmeti izinleri” beyanı **istenmez**
(istenirse: “Uygulamam ön plan hizmeti kullanmıyor”). Konum servisleri 1.30.0’dan itibaren manifestten
çıkarılmıştır.

### Diğer beyanlar
Devlet uygulaması: **Hayır** · Finansal özellikler: **Yok** (Ekonomi sekmesi yalnızca TCMB kurlarını ve altın
fiyatını bilgi amaçlı gösterir; para transferi, yatırım, kredi ya da ödeme hizmeti yoktur) · Sağlık: **Hayır** ·
COVID-19 izleme: **Hayır** · Fotoğraf/video izni: **Kullanılmıyor**

## 5. Kapalı test (Test → Kapalı test)

1. **Yeni kanal oluştur** (adı: `Kapalı test`) → **Testçiler**: e-posta listesi oluşturun, test
   kullanıcılarının Gmail adreslerini ekleyin (en az 12, öneri 15–20).
2. **Ülkeler/bölgeler:** Türkiye (isterseniz tümü).
3. **Yeni sürüm oluştur** → Play Uygulama İmzalama’yı kabul edin → `.aab` dosyasını yükleyin →
   Sürüm adı `1.30.0` · Sürüm notları: `SURUM-NOTLARI.txt`.
4. **İncelemeye gönder.** Onaylanınca “Katılım bağlantısı”nı testçilere gönderin (aşağıdaki mesaj).
5. Testçiler bağlantıdan **teste katılmalı ve uygulamayı Play Store’dan indirmeli**. 14 gün boyunca
   testten ayrılmamalılar; arada uygulamayı açıp kullanmaları yeterli.

### Testçi davet mesajı (WhatsApp vb. için)

> Merhaba! Rize için bir uygulama hazırladım: **Rize Haber** 🍃
> Rize’nin haberleri, yaş çay fiyatı, Rizespor maçları, döviz-altın, hava durumu ve namaz vakitleri tek yerde.
> Google Play’de yayınlayabilmem için 14 gün test etmen gerekiyor. 2 dakikalık iş:
> 1) Şu bağlantıdan teste katıl: [KATILIM BAĞLANTISI]
> 2) Aynı sayfadaki “Google Play’den indir” ile uygulamayı yükle
> 3) 14 gün boyunca uygulamayı silme, ara ara aç 🙏
> Gördüğün hata ya da önerin olursa uygulamada Ayarlar → Görüş bildir’den yazabilirsin. Teşekkürler!

## 6. Üretime (herkese açık) geçiş

İpucu: Google, testçilerin uygulamayı gerçekten kullanmasına da bakar. 14 gün içinde 1–2 kez testçilere
hatırlatma atın ve en az bir küçük güncelleme (ör. 1.30.1) kapalı teste yükleyin; “geri bildirime göre
geliştirildi” diyebilmek üretim başvurusunu kolaylaştırır.

14 gün dolunca Play Console’da **Kontrol paneli → Üretim erişimine başvur**. Kısa bir anket gelir
(testçilerin geri bildirimi, uygulamanın hazır olduğu vb.). Onay genellikle **7 gün içinde** gelir.
Ardından **Üretim → Yeni sürüm** → aynı AAB’yi seçin → yayınlayın.

### Ön lansman raporu ve yayın sonrası izleme

- **Ön lansman raporu** (Test → Ön lansman raporu): Play, kapalı teste yüklenen her AAB’yi birkaç gerçek
  cihazda otomatik açıp gezer. Raporda “Çökme” ya da “ANR” varsa üretime geçmeden önce bildirin; erişilebilirlik
  önerileri (küçük dokunma alanı, kontrast) engel değildir.
- **Büyük ekranlar:** Uygulama dikey kullanıma göre tasarlandı. Android 16 tabletlerde ve katlanabilirlerde
  yön kilidini yok saydığı için Play Console “büyük ekran kalitesi” önerisi gösterebilir; bu yayını
  engellemez. Telefonlarda dikey kullanım aynen sürer.
- **Android vitals** (Kalite → Android vitals): Google’ın “kötü davranış” eşikleri kullanıcıların yaşadığı
  çökme oranı için **%1,09**, ANR oranı için **%0,47**’dir; aşılırsa uygulama mağazada daha az gösterilir.
  İlk haftalarda haftada bir bakın. Çökme kayıtları R8 eşleme dosyası AAB’de olduğu için okunur gelir.
- **Geliştirici doğrulaması:** Google’ın Android geliştirici doğrulama şartını Play’de yayın yapanlar Play
  Console’daki kimlik doğrulamasıyla karşılar; Console ek bir adım (ör. paket adını hesaba bağlama) isterse
  ekrandaki yönergeyi izleyin.

## 7. Sonraki güncellemeler

1. Kodda değişiklik → GitHub derlemesi otomatik çalışır → yeni `rize-haber-aab-google-play`.
2. Her güncellemede `app.json` içindeki `version` (ör. 1.30.1) ve `android.versionCode` (bir öncekinden
   büyük tam sayı) artırılmalıdır.
3. Play Console → Üretim → Yeni sürüm → AAB’yi yükleyin → sürüm notları → yayınlayın.

**İmza anahtarını kaybetmeyin.** Play Uygulama İmzalama, ilk yüklediğiniz AAB’yi imzalayan anahtarı
“yükleme anahtarı” olarak kaydeder; sonraki tüm sürümler aynı anahtarla imzalanmalıdır.

## 8. İleride para kazanma: şimdiden bilinmesi gerekenler

- **“Ücretsiz” seçimi geri alınamaz.** Ücretsiz yayınlanan uygulama sonradan ücretliye çevrilemez (yalnızca
  yeni paket adıyla, sıfırdan). Reklam, uygulama içi satın alma ve abonelik ise sonradan eklenebilir.
- **Reklam (AdMob) eklenirse** bu dosyadaki beyanlar değişir: Reklamlar → Evet, Reklam kimliği → Evet
  (`AD_ID` engeli kaldırılır), Veri güvenliği → “cihaz kimlikleri” ve “uygulama etkileşimleri” toplanır ve
  reklam ortağıyla paylaşılır; gizlilik politikası ve KVKK/GDPR izin ekranı güncellenir.
- **Satın alma/abonelik eklenirse** Play Console’da ödeme profili (satıcı hesabı) ve vergi bilgileri istenir;
  ödeme Google Play Faturalandırma ile alınır.
- **Veri kaynakları:** Ticari kullanıma geçmeden önce Google Haberler RSS, ESPN ve gold-api.com kullanım
  koşulları yeniden kontrol edilmeli; Open-Meteo koşullarına göre reklamlı/abonelikli uygulama ücretsiz
  kullanımdadır (CC BY 4.0, atıf zorunlu; günde 10.000 istek sınırı).
