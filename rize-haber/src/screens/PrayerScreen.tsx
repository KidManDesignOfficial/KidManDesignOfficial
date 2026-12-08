/**
 * İmsakiye: Diyanet'in Rize için yayımladığı resmî namaz vakitleri.
 *
 * - Üstte ilçe seçimi (Rize'nin 12 ilçesi; Derepazarı, Güneysu ve Kalkandere'de Rize Merkez vakti; seçim kalıcıdır).
 * - Vitrin kartında sıradaki vakte saniye saniye geri sayım ve iki vakit arasındaki ilerleme;
 *   Ramazan'da "İftara kalan" / "Sahurun bitmesine kalan", bayram ve arefe günleri etiketlenir.
 * - Bugünün altı vakti: içinde bulunulan vakit vurgulu, geçmişler sönük.
 * - Aylık imsakiye tablosu (ay ay gezilir) ve Ramazan imsakiyesi (Ramazan yaklaşınca / içindeyken).
 *
 * Arka planda "vakit göğü": gökyüzü içinde bulunulan vakte göre değişir. Geri sayım yalnızca ekran
 * görünürken ve uygulama ön plandayken işler (pil tasarrufu). Tüm saatler Türkiye saatidir.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import { useAppActive } from '../appState';
import { HeroCard } from '../components/HeroCard';
import { Icon, type IconName } from '../components/Icon';
import { useScrollTopOnShow } from '../components/motion';
import { PrayerAlertsCard } from '../components/PrayerAlertsCard';
import { PrayerBackdrop, useTabChrome } from '../components/TabBackdrop';
import { Card, Chip, LinkRow, PrimaryButton, SectionTitle } from '../components/ui';
import { tapFeedback } from '../haptics';
import {
  PRAYER_DISTRICTS,
  PRAYER_KEYS,
  PRAYER_NAMES,
  countdownLabel,
  diyanetUrl,
  timesId,
  formatClock,
  formatCountdown,
  formatDateLong,
  formatDayMonth,
  formatHijri,
  isFriday,
  isRamadan,
  monthDays,
  monthKeys,
  monthTitle,
  occasionOf,
  prayerDistrict,
  prayerState,
  ramadanInfo,
  spokenDuration,
  trDate,
  weekdayShort,
  type PrayerDay,
  type PrayerKey,
} from '../prayer';
import { usePrayerTimes } from '../prayerData';
import { PRAYER_GLASS as G, clockPhase, phaseOf, type SkyPhase } from '../prayerScene';
import { tint, useTheme } from '../theme';

const ICONS: Record<PrayerKey, IconName> = {
  imsak: 'star-outline',
  gunes: 'sunny-outline',
  ogle: 'sunny',
  ikindi: 'partly-sunny-outline',
  aksam: 'cloudy-night-outline',
  yatsi: 'moon-outline',
};

/** Vitrin kartı: üst solda kandil altını, alt sağda gece laciverti (koyu cam; arkadaki gök cisimleri yazıyı bozmasın). */
const HERO_GRADIENT = ['rgba(92,70,24,0.78)', 'rgba(5,9,26,0.86)'] as const;

/** Düzenli aralıkla yenilenen "şimdi" (yalnızca `running` iken). `bump` hemen yeniler. */
function useNow(running: boolean, every: number): [number, () => void] {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    // Ekrana dönüldüğünde saat hemen güncellensin (arka planda geçen süre).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [running, every]);
  const bump = useCallback(() => setNow(Date.now()), []);
  return [now, bump];
}

type Mode = 'ay' | 'ramazan';

export default function PrayerScreen({
  active = true,
  onPhase,
}: {
  /** Ekran görünür mü? Değilse geri sayım, sahne animasyonu ve ağ güncellemesi durur. */
  active?: boolean;
  /** İçinde bulunulan vaktin göğü (üst başlık ve sekme çubuğu aynı renge bürünür). */
  onPhase?: (phase: SkyPhase) => void;
}) {
  const scrollRef = useScrollTopOnShow();
  const { colors, fs, settings, updateSettings } = useTheme();
  const appActive = useAppActive();
  const running = active && appActive;
  const district = prayerDistrict(settings.prayerDistrictId);
  const source = prayerDistrict(timesId(district));
  const { days, refreshing, error, savedAt, refresh } = usePrayerTimes(timesId(district), running);

  // Ekran 30 sn'de bir, vakit girdiği anda da (geri sayım sıfırlanınca) yeniden hesaplanır.
  const [now, bump] = useNow(running, 30_000);
  const state = useMemo(() => prayerState(days, now), [days, now]);
  const today = trDate(now);
  const phase: SkyPhase = state.current ? phaseOf(state.current.key) : clockPhase(now);
  useEffect(() => onPhase?.(phase), [phase, onPhase]);
  const chrome = useTabChrome('prayer', undefined, phase);
  const accent = tint(colors, G.accent);

  const ramadan = useMemo(() => ramadanInfo(days, today), [days, today]);
  const months = useMemo(() => monthKeys(days), [days]);
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const thisMonth = today.slice(0, 7);
  const month = pickedMonth && months.includes(pickedMonth) ? pickedMonth : months.includes(thisMonth) ? thisMonth : (months[0] ?? thisMonth);
  const monthIndex = months.indexOf(month);
  const [pickedMode, setMode] = useState<Mode>('ay');
  const mode: Mode = pickedMode === 'ramazan' && ramadan && ramadan.days.length > 0 ? 'ramazan' : 'ay';
  const tableDays = useMemo(() => (mode === 'ramazan' && ramadan ? ramadan.days : monthDays(days, month)), [mode, ramadan, days, month]);
  // Tablonun kaydırma içindeki konumu (gövdenin konumu + gövde içindeki konumu): Ramazan düğmesi oraya kaydırır.
  const bodyY = useRef(0);
  const tableY = useRef(0);

  const [manual, setManual] = useState(false);
  const onRefresh = useCallback(async () => {
    setManual(true);
    await refresh();
    setManual(false);
  }, [refresh]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: chrome.footer },
        scroll: { flex: 1, backgroundColor: 'transparent' },
        content: { paddingBottom: 32 },
        body: { paddingHorizontal: 16 },
        card: { backgroundColor: G.surface, borderColor: G.border },
        heroShell: { borderWidth: 1, borderColor: tint(colors, 'rgba(242,196,107,0.32)') },
        date: { color: G.text, fontSize: fs(17), fontWeight: '800' },
        hijri: { color: G.soft, fontSize: fs(14), marginTop: 2 },
        occasion: {
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          marginTop: 10,
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          backgroundColor: tint(colors, 'rgba(242,196,107,0.22)'),
          borderWidth: 1,
          borderColor: tint(colors, 'rgba(242,196,107,0.5)'),
        },
        occasionText: { color: G.text, fontSize: fs(13), fontWeight: '800' },
        countLabel: { color: G.soft, fontSize: fs(14), fontWeight: '600', marginTop: 16 },
        count: { color: G.text, fontSize: fs(46), fontWeight: '800', letterSpacing: 0.5, fontVariant: ['tabular-nums'] },
        track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)', marginTop: 12, overflow: 'hidden' },
        fill: { height: '100%', borderRadius: 3, backgroundColor: accent },
        ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
        endText: { color: G.soft, fontSize: fs(12.5), fontWeight: '600', fontVariant: ['tabular-nums'] },
        endNext: { color: accent, fontWeight: '800' },
        empty: { color: G.text, fontSize: fs(15), lineHeight: fs(22), marginTop: 6, marginBottom: 12 },
        // Bugünün vakitleri
        row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 12 },
        rowNow: { backgroundColor: tint(colors, 'rgba(242,196,107,0.16)'), borderWidth: 1, borderColor: tint(colors, 'rgba(242,196,107,0.45)') },
        rowPast: { opacity: 0.5 },
        rowIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
        rowName: { flex: 1, color: G.text, fontSize: fs(16), fontWeight: '700' },
        rowSub: { color: G.soft, fontSize: fs(12), fontWeight: '600', marginTop: 1 },
        nowPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: accent },
        nowPillText: { color: '#1A1405', fontSize: fs(11), fontWeight: '800', letterSpacing: 0.4 },
        rowTime: { color: G.text, fontSize: fs(20), fontWeight: '800', fontVariant: ['tabular-nums'] },
        rowTimeNext: { color: accent },
        tomorrow: { color: G.soft, fontSize: fs(13), marginTop: 8, paddingHorizontal: 10 },
        // Ramazan kartı
        ramTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
        ramTitle: { flex: 1, color: G.text, fontSize: fs(20), fontWeight: '800' },
        ramText: { color: G.soft, fontSize: fs(14), lineHeight: fs(21), marginTop: 6 },
        ramStrong: { color: G.text, fontWeight: '800' },
        ramButton: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          marginTop: 12,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: tint(colors, 'rgba(242,196,107,0.18)'),
          borderWidth: 1,
          borderColor: tint(colors, 'rgba(242,196,107,0.45)'),
        },
        ramButtonText: { color: G.text, fontSize: fs(14), fontWeight: '800' },
        // İmsakiye tablosu
        toggle: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: 'rgba(4,10,24,0.55)', borderWidth: 1, borderColor: G.border, marginBottom: 10 },
        toggleItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 10 },
        toggleOn: { backgroundColor: '#FFFFFF' },
        toggleText: { color: G.soft, fontSize: fs(13.5), fontWeight: '800' },
        toggleTextOn: { color: '#16203A' },
        monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
        monthBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: G.surfaceStrong, borderWidth: 1, borderColor: G.border },
        monthBtnOff: { opacity: 0.3 },
        monthTitle: { color: G.text, fontSize: fs(17), fontWeight: '800' },
        tableCard: { paddingHorizontal: 8, paddingVertical: 8 },
        legend: { color: G.soft, fontSize: fs(12.5), lineHeight: fs(18), marginBottom: 10 },
        status: { fontSize: fs(12), color: G.faint, textAlign: 'center', marginTop: 16 },
        info: { fontSize: fs(14), color: G.soft, lineHeight: fs(21), marginBottom: 8 },
        errorText: { fontSize: fs(13), color: '#FFD6A0', lineHeight: fs(19), marginBottom: 8 },
      }),
    [colors, fs, chrome, accent],
  );

  const t = state.today;
  const next = state.next;
  const current = state.current;
  const occasion = t ? occasionOf(days, t.date) : null;
  const fasting = isRamadan(t);
  const progress =
    current && next ? Math.min(1, Math.max(0, (now - current.at) / Math.max(1, next.at - current.at))) : 0;

  const openRamadan = useCallback(() => {
    tapFeedback();
    setMode('ramazan');
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, bodyY.current + tableY.current - 8), animated: true }));
  }, [scrollRef]);

  const pickDistrict = (id: string) => {
    if (id === district.id) return;
    tapFeedback();
    updateSettings({ prayerDistrictId: id });
  };

  return (
    <View style={styles.root}>
      <PrayerBackdrop active={active} phase={phase} />
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={manual && refreshing}
            onRefresh={onRefresh}
            colors={[accent]}
            tintColor={accent}
            progressBackgroundColor={chrome.header}
          />
        }
      >
        <DistrictChips selected={district.id} onSelect={pickDistrict} />

        <View style={styles.body} onLayout={(e) => (bodyY.current = e.nativeEvent.layout.y)}>
          <HeroCard
            gradient={[tint(colors, HERO_GRADIENT[0]), tint(colors, HERO_GRADIENT[1])]}
            style={styles.heroShell}
            watermark="time-outline"
            eyebrow={district.name.toLocaleUpperCase('tr-TR')}
            eyebrowIcon="location-outline"
            accessibilityLabel={
              next
                ? `${district.name}. ${countdownLabel(next, days)}: ${spokenDuration((next.at - now) / 1000)}. ${PRAYER_NAMES[next.key]} ${formatClock(minuteOf(days, next.date, next.key))}.`
                : `${district.name}. Vakit bilgisi yok.`
            }
          >
            <Text style={styles.date}>{formatDateLong(today)}</Text>
            {t ? <Text style={styles.hijri}>{formatHijri(t.hijri)}</Text> : null}
            {occasion ? (
              <View style={styles.occasion}>
                <Icon name={fasting ? 'moon' : 'sparkles'} size={fs(13)} color={accent} />
                <Text style={styles.occasionText}>{occasion}</Text>
              </View>
            ) : null}
            {next ? (
              <>
                <Text style={styles.countLabel}>{countdownLabel(next, days)}</Text>
                <Countdown target={next.at} running={running} onElapsed={bump} style={styles.count} />
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
                </View>
                <View style={styles.ends}>
                  <Text style={styles.endText}>
                    {current ? `${PRAYER_NAMES[current.key]} ${formatClock(minuteOf(days, current.date, current.key))}` : ''}
                  </Text>
                  <Text style={[styles.endText, styles.endNext]}>
                    {PRAYER_NAMES[next.key]} {formatClock(minuteOf(days, next.date, next.key))}
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.empty}>
                  Bugün için vakit bilgisi bulunamadı. İnternete bağlanınca Diyanet’in güncel vakitleri indirilir.
                </Text>
                <PrimaryButton label={refreshing ? 'İndiriliyor…' : 'Tekrar dene'} onPress={refresh} />
              </>
            )}
          </HeroCard>

          {t ? (
            <>
              <SectionTitle light hint={fasting ? 'İmsak sahurun son vakti, akşam iftar vaktidir' : undefined}>
                Bugünün vakitleri
              </SectionTitle>
              <Card style={styles.card}>
                {PRAYER_KEYS.map((key, i) => {
                  const isNow = current?.date === t.date && current.key === key;
                  const isNext = next?.date === t.date && next.key === key;
                  const past = !isNow && !!current && current.date === t.date && PRAYER_KEYS.indexOf(current.key) > i;
                  const sub = fasting && key === 'imsak' ? 'Sahurun sonu' : fasting && key === 'aksam' ? 'İftar' : null;
                  return (
                    <View
                      key={key}
                      style={[styles.row, isNow && styles.rowNow, past && styles.rowPast]}
                      accessible
                      accessibilityLabel={`${PRAYER_NAMES[key]}${sub ? `, ${sub}` : ''}: ${formatClock(t.times[i])}${isNow ? ', şu anki vakit' : isNext ? ', sıradaki vakit' : ''}`}
                    >
                      <View style={styles.rowIcon}>
                        <Icon name={ICONS[key]} size={18} color={isNow || isNext ? accent : G.text} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowName}>{PRAYER_NAMES[key]}</Text>
                        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
                      </View>
                      {isNow ? (
                        <View style={styles.nowPill}>
                          <Text style={styles.nowPillText}>ŞU AN</Text>
                        </View>
                      ) : null}
                      <Text style={[styles.rowTime, isNext && styles.rowTimeNext]}>{formatClock(t.times[i])}</Text>
                    </View>
                  );
                })}
                {next && next.date !== t.date ? (
                  <Text style={styles.tomorrow}>
                    Yarın imsak {formatClock(minuteOf(days, next.date, 'imsak'))} · güneş {formatClock(minuteOf(days, next.date, 'gunes'))}
                  </Text>
                ) : null}
              </Card>
            </>
          ) : null}

          <SectionTitle light>Bildirim</SectionTitle>
          <PrayerAlertsCard districtId={district.id} style={styles.card} accent={accent} />

          {ramadan && ramadan.days.length > 0 ? (
            <>
              <SectionTitle light>Ramazan</SectionTitle>
              <Card style={styles.card}>
                <View style={styles.ramTitleRow}>
                  <Icon name="moon" size={22} color={accent} />
                  <Text style={styles.ramTitle}>
                    {ramadan.phase === 'upcoming' ? `Ramazan’a ${ramadan.daysLeft} gün` : `Ramazan’ın ${ramadan.day}. günü`}
                  </Text>
                </View>
                <Text style={styles.ramText}>
                  {ramadan.phase === 'upcoming' ? (
                    <>
                      1 Ramazan {ramadan.days[0].hijri.year}: <Text style={styles.ramStrong}>{formatDateLong(ramadan.start)}</Text>
                      {'\n'}İlk sahur (imsak) {formatClock(ramadan.days[0].times[0])} · ilk iftar {formatClock(ramadan.days[0].times[4])}
                    </>
                  ) : (
                    <>
                      Bugün sahur (imsak) <Text style={styles.ramStrong}>{formatClock(ramadan.days[ramadan.day - 1]?.times[0] ?? 0)}</Text> · iftar{' '}
                      <Text style={styles.ramStrong}>{formatClock(ramadan.days[ramadan.day - 1]?.times[4] ?? 0)}</Text>
                    </>
                  )}
                </Text>
                <Pressable onPress={openRamadan} style={({ pressed }) => [styles.ramButton, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <Icon name="calendar-outline" size={16} color={G.text} />
                  <Text style={styles.ramButtonText}>Ramazan imsakiyesi</Text>
                </Pressable>
              </Card>
            </>
          ) : null}

          <View onLayout={(e) => (tableY.current = e.nativeEvent.layout.y)}>
            <SectionTitle light hint={source.id === district.id ? `${district.name} · Diyanet İşleri Başkanlığı` : `${district.name} · ${source.name} vakti (Diyanet)`}>
              İmsakiye
            </SectionTitle>
          </View>
          {ramadan && ramadan.days.length > 0 ? (
            <View style={styles.toggle} accessibilityRole="tablist">
              {(['ay', 'ramazan'] as Mode[]).map((m) => {
                const on = mode === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      tapFeedback();
                      setMode(m);
                    }}
                    style={[styles.toggleItem, on && styles.toggleOn]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                  >
                    <Icon name={m === 'ay' ? 'calendar-outline' : 'moon-outline'} size={15} color={on ? '#16203A' : G.soft} />
                    <Text style={[styles.toggleText, on && styles.toggleTextOn]}>
                      {m === 'ay' ? 'Aylık' : `Ramazan ${ramadan.days[0].hijri.year}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {mode === 'ay' ? (
            <View style={styles.monthBar}>
              <MonthButton dir="back" enabled={monthIndex > 0} onPress={() => setPickedMonth(months[monthIndex - 1])} styles={styles} />
              <Text style={styles.monthTitle} accessibilityRole="header">
                {monthTitle(month)}
              </Text>
              <MonthButton dir="forward" enabled={monthIndex >= 0 && monthIndex < months.length - 1} onPress={() => setPickedMonth(months[monthIndex + 1])} styles={styles} />
            </View>
          ) : (
            <Text style={styles.legend}>
              Altın renkli sütunlar: <Text style={styles.ramStrong}>İmsak</Text> sahurun son vakti,{' '}
              <Text style={styles.ramStrong}>Akşam</Text> iftar vaktidir.
            </Text>
          )}
          <Card style={[styles.card, styles.tableCard]}>
            <ImsakiyeTable days={tableDays} today={today} ramadan={mode === 'ramazan'} accent={accent} />
          </Card>

          <SectionTitle light>Kaynak</SectionTitle>
          <Card style={styles.card}>
            <Text style={styles.info}>
              {source.id === district.id
                ? `Vakitler, Diyanet İşleri Başkanlığı’nın ${district.name} için yayımladığı resmî vakitlerdir.`
                : `Diyanet, ${district.name} için ayrı vakit hesaplamaz; ilçede ${source.name} vakitleri geçerlidir ve burada onlar gösterilir.`}{' '}
              Uygulamada kayıtlı olduğu için internet olmadan da görünür.
            </Text>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <LinkRow glass label={`Diyanet’te ${source.name} vakitleri`} url={diyanetUrl(district)} />
          </Card>

          <Text style={styles.status}>
            {refreshing
              ? 'Diyanet vakitleri denetleniyor…'
              : savedAt
                ? `Son denetim: ${formatDateLong(trDate(savedAt))}`
                : 'Uygulamadaki resmî vakitler gösteriliyor'}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * İlçe şeridi. Açılışta seçili ilçe görünür olsun diye şerit ona kaydırılır (ör. Fındıklı listenin
 * sonlarındadır); sonraki seçimlerde kaydırılmaz, dokunulan çip zaten görünürdür.
 */
function DistrictChips({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} style={chipStyles.scroll} contentContainerStyle={chipStyles.row}>
      {PRAYER_DISTRICTS.map((d) => (
        <View
          key={d.id}
          onLayout={(e) => {
            if (d.id !== selected || placed.current) return;
            placed.current = true;
            ref.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 16), animated: false });
          }}
        >
          <Chip label={d.name} glass selected={d.id === selected} onPress={() => onSelect(d.id)} />
        </View>
      ))}
    </ScrollView>
  );
}

const chipStyles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 8, alignItems: 'center' },
});

/** Bir günün belirli vaktinin dakikası (gün yoksa 0; çağıranlar yalnızca var olan gün için kullanır). */
function minuteOf(days: ReadonlyMap<string, PrayerDay>, date: string, key: PrayerKey): number {
  return days.get(date)?.times[PRAYER_KEYS.indexOf(key)] ?? 0;
}

/** Saniye saniye geri sayım; yalnızca kendisi yeniden çizilir (ekranın geri kalanı değil). */
const Countdown = memo(function Countdown({
  target,
  running,
  onElapsed,
  style,
}: {
  target: number;
  running: boolean;
  /** Vakit girdiğinde: ekran sıradaki vakte geçer. */
  onElapsed: () => void;
  style: StyleProp<TextStyle>;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= target) onElapsed();
    }, 1000);
    return () => clearInterval(id);
  }, [running, target, onElapsed]);
  const left = Math.max(0, Math.ceil((target - now) / 1000));
  return (
    <Text
      style={style}
      // Dar ekranda ya da büyük yazıda "00:30:42" iki satıra bölünmesin; sığmazsa küçülür.
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      accessibilityLabel={spokenDuration(left)}
      accessibilityLiveRegion="none"
    >
      {formatCountdown(left)}
    </Text>
  );
});

function MonthButton({
  dir,
  enabled,
  onPress,
  styles,
}: {
  dir: 'back' | 'forward';
  enabled: boolean;
  onPress: () => void;
  styles: { monthBtn: ViewStyle; monthBtnOff: ViewStyle };
}) {
  return (
    <Pressable
      onPress={() => {
        if (!enabled) return;
        tapFeedback();
        onPress();
      }}
      disabled={!enabled}
      style={[styles.monthBtn, !enabled && styles.monthBtnOff]}
      accessibilityRole="button"
      accessibilityLabel={dir === 'back' ? 'Önceki ay' : 'Sonraki ay'}
      accessibilityState={{ disabled: !enabled }}
      hitSlop={6}
    >
      <Icon name={dir === 'back' ? 'chevron-back' : 'chevron-forward'} size={20} color={G.text} />
    </Pressable>
  );
}

/**
 * İmsakiye tablosu: gün + altı vakit. Bugün altın çerçeveli, geçmiş günler sönük, cumalar kalın.
 * Ramazan görünümünde ilk sütun Ramazan'ın kaçıncı günü olduğunu, imsak ve akşam sütunları altın renkte.
 */
const ImsakiyeTable = memo(function ImsakiyeTable({
  days,
  today,
  ramadan,
  accent,
}: {
  days: readonly PrayerDay[];
  today: string;
  ramadan: boolean;
  accent: string;
}) {
  const { fs } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        head: { flexDirection: 'row', alignItems: 'flex-end', paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: G.divider },
        headText: { flex: 1, textAlign: 'center', color: G.faint, fontSize: fs(11), fontWeight: '800' },
        dayCol: { width: fs(54), paddingLeft: 4 },
        row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderRadius: 10 },
        rowAlt: { backgroundColor: 'rgba(255,255,255,0.04)' },
        rowToday: { backgroundColor: 'rgba(242,196,107,0.16)', borderWidth: 1, borderColor: 'rgba(242,196,107,0.55)' },
        rowPast: { opacity: 0.45 },
        dayNum: { color: G.text, fontSize: fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] },
        daySub: { color: G.soft, fontSize: fs(10.5), fontWeight: '600' },
        daySubFriday: { color: G.text, fontWeight: '800' },
        cell: { flex: 1, textAlign: 'center', color: G.text, fontSize: fs(13), fontWeight: '600', fontVariant: ['tabular-nums'] },
        cellGold: { color: accent, fontWeight: '800' },
        none: { color: G.soft, fontSize: fs(14), textAlign: 'center', paddingVertical: 16 },
      }),
    [fs, accent],
  );
  if (days.length === 0) return <Text style={styles.none}>Bu ay için vakit bilgisi yok.</Text>;
  const gold = (i: number) => ramadan && (i === 0 || i === 4);
  return (
    <View>
      <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={[styles.headText, styles.dayCol, { textAlign: 'left', flex: 0 }]}>{ramadan ? 'Gün' : 'Tarih'}</Text>
        {PRAYER_KEYS.map((k, i) => (
          <Text key={k} style={[styles.headText, gold(i) && { color: accent }]} numberOfLines={1} adjustsFontSizeToFit>
            {PRAYER_NAMES[k]}
          </Text>
        ))}
      </View>
      {days.map((d, r) => {
        const isToday = d.date === today;
        const past = d.date < today;
        const friday = isFriday(d.date);
        const label = ramadan ? `${d.hijri.day}. gün` : `${Number(d.date.slice(8))}`;
        const sub = ramadan ? formatDayMonth(d.date).replace(/^(\d+ \S{3})\S*$/, '$1') : weekdayShort(d.date);
        return (
          <View
            key={d.date}
            style={[styles.row, r % 2 === 1 && styles.rowAlt, isToday && styles.rowToday, past && !isToday && styles.rowPast]}
            accessible
            accessibilityLabel={`${ramadan ? `Ramazan’ın ${d.hijri.day}. günü, ` : ''}${formatDateLong(d.date)}${isToday ? ', bugün' : ''}: ${PRAYER_KEYS.map((k, i) => `${PRAYER_NAMES[k]} ${formatClock(d.times[i])}`).join(', ')}`}
          >
            <View style={styles.dayCol}>
              <Text style={styles.dayNum} numberOfLines={1} adjustsFontSizeToFit>
                {label}
              </Text>
              <Text style={[styles.daySub, friday && !ramadan && styles.daySubFriday]} numberOfLines={1}>
                {sub}
              </Text>
            </View>
            {d.times.map((m, i) => (
              <Text key={i} style={[styles.cell, gold(i) && styles.cellGold]} numberOfLines={1} adjustsFontSizeToFit>
                {formatClock(m)}
              </Text>
            ))}
          </View>
        );
      })}
    </View>
  );
});
