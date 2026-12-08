#!/usr/bin/env bash
# Uçtan uca emülatör testi (CI → smoke-test işi). Release APK'yı gerçek bir telefon ölçüsünde (1080×1920,
# 420 dpi) kurar ve bir kullanıcının yapacağı gezintiyi yapar:
#
#   1. Soğuk açılış süresi, tanıtım ekranı ve "Tanıtımı geç"
#   2. Altı sekmenin her biri (bağlantıyla) → bekle → ekran görüntüsü → aşağı kaydır → ekran görüntüsü
#   3. Maç Merkezi, Çay Hasadı ve Çay Bahçem oyunları, Ayarlar ve 3B Rize (WebView/WebGL)
#   4. Android geri tuşu: önce açılış sekmesine döner, sonra uygulamayı arka plana alır
#   5. Koyu görünüm, büyük yazı (font_scale 1.3), internetsiz açılış, süreç öldürülüp yeniden açılma
#   6. Rastgele dokunuş testi (monkey, sabit tohum: her çalıştırmada aynı)
#   7. Bellek ölçümü, ana ekran widget kaydı
#
# Başarısızlık koşulları: süreç çöktü (FATAL), ANR, ErrorBoundary devreye girdi ("Bu bölüm açılamadı"),
# JavaScript hatası (E ReactNativeJS), widget kaydı eksik. Ekran görüntüleri ve kayıtlar smoke/ altına yazılır;
# Play mağazası görselleri için de kullanılabilir (1080×1920).
set -u
PKG=com.kidmandesign.rizehaber
ACT="$PKG/.MainActivity"
APK=$(ls apk/*.apk | head -1)
OUT=smoke
mkdir -p "$OUT/ekran"
API=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
FAILS=()
NOTES=()
fail() { echo "❌ $*"; FAILS+=("$*"); }
note() { echo "• $*"; NOTES+=("$*"); }

# ——— yardımcılar ———
shot() { adb exec-out screencap -p > "$OUT/ekran/$1.png" 2>/dev/null || true; }
dump() {
  local i
  for i in 1 2 3; do
    if adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; then
      adb shell cat /sdcard/ui.xml 2>/dev/null | tr '>' '\n' > "$OUT/ui.txt"
      return 0
    fi
    sleep 2
  done
  : > "$OUT/ui.txt"
  return 1
}
# $1: öznitelik (text|content-desc), $2: değer → öğenin merkezine dokun. Bulunamazsa 1 döner.
tap_el() {
  local b
  b=$(grep -F "$1=\"$2\"" "$OUT/ui.txt" | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | head -1)
  [ -n "$b" ] || return 1
  read -r X1 Y1 X2 Y2 <<< "$(echo "$b" | grep -oE '[0-9]+' | tr '\n' ' ')"
  adb shell input tap $(( (X1 + X2) / 2 )) $(( (Y1 + Y2) / 2 ))
}
# Öğeyi bulana kadar en çok $3 kez aşağı kaydır, sonra dokun.
scroll_tap() {
  local i
  for i in $(seq 0 "${3:-6}"); do
    dump
    if tap_el "$1" "$2"; then return 0; fi
    adb shell input swipe 540 1500 540 700 350
    sleep 1
  done
  return 1
}
scroll_down() { adb shell input swipe 540 1500 540 600 400; sleep 1.5; }
alive() { [ -n "$(adb shell pidof "$PKG" | tr -d '\r')" ]; }
foreground() { adb shell dumpsys activity activities 2>/dev/null | grep -E "mResumedActivity|topResumedActivity" | grep -q "$PKG"; }
# Ekranda ErrorBoundary yedeği var mı?
boundary_ok() {
  dump
  if grep -qF 'text="Bu bölüm açılamadı"' "$OUT/ui.txt"; then fail "$1: ErrorBoundary devreye girdi"; return 1; fi
  return 0
}
check_alive() {
  if ! alive; then
    fail "$1: uygulama çöktü"
    adb shell am start -n "$ACT" >/dev/null 2>&1
    sleep 8
  fi
}
go_tab() {
  adb shell am start -n "$ACT" -a android.intent.action.VIEW -d "rizehaber://open?tab=$1" >/dev/null 2>&1
}

echo "===== Cihaz: API $API ====="
# Gerçek bir telefon ölçüsü (varsayılan emülatör ekranı 320×640'tır).
adb shell wm size 1080x1920
adb shell wm density 420
adb shell settings put system font_scale 1.0
adb shell cmd uimode night no >/dev/null 2>&1 || true
# Durum çubuğu demo modu: tam pil, tam sinyal, bildirim simgesi yok; saat cihazın o anki saati (uygulamadaki
# geri sayımlarla tutarlı). Yalnızca ekran görüntülerini temizler, uygulamanın davranışını etkilemez.
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null 2>&1 || true; }
adb shell settings put global sysui_demo_allowed 1 >/dev/null 2>&1 || true
demo enter
demo clock -e hhmm "$(adb shell date +%H%M | tr -d '\r')"
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4
demo network -e mobile show -e datatype none -e level 4
demo notifications -e visible false

adb install -r "$APK" >/dev/null
# Bildirim izni (Android 13+) diyaloğu gezintiyi örtmesin.
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb logcat -c

# ——— 1. Soğuk açılış ———
START=$(adb shell am start -W -n "$ACT" 2>/dev/null | tr -d '\r')
COLD=$(echo "$START" | grep -oE "TotalTime: [0-9]+" | grep -oE "[0-9]+")
note "Soğuk açılış (ilk kurulum, tanıtım ekranı): ${COLD:-?} ms"
sleep 8
shot 00-tanitim
check_alive "Açılış"
dump
if tap_el content-desc "Tanıtımı geç"; then sleep 3; else note "Tanıtım düğmesi bulunamadı (zaten geçilmiş olabilir)"; fi

# ——— 2. Sekmeler ———
N=1
for T in news rizespor tea economy weather prayer; do
  go_tab "$T"
  sleep 10
  shot "$(printf '%02d' $N)-$T"
  boundary_ok "Sekme $T"
  scroll_down
  scroll_down
  shot "$(printf '%02d' $N)-$T-asagi"
  check_alive "Sekme $T"
  N=$((N + 1))
done
# Widget/kısayol bağlantısı uygulama açıkken gelirse (onNewIntent) çökmemeli.
go_tab weather
sleep 3
check_alive "Açıkken gelen bağlantı"

# ——— 3. Alt ekranlar ———
go_tab rizespor
sleep 4
dump
if tap_el content-desc "Maç merkezini aç"; then
  sleep 8
  shot 20-mac-merkezi
  boundary_ok "Maç Merkezi"
  adb shell input keyevent 4
  sleep 2
else
  note "Maç Merkezi düğmesi yok (sıradaki maç verisi gelmemiş olabilir)"
fi
check_alive "Maç Merkezi"

go_tab tea
sleep 3
if scroll_tap content-desc "Çay Hasadı oyununu aç" 6; then
  sleep 12
  shot 21-cay-hasadi
  adb shell input keyevent 4
  sleep 3
  check_alive "Çay Hasadı"
else
  fail "Çay Hasadı düğmesi bulunamadı"
fi
go_tab tea
sleep 2
if scroll_tap content-desc "Çay Bahçem oyununu aç" 6 || tap_el content-desc "Çay Bahçem oyununa devam et"; then
  sleep 12
  shot 22-cay-bahcem
  adb shell input keyevent 4
  sleep 3
  check_alive "Çay Bahçem"
else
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
  if scroll_tap content-desc "3B Rize şehir modelini aç" 10; then
    sleep 45
    shot 25-3b-rize
    adb shell input keyevent 4
    sleep 3
    check_alive "3B Rize"
  else
    fail "3B Rize satırı bulunamadı"
  fi
  dump
  tap_el content-desc "Ayarları kapat" || adb shell input keyevent 4
  sleep 2
else
  fail "Ayarlar düğmesi bulunamadı"
fi

# ——— 4. Geri tuşu ———
go_tab weather
sleep 4
adb shell input keyevent 4
sleep 2
if ! foreground; then fail "Geri tuşu: Hava'dan geri basınca uygulama kapandı (açılış sekmesine dönmeliydi)"; fi
adb shell input keyevent 4
sleep 2
if foreground; then note "Geri tuşu: açılış sekmesinde geri basınca uygulama önde kaldı"; fi
check_alive "Geri tuşu"

# ——— 5. Görünüm ve koşullar ———
adb shell cmd uimode night yes >/dev/null 2>&1 || true
sleep 2
WARM=$(adb shell am start -W -n "$ACT" 2>/dev/null | tr -d '\r' | grep -oE "TotalTime: [0-9]+" | grep -oE "[0-9]+")
note "Sıcak açılış (arka plandan dönüş): ${WARM:-?} ms"
go_tab news
sleep 5
shot 30-koyu-haberler
boundary_ok "Koyu görünüm"
adb shell cmd uimode night no >/dev/null 2>&1 || true

adb shell settings put system font_scale 1.3
sleep 3
for T in news prayer weather; do
  go_tab "$T"
  sleep 5
  shot "31-buyuk-yazi-$T"
  boundary_ok "Büyük yazı / $T"
done
adb shell settings put system font_scale 1.0

# İnternetsiz: uygulama kapatılıp açılır; son veriler görünmeli, çökme olmamalı.
adb shell svc wifi disable
adb shell svc data disable
adb shell am force-stop "$PKG"
sleep 2
adb shell am start -n "$ACT" >/dev/null
sleep 8
for T in news rizespor tea economy weather prayer; do
  go_tab "$T"
  sleep 5
  shot "32-internetsiz-$T"
  boundary_ok "İnternetsiz / $T"
  check_alive "İnternetsiz / $T"
done
adb shell svc wifi enable
adb shell svc data enable

# Süreç arka planda öldürülünce (düşük bellek) yeniden açılış.
adb shell input keyevent 3
sleep 2
adb shell am kill "$PKG"
sleep 2
adb shell am start -n "$ACT" >/dev/null
sleep 8
check_alive "Süreç öldürülüp yeniden açılma"
boundary_ok "Süreç öldürülüp yeniden açılma"

# ——— 6. Rastgele dokunuş testi ———
adb shell am start -n "$ACT" >/dev/null
sleep 3
MONKEY=$(adb shell monkey -p "$PKG" -s 4242 --throttle 200 --pct-syskeys 0 --pct-appswitch 0 --pct-anyevent 0 -v 1500 2>&1 | tr -d '\r')
echo "$MONKEY" > "$OUT/monkey.txt"
if echo "$MONKEY" | grep -qE "// CRASH|NOT RESPONDING"; then
  fail "Rastgele dokunuş testi: çökme ya da ANR (ayrıntı monkey.txt)"
else
  note "Rastgele dokunuş testi: $(echo "$MONKEY" | grep -oE 'Events injected: [0-9]+' | tail -1)"
fi
sleep 3
adb shell am start -n "$ACT" >/dev/null 2>&1
sleep 3
check_alive "Rastgele dokunuş testi"

# ——— 7. Ölçümler ———
MEM=$(adb shell dumpsys meminfo "$PKG" 2>/dev/null | tr -d '\r' | grep -E "TOTAL PSS:|^ +TOTAL " | head -1 | grep -oE "[0-9]+" | head -1)
[ -n "$MEM" ] && note "Bellek (toplam PSS): $((MEM / 1024)) MB"
adb shell dumpsys gfxinfo "$PKG" 2>/dev/null | tr -d '\r' | grep -E "Total frames rendered|Janky frames" | head -2 | while read -r l; do echo "• $l (yazılımsal GPU; bilgi amaçlı)"; done

adb shell dumpsys appwidget > "$OUT/appwidget.txt"
WIDGETS=$(grep -oE "expo\.modules\.rizewidgets\.[A-Za-z]+WidgetProvider" "$OUT/appwidget.txt" | sort -u)
COUNT=$(echo "$WIDGETS" | grep -c WidgetProvider || true)
[ "$COUNT" -ge 5 ] || fail "Widget kaydı eksik ($COUNT/5)"

# ——— Kayıtlar ———
adb logcat -d > "$OUT/logcat.txt"
grep -A15 "FATAL EXCEPTION" "$OUT/logcat.txt" | grep -B2 -A12 "Process: $PKG" > "$OUT/cokmeler.txt" || true
[ -s "$OUT/cokmeler.txt" ] && fail "Çökme kaydı var (cokmeler.txt)"
grep -E "ANR in $PKG" "$OUT/logcat.txt" > "$OUT/anr.txt" || true
[ -s "$OUT/anr.txt" ] && fail "ANR kaydı var"
grep -E " E (ReactNativeJS|unknown:ReactNative|ReactNative)" "$OUT/logcat.txt" > "$OUT/js-hatalari.txt" || true
if [ -s "$OUT/js-hatalari.txt" ]; then
  fail "JavaScript hatası ($(wc -l < "$OUT/js-hatalari.txt") satır)"
  head -40 "$OUT/js-hatalari.txt"
fi
echo "===== JS uyarıları (bilgi) ====="
grep -E " W (ReactNativeJS)" "$OUT/logcat.txt" | sed -E 's/^.* W ReactNativeJS: //' | sort | uniq -c | sort -rn | head -20

echo
echo "===== ÖZET (API $API) ====="
for n in "${NOTES[@]}"; do echo "• $n"; done
echo "Ekran görüntüsü: $(ls "$OUT/ekran" | wc -l)"
if [ ${#FAILS[@]} -gt 0 ]; then
  echo "SONUÇ: ${#FAILS[@]} SORUN"
  for f in "${FAILS[@]}"; do echo "  - $f"; done
  exit 1
fi
echo "SONUÇ: Tüm adımlar geçti"
