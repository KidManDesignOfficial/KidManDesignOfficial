# Rize Haber – Gizlilik Politikası

**Yürürlük tarihi:** 8 Aralık 2026

Rize Haber, Rize’nin haberlerini, hava durumunu, yaş çay alım fiyatını, döviz ve altın fiyatlarını,
Çaykur Rizespor maç bilgilerini ve namaz vakitlerini sunan bağımsız bir mobil uygulamadır. Bu metin, uygulamanın hangi verileri
nasıl kullandığını açıklar.

## Özet

- **Hesap yok, kayıt yok.** Uygulama ad, e-posta, telefon numarası gibi kişisel bilgi istemez.
- **Reklam ve analitik yok.** Kullanım takibi, reklam kimliği veya üçüncü taraf analitik aracı kullanılmaz.
- **Konum izni yok.** Uygulama telefonun konumunu okumaz ve konum izni istemez. Hava durumu için ilçeyi
  veya köyü listeden siz seçersiniz; köy listesi uygulamanın içindedir, arama internete gönderilmez. Hava
  tahmini isteğinde yalnızca seçtiğiniz yerin (ilçe, köy veya yayla) bilinen koordinatı gönderilir.
- **Verileriniz telefonunuzda kalır.** Ayarlarınız ve kaydettikleriniz yalnızca cihazınızda saklanır.

## Cihazınızda saklanan bilgiler

Aşağıdakiler yalnızca telefonunuzun uygulama depolamasında tutulur, hiçbir sunucuya gönderilmez:

- Görünüm ayarları (açık/koyu görünüm, renk, renk düzeni, sekme arka planları, yazı boyutu, açılış sekmesi), varsayılan hava durumu konumu ve namaz vakitleri için seçtiğiniz ilçe
- Kaydettiğiniz haberler
- Bildirim tercihleriniz (namaz vakti bildirimi için seçtiğiniz vakitler ve ses dahil)
- Çevrimdışı kullanım için son indirilen haber, hava durumu, çay fiyatı, döviz/altın, Rizespor ve namaz vakti verileri
- Açtığınız oyunların (Çay Hasadı, Çay Bahçem) ilerlemesi ve 3B Rize harita verisinin son indirilen sürümü
- Ana ekran widget’larında gösterilen son veriler (haber başlıkları, hava, kurlar, maç bilgisi ve görünüm
  renkleri). Bunlar yalnızca sizin eklediğiniz widget’larda, telefonunuzun ana ekranında görünür; ana
  ekranınızı gören herkesin de görebileceğini unutmayın. Widget’ı kaldırmak için ana ekranda üzerine basılı tutun.

Uygulamayı kaldırdığınızda bu bilgilerin tamamı silinir. Kaydedilen haberleri Ayarlar’dan da silebilirsiniz.
Telefonunuzda Android’in kendi yedeklemesi açıksa bu bilgiler, diğer uygulamalarınızınki gibi Google
hesabınıza yedeklenebilir ve uygulamayı yeniden kurduğunuzda geri gelebilir. Bu yedek Google tarafından sizin
hesabınızda tutulur; geliştirici bu yedeğe erişemez. Yedeklemeyi telefonunuzun Ayarlar → Google → Yedekleme
bölümünden yönetebilirsiniz.

## Uygulamanın bağlandığı servisler

Uygulama, içerik göstermek için aşağıdaki herkese açık servislerden veri **okur**. Bu isteklerde sizi
tanımlayan bir bilgi gönderilmez; ancak her internet bağlantısında olduğu gibi, ilgili servis IP adresiniz
gibi standart bağlantı bilgilerini kendi politikasına göre kaydedebilir.

| Servis | Ne için |
|---|---|
| Google Haberler (`news.google.com`) | Haber başlıkları |
| Open-Meteo (`api.open-meteo.com`) | Hava durumu |
| ESPN (`site.web.api.espn.com`) | Rizespor fikstür, skor, puan durumu ve kadro |
| GitHub (`raw.githubusercontent.com`) | Güncel yaş çay alım fiyatı dosyası ve 3B Rize harita verisinin güncel sürümü |
| Türkiye Cumhuriyet Merkez Bankası (`www.tcmb.gov.tr`) | Döviz kurları |
| gold-api.com (`api.gold-api.com`) | Ons altın fiyatı (gram altın telefonda hesaplanır) |
| Ezan Vakti API’leri (`ezanvakti.imsakiyem.com`, yedek olarak `ezanvakti.emushaf.net`) | Diyanet İşleri Başkanlığı’nın yayımladığı namaz vakitleri; istekte yalnızca seçtiğiniz ilçenin Diyanet kodu gönderilir |
| jsDelivr (`cdn.jsdelivr.net`) | Yalnızca Ayarlar → Önizleme → 3B Rize açıldığında: 3B çizim kitaplığı (three.js). Harita verisi OpenStreetMap ve AWS Terrain Tiles kaynaklıdır ve uygulamanın içindedir |

Bir habere veya kaynağa dokunduğunuzda ilgili sayfa telefonunuzun tarayıcısında açılır; o sayfaların gizlilik uygulamaları kendi sahiplerinin sorumluluğundadır.

## Bildirimler

Haber, maç hatırlatması, skor ve namaz vakti bildirimleri **telefonunuzda** oluşturulur. Namaz vakti
bildirimleri, uygulamada kayıtlı resmî vakitlere göre telefonun alarm servisiyle önceden kurulur; bunun için
ağa veri gönderilmez. Uygulama bunun için bir
bildirim sunucusu ya da cihaz kimliği kullanmaz. Bildirimleri Ayarlar’dan veya telefonunuzun
ayarlarından istediğiniz zaman kapatabilirsiniz.

## İzinler

| İzin | Neden |
|---|---|
| İnternet | İçerik indirmek için |
| Bildirim | Yalnızca siz açarsanız; haber, maç ve namaz vakti bildirimleri için |
| Alarmlar ve hatırlatıcılar | Yalnızca namaz vakti bildirimini açar ve bu izni verirseniz; bildirimin vakit girdiği dakikada çalması için |
| Titreşim | Dokunsal geri bildirim ve gol anı için (Ayarlar’dan kapatılabilir) |
| Ses ayarları | Yalnızca isteğe bağlı yağmur sesini çalmak için; mikrofon kullanılmaz |
| Arka planda çalışma / açılışta başlama | Açtığınız bildirimlerin ve ana ekrana eklediğiniz widget’ların uygulama kapalıyken de güncellenebilmesi için |

Ana ekran widget’ları ve uygulama kısayolları için ek bir izin istenmez.

## Çocukların gizliliği

Uygulama çocuklara yönelik değildir ve hiçbir yaş grubundan bilerek kişisel veri toplamaz.

## Bağımsızlık beyanı

Rize Haber; herhangi bir kamu kurumu (Diyanet İşleri Başkanlığı dahil), Çaykur Rizespor, ÇAYKUR veya haber kaynaklarıyla bağlantılı
değildir. Gösterilen resmî bilgiler ilgili kurumların yayımladığı kaynaklardan derlenir ve kaynak
bağlantılarıyla sunulur.

## Değişiklikler ve iletişim

Bu politika güncellenirse yürürlük tarihi değiştirilir. Soru ve görüşleriniz için:

- **Geliştirici:** KIDMAN
- **E-posta:** cikskral03@gmail.com
- Uygulamada **Ayarlar → İletişim** veya **Ayarlar → Görüş bildir**
