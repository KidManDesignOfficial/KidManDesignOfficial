#!/usr/bin/env bash
# Uçtan uca emülatör testi (CI → smoke-test işi). Release APK'yı gerçek bir telefon ölçüsünde (emülatör
# donanım profili: 1080×1920, 420 dpi) kurar ve bir kullanıcının yapacağı gezintiyi yapar:
#
#   1. Soğuk açılış süresi, tanıtım ekranı ve "Tanıtımı geç"
#   2. Altı sekmenin her biri (bağlantıyla) → bekle → ekran görüntüsü → aşağı kaydır → ekran görüntüsü
#   3. Android geri tuşu: önce açılış sekmesine döner, sonra uygulamayı arka plana alır
#   4. Koyu görünüm, büyük yazı (font_scale 1.3), internetsiz açılış, süreç öldürülüp yeniden açılma
#   5. Maç Merkezi, Çay Hasadı ve Çay Bahçem oyunları, Ayarlar ve 3B Rize (WebView/WebGL)
#   6. Rastgele dokunuş testi (monkey, sabit tohum: her çalıştırmada aynı)
#   7. Bellek ölçümü, ana ekran widget kaydı
#
# Başarısızlık koşulları: süreç çöktü (FATAL), ANR, ErrorBoundary devreye girdi ("Bu bölüm açılamadı"),
# JavaScript hatası (E ReactNativeJS), widget kaydı eksik. Emülatörün kendisi koparsa bu ayrıca "test
# altyapısı" hatası olarak raporlanır ve test beklemeden biter. Ekran görüntüleri ve kayıtlar smoke/ altına
# yazılır; Play mağazası görselleri için de kullanılabilir.
set -u
PKG=com.kidmandesign.rizehaber
ACT="$PKG/.MainActivity"
APK=$(ls apk/*.apk | head -1)
OUT=smoke
# İkinci deneme (altyapı kopması sonrası): ilk denemenin kayıtları ayrı klasörde saklanır.
[ -d "$OUT" ] && mv "$OUT" "smoke-ilk-deneme"
mkdir -p "$OUT/ekran"
FAILS=()
NOTES=()
LOST=0
fail() { echo "❌ $*"; FAILS+=("$*"); }
note() { echo "• $*"; NOTES+=("$*"); }

# ——— yardımcılar ———
# Her adb çağrısı zaman sınırlı: cihaz koparsa adb "waiting for device" ile sonsuza dek beklemesin.
ADB_BIN=$(command -v adb)
ADB_TIMEOUT=90
adb() { timeout "$ADB_TIMEOUT" "$ADB_BIN" "$@"; }
device_ok() { [ "$(timeout 15 "$ADB_BIN" get-state 2>/dev/null | tr -d '\r')" = device ]; }
lost() {
  [ "$LOST" = 1 ] && return
  LOST=1
  fail "Emülatör bağlantısı koptu ($1 sırasında) — test altyapısı sorunu; uygulama çökmesi değil"
}
# Bir test bölümünü çalıştırır; cihaz önceden ya da bölüm sırasında koptuysa kalan bölümler atlanır.
run() {
  [ "$LOST" = 1 ] && return
  device_ok || { lost "$1"; return; }
  echo "——— $1"
  "$2"
  device_ok || lost "$1"
}

shot() { adb exec-out screencap -p > "$OUT/ekran/$1.png" 2>/dev/null || true; }
# Ekran ağacını döker. `uiautomator dump` ekranın ~1 sn boşta kalmasını bekler; saniyelik geri sayım olan
# ekranlarda (Rizespor) bu hiç gerçekleşmez ve araç "could not get idle state" der, ama çıkış kodu yine 0'dır.
# Bu yüzden eski dosya önce silinir ve başarı çıktıdaki "dumped to" ibaresinden anlaşılır.
dump() {
  local i res
  for i in 1 2 3; do
    adb shell rm -f /sdcard/ui.xml >/dev/null 2>&1
    res=$(adb shell uiautomator dump /sdcard/ui.xml 2>&1 | tr -d '\r')
    if echo "$res" | grep -q "dumped to"; then
      adb shell cat /sdcard/ui.xml 2>/dev/null | tr '>' '\n' > "$OUT/ui.txt"
      return 0
    fi
    sleep 1
  done
  : > "$OUT/ui.txt"
  echo "  (ekran ağacı alınamadı: ${res:-yanıt yok})"
  return 1
}
# Bulunamayan öğe için tanı: o anki ekran ağacı ve görüntüsü ayrı dosyaya.
evidence() { cp "$OUT/ui.txt" "$OUT/tani-$1.txt" 2>/dev/null; shot "tani-$1"; }
# dp cinsinden konuma dokun (ekran yoğunluğuna göre piksele çevrilir).
tap_dp() { adb shell input tap $(($1 * DENSITY / 160)) $(($2 * DENSITY / 160)); }
# $1: öznitelik (text|content-desc), $2: değer → öğenin merkezine dokun. Bulunamazsa 1 döner.
tap_el() {
  local b
  b=$(grep -F "$1=\"$2\"" "$OUT/ui.txt" | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | head -1)
  [ -n "$b" ] || return 1
  read -r X1 Y1 X2 Y2 <<< "$(echo "$b" | grep -oE '[0-9]+' | tr '\n' ' ')"
  adb shell input tap $(( (X1 + X2) / 2 )) $(( (Y1 + Y2) / 2 ))
}
# Kaydırma koordinatları ekran ölçüsüne göre (W×H, aşağıda okunur).
swipe_up() { adb shell input swipe $((W / 2)) $((H * ${1:-78} / 100)) $((W / 2)) $((H * ${2:-36} / 100)) 350; }
# Öğeyi bulana kadar en çok $3 kez aşağı kaydır, sonra dokun.
scroll_tap() {
  local i
  for i in $(seq 0 "${3:-6}"); do
    dump
    if tap_el "$1" "$2"; then return 0; fi
    swipe_up 78 36
    sleep 1
  done
  return 1
}
scroll_down() { swipe_up 78 31; sleep 1.5; }
alive() { [ -n "$(adb shell pidof "$PKG" 2>/dev/null | tr -d '\r')" ]; }
foreground() { adb shell dumpsys activity activities 2>/dev/null | grep -E "mResumedActivity|topResumedActivity" | grep -q "$PKG"; }
# Ekranda ErrorBoundary yedeği var mı? (Ekran ağacı alınamayan ekranlarda da kaçmaz: ErrorBoundary yakaladığı
# hatayı console.error ile yazar; sondaki "JavaScript hatası" denetimi bunu yakalar.)
boundary_ok() {
  dump
  if grep -qF 'text="Bu bölüm açılamadı"' "$OUT/ui.txt"; then fail "$1: ErrorBoundary devreye girdi"; return 1; fi
  return 0
}
# Süreç yoksa: cihaz mı koptu, uygulama mı çöktü? İkisini ayırır.
check_alive() {
  alive && return 0
  if ! device_ok; then lost "$1"; return 1; fi
  fail "$1: uygulama çöktü"
  adb shell am start -n "$ACT" >/dev/null 2>&1
  sleep 8
}
go_tab() {
  adb shell am start -n "$ACT" -a android.intent.action.VIEW -d "rizehaber://open?tab=$1" >/dev/null 2>&1
}

# ——— 0. Cihaz hazırlığı ———
API=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
echo "===== Cihaz: API $API ====="
SIZE=$(adb shell wm size | tr -d '\r' | grep -oE '[0-9]+x[0-9]+' | tail -1)
W=${SIZE%x*}; H=${SIZE#*x}
[ -n "$W" ] && [ -n "$H" ] || { W=1080; H=1920; }
DENSITY=$(adb shell wm density | tr -d '\r' | grep -oE '[0-9]+' | tail -1)
note "Ekran: ${W}×${H}, ${DENSITY:-?} dpi ($((W * 160 / ${DENSITY:-160})) dp genişlik)"
DENSITY=${DENSITY:-420}
TZ_DEV=$(adb shell getprop persist.sys.timezone | tr -d '\r')
note "Cihaz saat dilimi: ${TZ_DEV:-?} · WebView: $(adb shell dumpsys webviewupdate 2>/dev/null | tr -d '\r' | grep -oE 'Current WebView package \(name, version\): \([^)]*\)' | grep -oE '[0-9][0-9.]+' | head -1)"
adb shell settings put system font_scale 1.0
# Türkiye'deki telefonlar gibi 24 saat biçimi (durum çubuğu "16:38", "4:38" değil).
adb shell settings put system time_12_24 24 >/dev/null 2>&1 || true
adb shell cmd uimode night no >/dev/null 2>&1 || true
# Durum çubuğu demo modu: tam pil, tam sinyal, bildirim simgesi yok. Saat Türkiye saatidir: uygulama namaz
# vakitlerini ve geri sayımları Türkiye saatine göre gösterir; ekran görüntüsünde ikisi tutarlı olsun (UTC'de
# çalışan API 26 için gerekli; API 34/36 zaten Türkiye saat diliminde açılır ve orada demo saati yok sayılabilir).
# Yalnızca ekran görüntülerini temizler, uygulamanın davranışını etkilemez.
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null 2>&1 || true; }
adb shell settings put global sysui_demo_allowed 1 >/dev/null 2>&1 || true
demo enter
demo clock -e hhmm "$(TZ=Europe/Istanbul date +%H%M)"
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4
demo network -e mobile show -e datatype none -e level 4
demo notifications -e visible false

ADB_TIMEOUT=300 adb install -r "$APK" >/dev/null || fail "APK kurulamadı"
# Bildirim izni (Android 13+) diyaloğu gezintiyi örtmesin.
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb logcat -c
# Günlük baştan sona dosyaya akar (cihazdaki halka tampon uzun testte eski satırları silebilir).
"$ADB_BIN" logcat -v threadtime > "$OUT/logcat.txt" 2>/dev/null &
LOGCAT_PID=$!

# ——— 1. Soğuk açılış ———
step_launch() {
  local start cold
  start=$(adb shell am start -W -n "$ACT" 2>/dev/null | tr -d '\r')
  cold=$(echo "$start" | grep -oE "TotalTime: [0-9]+" | grep -oE "[0-9]+")
  note "Soğuk açılış (ilk kurulum, tanıtım ekranı): ${cold:-?} ms"
  sleep 8
  shot 00-tanitim
  check_alive "Açılış"
  dump
  if tap_el content-desc "Tanıtımı geç"; then sleep 3; else note "Tanıtım düğmesi bulunamadı (zaten geçilmiş olabilir)"; fi
}

# ——— 2. Sekmeler ———
step_tabs() {
  local n=1 t
  for t in news rizespor tea economy weather prayer; do
    go_tab "$t"
    sleep 10
    shot "$(printf '%02d' $n)-$t"
    boundary_ok "Sekme $t"
    scroll_down
    scroll_down
    shot "$(printf '%02d' $n)-$t-asagi"
    check_alive "Sekme $t" || return
    n=$((n + 1))
  done
  # Haber kategorileri (filtre çipleri) — mağaza görseli adayı da üretir.
  go_tab news
  sleep 3
  local c f
  for c in Spor Gündem; do
    case "$c" in Spor) f=spor ;; *) f=gundem ;; esac
    dump
    if tap_el content-desc "$c"; then
      sleep 4
      shot "07-haberler-$f"
      boundary_ok "Haberler / $c"
    else
      note "Haber kategorisi çipi bulunamadı: $c"
    fi
  done
  dump && tap_el content-desc "Tümü"
  # Widget/kısayol bağlantısı uygulama açıkken gelirse (onNewIntent) çökmemeli.
  go_tab weather
  sleep 3
  check_alive "Açıkken gelen bağlantı"
}

# ——— 3. Alt ekranlar ———
step_screens() {
  # Normal kullanım belleği: altı sekme, koyu görünüm, büyük yazı ve internetsiz açılıştan sonra (WebView'sız).
  mem_note "sekmeler gezildikten sonra, WebView'sız"
  go_tab rizespor
  sleep 4
  local opened=0
  if dump; then
    if tap_el content-desc "Maç merkezini aç"; then opened=1; fi
  else
    # Saniyelik geri sayım yüzünden ekran ağacı alınamıyor: maç kartının ortasına (saat yazısı, ≈259 dp;
    # 360 ve 411 dp ekranda ölçüldü) dokunulur. Kartta düğme olmayan bu bölge Maç Merkezi'ni açar.
    tap_dp $((W * 80 / DENSITY)) 259
    opened=2
  fi
  if [ "$opened" -gt 0 ]; then
    sleep 8
    shot 20-mac-merkezi
    if dump && grep -qF 'content-desc="Kapat"' "$OUT/ui.txt"; then
      boundary_ok "Maç Merkezi"
      note "Maç Merkezi açıldı$([ "$opened" = 2 ] && echo ' (konumdan dokunarak)')"
      tap_el content-desc "Kapat" || adb shell input keyevent 4
    else
      evidence mac-merkezi
      note "Maç Merkezi açıldığı doğrulanamadı (tani-mac-merkezi.png)"
      adb shell input keyevent 4
    fi
    sleep 2
  else
    evidence mac-merkezi
    note "Maç Merkezi düğmesi yok (sıradaki maç verisi gelmemiş olabilir)"
  fi
  check_alive "Maç Merkezi" || return

  go_tab tea
  sleep 3
  if scroll_tap content-desc "Çay Hasadı oyununu aç" 6; then
    sleep 12
    shot 21-cay-hasadi
    adb shell input keyevent 4
    sleep 3
    check_alive "Çay Hasadı" || return
  else
    evidence cay-hasadi
    fail "Çay Hasadı düğmesi bulunamadı"
  fi
  go_tab tea
  sleep 2
  if scroll_tap content-desc "Çay Bahçem oyununu aç" 6 || tap_el content-desc "Çay Bahçem oyununa devam et"; then
    sleep 12
    shot 22-cay-bahcem
    adb shell input keyevent 4
    sleep 3
    check_alive "Çay Bahçem" || return
  else
    evidence cay-bahcem
    fail "Çay Bahçem düğmesi bulunamadı"
  fi
  boundary_ok "Çay (oyunlardan sonra)"

  dump
  if tap_el content-desc "Ayarlar"; then
    sleep 4
    shot 23-ayarlar
    boundary_ok "Ayarlar"
    scroll_down
    shot 24-ayarlar-asagi
    if scroll_tap content-desc "3B Rize şehir modelini aç" 16; then
      sleep 45
      shot 25-3b-rize
      adb shell input keyevent 4
      sleep 3
      check_alive "3B Rize" || return
    else
      evidence 3b-rize
      fail "3B Rize satırı bulunamadı (tani-3b-rize.txt/png)"
    fi
    dump
    tap_el content-desc "Ayarları kapat" || adb shell input keyevent 4
    sleep 2
  else
    evidence ayarlar
    fail "Ayarlar düğmesi bulunamadı"
  fi
}

# ——— 4. Geri tuşu ———
step_back() {
  go_tab weather
  sleep 4
  adb shell input keyevent 4
  sleep 2
  if ! foreground; then fail "Geri tuşu: Hava'dan geri basınca uygulama kapandı (açılış sekmesine dönmeliydi)"; fi
  adb shell input keyevent 4
  sleep 2
  if foreground; then note "Geri tuşu: açılış sekmesinde geri basınca uygulama önde kaldı"; fi
  check_alive "Geri tuşu"
}

# ——— 5. Görünüm ve koşullar ———
step_appearance() {
  local warm t
  adb shell cmd uimode night yes >/dev/null 2>&1 || true
  sleep 2
  warm=$(adb shell am start -W -n "$ACT" 2>/dev/null | tr -d '\r' | grep -oE "TotalTime: [0-9]+" | grep -oE "[0-9]+")
  note "Sıcak açılış (arka plandan dönüş): ${warm:-?} ms"
  go_tab news
  sleep 5
  shot 30-koyu-haberler
  boundary_ok "Koyu görünüm"
  adb shell cmd uimode night no >/dev/null 2>&1 || true

  adb shell settings put system font_scale 1.3
  sleep 3
  for t in news prayer weather; do
    go_tab "$t"
    sleep 5
    shot "31-buyuk-yazi-$t"
    boundary_ok "Büyük yazı / $t"
  done
  adb shell settings put system font_scale 1.0
  check_alive "Büyük yazı"
}

# İnternetsiz: uygulama kapatılıp açılır; son veriler görünmeli, çökme olmamalı.
step_offline() {
  local t
  adb shell svc wifi disable
  adb shell svc data disable
  adb shell am force-stop "$PKG"
  sleep 2
  adb shell am start -n "$ACT" >/dev/null
  sleep 8
  for t in news rizespor tea economy weather prayer; do
    go_tab "$t"
    sleep 5
    shot "32-internetsiz-$t"
    boundary_ok "İnternetsiz / $t"
    check_alive "İnternetsiz / $t" || break
  done
  adb shell svc wifi enable
  adb shell svc data enable
}

# Süreç arka planda öldürülünce (düşük bellek) yeniden açılış.
step_kill() {
  adb shell input keyevent 3
  sleep 2
  adb shell am kill "$PKG"
  sleep 2
  adb shell am start -n "$ACT" >/dev/null
  sleep 8
  check_alive "Süreç öldürülüp yeniden açılma" && boundary_ok "Süreç öldürülüp yeniden açılma"
}

# ——— 6. Rastgele dokunuş testi ———
step_monkey() {
  local monkey
  adb shell am start -n "$ACT" >/dev/null
  sleep 3
  monkey=$(ADB_TIMEOUT=900 adb shell monkey -p "$PKG" -s 4242 --throttle 200 --pct-syskeys 0 --pct-appswitch 0 --pct-anyevent 0 -v 1500 2>&1 | tr -d '\r')
  echo "$monkey" > "$OUT/monkey.txt"
  if echo "$monkey" | grep -qE "// CRASH|NOT RESPONDING"; then
    fail "Rastgele dokunuş testi: çökme ya da ANR (ayrıntı monkey.txt)"
  elif echo "$monkey" | grep -q "// Monkey finished"; then
    note "Rastgele dokunuş testi: $(echo "$monkey" | grep -oE 'Events injected: [0-9]+' | tail -1)"
  else
    device_ok || { lost "Rastgele dokunuş testi"; return; }
    fail "Rastgele dokunuş testi tamamlanmadı (ayrıntı monkey.txt)"
  fi
  sleep 3
  adb shell am start -n "$ACT" >/dev/null 2>&1
  sleep 3
  check_alive "Rastgele dokunuş testi"
}

# ——— 7. Ölçümler ———
# Uygulamanın toplam belleği (PSS, MB) özet satırına; $1 ölçümün ne zaman alındığı.
mem_note() {
  local mem
  mem=$(adb shell dumpsys meminfo "$PKG" 2>/dev/null | tr -d '\r' | grep -E "TOTAL PSS:|^ +TOTAL " | head -1 | grep -oE "[0-9]+" | head -1)
  [ -n "$mem" ] && note "Bellek (toplam PSS, $1): $((mem / 1024)) MB"
}
step_measure() {
  local widgets count
  mem_note "test sonunda: 3B, oyunlar ve rastgele dokunuştan sonra"
  adb shell dumpsys gfxinfo "$PKG" 2>/dev/null | tr -d '\r' | grep -E "Total frames rendered|Janky frames" | head -2 | while read -r l; do echo "• $l (yazılımsal GPU; bilgi amaçlı)"; done

  adb shell dumpsys appwidget > "$OUT/appwidget.txt"
  widgets=$(grep -oE "expo\.modules\.rizewidgets\.[A-Za-z]+WidgetProvider" "$OUT/appwidget.txt" | sort -u)
  count=$(echo "$widgets" | grep -c WidgetProvider || true)
  [ "$count" -ge 5 ] || fail "Widget kaydı eksik ($count/5)"
}

# WebView'lı alt ekranlar (oyunlar, 3B) sona yakın: yazılımsal GPU'lu emülatör orada düşerse önceki
# bölümlerin sonuçları yine de alınmış olur.
run "Açılış" step_launch
run "Sekmeler" step_tabs
run "Geri tuşu" step_back
run "Görünüm" step_appearance
run "İnternetsiz" step_offline
run "Süreç öldürme" step_kill
run "Alt ekranlar" step_screens
run "Rastgele dokunuş" step_monkey
run "Ölçümler" step_measure

# ——— Kayıtlar ———
sleep 2
kill "$LOGCAT_PID" 2>/dev/null || true
wait "$LOGCAT_PID" 2>/dev/null || true
# Akış boş kaldıysa cihazdaki tampondan al (zaman sınırlı; cihaz koptuysa elde ne varsa).
[ -s "$OUT/logcat.txt" ] || adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true
grep -A15 "FATAL EXCEPTION" "$OUT/logcat.txt" | grep -B2 -A12 "Process: $PKG" > "$OUT/cokmeler.txt" || true
[ -s "$OUT/cokmeler.txt" ] && fail "Çökme kaydı var (cokmeler.txt)"
grep -E "ANR in $PKG" "$OUT/logcat.txt" > "$OUT/anr.txt" || true
[ -s "$OUT/anr.txt" ] && fail "ANR kaydı var"
# Yalnızca JavaScript katmanının hataları (console.error, yakalanmayan istisna, ErrorBoundary). React Native'in
# yerel katman günlükleri (ReactNativeJNI, unknown:ReactNative) burada sayılmaz; gerçek bir yerel çökme zaten
# FATAL EXCEPTION olarak yukarıda yakalanır.
grep -E " E ReactNativeJS: " "$OUT/logcat.txt" > "$OUT/js-hatalari.txt" || true
if [ -s "$OUT/js-hatalari.txt" ]; then
  fail "JavaScript hatası ($(wc -l < "$OUT/js-hatalari.txt") satır)"
  head -40 "$OUT/js-hatalari.txt"
fi
grep -E " E (ReactNativeJNI|unknown:ReactNative|ReactNative): " "$OUT/logcat.txt" > "$OUT/rn-yerel-gunluk.txt" || true
echo "===== JS uyarıları (bilgi) ====="
grep -E " W ReactNativeJS: " "$OUT/logcat.txt" | sed -E 's/^.* W ReactNativeJS: //' | sort | uniq -c | sort -rn | head -20
echo "===== React Native yerel hata günlüğü (bilgi; $(wc -l < "$OUT/rn-yerel-gunluk.txt") satır) ====="
sed -E 's/^.* E ([A-Za-z:]+): /\1: /' "$OUT/rn-yerel-gunluk.txt" | sort | uniq -c | sort -rn | head -10

echo
echo "===== ÖZET (API $API) ====="
for n in "${NOTES[@]}"; do echo "• $n"; done
echo "Ekran görüntüsü: $(find "$OUT/ekran" -name '*.png' -size +0 | wc -l)"
# Tek sorun emülatörün kopmasıysa (uygulama hatası yok) iş akışı testi temiz bir emülatörde bir kez daha
# dener; kopmadan önce bir uygulama hatası kaydedildiyse yeniden deneme olmaz (hata gizlenmesin).
if [ "$LOST" = 1 ] && [ ${#FAILS[@]} -eq 1 ]; then
  touch "$OUT/ALTYAPI_KOPTU"
  echo "Yalnızca test altyapısı koptu; iş akışı yeniden deneyecek."
fi
if [ ${#FAILS[@]} -gt 0 ]; then
  echo "SONUÇ: ${#FAILS[@]} SORUN"
  for f in "${FAILS[@]}"; do echo "  - $f"; done
  exit 1
fi
echo "SONUÇ: Tüm adımlar geçti"
