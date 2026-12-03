#!/usr/bin/env bash
# APK'yı emülatöre kurar, açar ve 25 sn sonra hâlâ çalışıyor mu bakar; widget bağlantısını ve
# ana ekran widget'larının sistemde kayıtlı olduğunu denetler. Tanıtımı geçip İmsakiye sekmesini açar,
# vakit bildirimini açıp alarmların kurulduğunu ve deneme bildiriminin sesini denetler.
# Çökme kaydını (logcat) ve ekran görüntülerini smoke/ klasörüne yazar.
set -u
PKG=com.kidmandesign.rizehaber
APK=$(ls apk/*.apk | head -1)
mkdir -p smoke

adb install -r "$APK"
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
sleep 25

# Widget/kısayol bağlantısı: uygulama açıkken gelen rizehaber://open bağlantısı çökertmemeli (onNewIntent yolu).
adb shell am start -n "$PKG/.MainActivity" -a android.intent.action.VIEW -d "rizehaber://open?tab=weather" >/dev/null
sleep 5

adb shell screencap -p /sdcard/ekran.png && adb pull /sdcard/ekran.png smoke/ekran.png

# İlk kurulumda tanıtım ekranı sekmeleri örter: "Tanıtımı geç" düğmesine dokunup İmsakiye sekmesini
# bağlantıyla aç (sekme ilk kez çizilir; vakitler gömülü veriden gelir). Düğme bulunamazsa yalnızca not düşülür.
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
SKIP=$(adb shell cat /sdcard/ui.xml 2>/dev/null | tr '>' '\n' | grep 'content-desc="Tanıtımı geç"' | grep -oE 'bounds="[^"]+"' | head -1)
if [ -n "$SKIP" ]; then
  read -r X1 Y1 X2 Y2 <<< "$(echo "$SKIP" | grep -oE '[0-9]+' | tr '\n' ' ')"
  adb shell input tap $(( (X1 + X2) / 2 )) $(( (Y1 + Y2) / 2 ))
  sleep 3
else
  echo "NOT: tanıtım düğmesi bulunamadı (tanıtım zaten geçilmiş olabilir)"
fi
adb shell am start -n "$PKG/.MainActivity" -a android.intent.action.VIEW -d "rizehaber://open?tab=prayer" >/dev/null
sleep 6
adb shell screencap -p /sdcard/imsakiye.png && adb pull /sdcard/imsakiye.png smoke/ekran-imsakiye.png

# Namaz vakti bildirimi (uçtan uca): izinleri ver, Ayarlar → "Namaz vakti bildirimi" anahtarını aç; sistemde
# alarmların kurulduğunu ve vakit kanalının uygulamanın tınısıyla oluştuğunu denetle. (İmsakiye ekranı geri
# sayım nedeniyle hiç "boşta" olmadığından uiautomator orada döküm alamaz; Ayarlar durağandır.)
center() { # $1: uiautomator özniteliği (ör. content-desc="..."); ekrandaki öğenin ortası ya da boş
  adb shell rm -f /sdcard/ui.xml
  local OUT B
  for _ in 1 2 3; do
    OUT=$(timeout 60 adb shell uiautomator dump /sdcard/ui.xml 2>&1 | tr -d '\r')
    echo "$OUT" | grep -q "dumped to" && break
    sleep 1
  done
  echo "[ui] $1 → $OUT" >&2
  timeout 30 adb shell cat /sdcard/ui.xml > smoke/ui-son.xml 2>/dev/null
  tr '>' '\n' < smoke/ui-son.xml | grep -iE "namaz|bildirim" | grep -oE '(content-desc|text|class)="[^"]*"' | tr '\n' ' ' | cut -c1-600 >&2; echo >&2
  B=$(tr '>' '\n' < smoke/ui-son.xml | grep -F "$1" | grep -oE 'bounds="[^"]+"' | head -1)
  [ -z "$B" ] && return 0
  read -r X1 Y1 X2 Y2 <<< "$(echo "$B" | grep -oE '[0-9]+' | tr '\n' ' ')"
  echo "$(( (X1 + X2) / 2 )) $(( (Y1 + Y2) / 2 ))"
}
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS 2>/dev/null
adb shell appops set "$PKG" SCHEDULE_EXACT_ALARM allow 2>/dev/null
read -r SW_W SW_H <<< "$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr 'x' ' ')"
ALERT_FAIL=""
ALERT_SKIP=""
adb shell am start -n "$PKG/.MainActivity" -a android.intent.action.VIEW -d "rizehaber://open?tab=tea" >/dev/null
sleep 5
GEAR=$(center 'content-desc="Ayarlar"')
SW=""
if [ -n "$GEAR" ]; then
  adb shell input tap $GEAR
  sleep 3
  for _ in 1 2 3 4 5 6 7 8; do
    SW=$(center 'content-desc="Namaz vakti bildirimi"')
    [ -n "$SW" ] && break
    adb shell input swipe $(( SW_W / 2 )) $(( SW_H * 3 / 4 )) $(( SW_W / 2 )) $(( SW_H * 3 / 8 )) 400
    sleep 1
  done
fi
if [ -n "$SW" ]; then
  adb shell input tap $SW
  sleep 8
  adb shell screencap -p /sdcard/bildirim.png && adb pull /sdcard/bildirim.png smoke/ekran-vakit-bildirimi.png
  adb shell dumpsys alarm > smoke/alarm.txt
  ALARMS=$(grep -cE "Alarm\{.*$PKG" smoke/alarm.txt || true)
  echo "===== Vakit bildirimi: sistemde kurulu alarm sayısı: $ALARMS ====="
  [ "$ALARMS" -lt 10 ] && ALERT_FAIL="alarm kurulmadı ($ALARMS)"
  adb shell dumpsys notification --noredact > smoke/bildirim.txt
  CH=$(grep -E "NotificationChannel\{.*mId='namaz-vakti-tini'" smoke/bildirim.txt | head -1)
  echo "Vakit kanalı: ${CH:0:400}"
  if echo "$CH" | grep -q "raw/vakit_tinisi"; then
    echo "Vakit kanalı uygulamanın tınısıyla kurulu."
  else
    ALERT_FAIL="$ALERT_FAIL vakit kanalı/tınısı bulunamadı"
  fi
else
  echo "NOT: Namaz vakti bildirimi anahtarı bulunamadı. Ekrandaki erişilebilirlik etiketleri:"
  grep -oE '(content-desc|text)="[^"]+"' smoke/ui-son.xml 2>/dev/null | sort -u | head -40
  ALERT_SKIP="anahtar bulunamadı"
fi

if ! timeout 20 adb shell true >/dev/null 2>&1; then
  echo "SONUÇ: EMÜLATÖR BAĞLANTISI KOPTU (altyapı). Vakit bildirimi denetlenemedi: ${ALERT_SKIP:-cihaz yok}"
  exit 1
fi
timeout 60 adb logcat -d > smoke/logcat.txt
PID=$(adb shell pidof "$PKG" | tr -d '\r' || true)

echo "===== Hata kayıtları ====="
grep -E "FATAL|AndroidRuntime|ReactNativeJS|Exception|Error:" smoke/logcat.txt | grep -v "^--------- beginning" | head -150

if [ -z "$PID" ]; then
  echo "SONUÇ: UYGULAMA ÇÖKTÜ (açıldıktan sonra süreç kapandı)"
  exit 1
fi

# Ana ekran widget'ları sistemde kayıtlı mı (manifest birleştirmesi ve bilgi dosyaları doğru mu)?
adb shell dumpsys appwidget > smoke/appwidget.txt
WIDGETS=$(grep -oE "expo\.modules\.rizewidgets\.[A-Za-z]+WidgetProvider" smoke/appwidget.txt | sort -u)
echo "===== Kayıtlı widget'lar ====="
echo "$WIDGETS"
COUNT=$(echo "$WIDGETS" | grep -c WidgetProvider || true)
if [ "$COUNT" -lt 5 ]; then
  echo "SONUÇ: WIDGET KAYDI EKSİK ($COUNT/5)"
  exit 1
fi
[ -n "$ALERT_SKIP" ] && echo "UYARI: Vakit bildirimi uçtan uca denetlenemedi: $ALERT_SKIP"
if [ -n "$ALERT_FAIL" ]; then
  echo "SONUÇ: VAKİT BİLDİRİMİ HATALI: $ALERT_FAIL"
  exit 1
fi
echo "SONUÇ: Uygulama açık ve çalışıyor (pid $PID)"
