/**
 * Çay: yaş çay alım fiyatı, "Çay Hasadı" ve "Çay Bahçem" mini oyunları, hesaplayıcı, yıllara göre fiyatlar ve kaynaklar.
 * Arka planda sabah çay bahçesi sahnesi; içerik cam kartlardadır. Vitrin kartında buharı tüten
 * ince belli çay bardağı bulunur.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { readCafeProgress } from '../cafe/cafePage';
import { CafeGame } from '../components/CafeGame';
import { HeroCard } from '../components/HeroCard';
import { Icon } from '../components/Icon';
import { TeaHarvestGame } from '../components/TeaHarvestGame';
import { pressFeedback } from '../haptics';
import { loopPhase, useLoopClock, useSceneStill, useScrollTopOnShow } from '../components/motion';
import { TeaBackdrop, useTabChrome } from '../components/TabBackdrop';
import { Card, LinkRow, SectionTitle } from '../components/ui';
import { formatDateTr, formatLira, formatNumber, parseKg, yearOverYearChange, type TeaData } from '../tea';
import { BUNDLED_TEA_DATA, fetchRemoteTeaData, loadLocalTeaData } from '../teaData';
import { sanitizeBest } from '../harvest/harvestPage';
import { loadCafeGame, loadTeaGameBest, saveTeaGameBest } from '../storage';
import { TEA_GLASS as G } from '../teaScene';
import { useTheme, tint } from '../theme';

/** Vitrin kartı: üst solda taze yaprak yeşili, alt sağda koyu bahçe yeşili (cam). */
const HERO_GRADIENT = ['rgba(155,232,180,0.28)', 'rgba(6,40,24,0.55)'] as const;

export default function TeaScreen({ active = true }: { active?: boolean }) {
  const scrollRef = useScrollTopOnShow();
  const { colors, fs } = useTheme();
  const chrome = useTabChrome('tea');
  const [data, setData] = useState<TeaData>(BUNDLED_TEA_DATA);
  const [refreshing, setRefreshing] = useState(false);
  const [kgInput, setKgInput] = useState('');
  const controller = useRef<AbortController | null>(null);
  // Oyun: ilk açılışta yüklenir, sonra kapanış animasyonu için bağlı kalır.
  const [gameOpen, setGameOpen] = useState(false);
  const [gameMounted, setGameMounted] = useState(false);
  const [best, setBest] = useState(0);

  // Kafe oyunu: kayıt her açılışta yeniden okunur (sayfa en yeni kaydı seçer).
  const [cafe, setCafe] = useState<{ open: boolean; save: unknown } | null>(null);
  const [cafeProgress, setCafeProgress] = useState<{ day: number; money: number } | null>(null);

  useEffect(() => {
    loadTeaGameBest().then((v) => setBest(sanitizeBest(v)));
    loadCafeGame().then((v) => setCafeProgress(readCafeProgress(v)));
  }, []);

  const openCafe = async () => {
    pressFeedback();
    const save = await loadCafeGame();
    setCafe({ open: true, save });
  };
  const closeCafe = useCallback(() => setCafe((c) => (c ? { ...c, open: false } : c)), []);
  const onCafeSave = useCallback((data: unknown) => setCafeProgress(readCafeProgress(data)), []);

  const openGame = () => {
    pressFeedback();
    setGameMounted(true);
    setGameOpen(true);
  };
  const closeGame = useCallback(() => setGameOpen(false), []);
  const onRecord = useCallback((kg: number) => {
    setBest(kg);
    saveTeaGameBest(kg);
  }, []);

  const refresh = useCallback(async () => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;

    const remote = await fetchRemoteTeaData(c.signal);
    if (c.signal.aborted) return;

    if (remote) setData((current) => (remote.updatedAt >= current.updatedAt ? remote : current));
  }, []);

  useEffect(() => {
    loadLocalTeaData().then((local) =>
      setData((current) => (local.updatedAt > current.updatedAt ? local : current)),
    );
    // Açılışta güncel veriyi indir (veri çekme deseni).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const change = yearOverYearChange(data);
  const kg = parseKg(kgInput);
  const maxPrice = Math.max(...data.history.map((h) => h.pricePerKg));

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: chrome.footer },
        container: { flex: 1, backgroundColor: 'transparent' },
        content: { padding: 16, paddingBottom: 32 },
        card: { backgroundColor: G.surface, borderColor: G.border },
        heroShell: { borderWidth: 1, borderColor: tint(colors, 'rgba(155,232,180,0.32)') },
        heroLabel: { color: G.soft, fontSize: fs(14), fontWeight: '600' },
        heroPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
        heroPrice: { color: G.text, fontSize: fs(48), fontWeight: '800', letterSpacing: -1, flexShrink: 1 },
        heroUnit: { color: G.soft, fontSize: fs(18), fontWeight: '600' },
        badge: {
          alignSelf: 'flex-start',
          backgroundColor: 'rgba(255,255,255,0.14)',
          borderColor: 'rgba(255,255,255,0.24)',
          borderWidth: 1,
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 4,
          marginTop: 6,
        },
        badgeText: { color: G.text, fontSize: fs(13), fontWeight: '700' },
        heroMeta: { color: G.soft, fontSize: fs(13), marginTop: 10, lineHeight: fs(19) },
        label: { fontSize: fs(14), color: G.soft, marginBottom: 8 },
        input: {
          borderWidth: 1,
          borderColor: G.border,
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: fs(18),
          color: G.text,
          backgroundColor: G.input,
        },
        resultRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginTop: 14,
          paddingTop: 12,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: G.divider,
        },
        resultLabel: { fontSize: fs(15), color: G.soft },
        resultValue: { fontSize: fs(26), fontWeight: '800', color: tint(colors, G.accent), flexShrink: 1 },
        hint: { fontSize: fs(12), color: G.faint, marginTop: 8, lineHeight: fs(17) },
        barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
        barYear: { width: fs(48), fontSize: fs(15), fontWeight: '700', color: G.soft },
        barYearCurrent: { color: G.text },
        barTrack: { flex: 1, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.09)', overflow: 'hidden' },
        barFill: { height: '100%', borderRadius: 7, overflow: 'hidden' },
        barValue: { width: fs(92), textAlign: 'right', fontSize: fs(14), fontWeight: '700', color: G.soft },
        barValueCurrent: { color: tint(colors, G.amber) },
        note: { fontSize: fs(14), color: G.text, lineHeight: fs(21) },
        noteRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
        bullet: { color: tint(colors, G.accent), fontSize: fs(14), fontWeight: '800' },
        body: { fontSize: fs(14), color: G.soft, lineHeight: fs(21), marginBottom: 4 },
        updated: { fontSize: fs(12), color: G.faint, textAlign: 'center', marginTop: 16 },
        gameRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
        gameIcon: {
          width: 52,
          height: 52,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tint(colors, 'rgba(155,232,180,0.2)'),
          borderWidth: 1,
          borderColor: tint(colors, 'rgba(155,232,180,0.4)'),
        },
        gameTitle: { color: G.text, fontSize: fs(17), fontWeight: '800' },
        gameText: { color: G.soft, fontSize: fs(13.5), lineHeight: fs(19), marginTop: 2 },
        gameBest: { color: tint(colors, G.amber), fontSize: fs(13), fontWeight: '700', marginTop: 4 },
        gameButton: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: 46,
          marginTop: 14,
          borderRadius: 14,
          backgroundColor: tint(colors, G.accent),
        },
        gameButtonText: { color: '#0E2A18', fontSize: fs(15.5), fontWeight: '900' },
      }),
    [colors, fs, chrome],
  );

  const currentYear = data.current.year;

  return (
    <View style={styles.root}>
      <TeaBackdrop active={active} />
      <ScrollView
        ref={scrollRef}
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[tint(colors, G.accent)]}
            tintColor={tint(colors, G.accent)}
            progressBackgroundColor={chrome.header}
          />
        }
      >
        <HeroCard
          gradient={[tint(colors, HERO_GRADIENT[0]), tint(colors, HERO_GRADIENT[1])]}
          style={styles.heroShell}
          watermark="leaf"
          eyebrow={`ÇAYKUR · ${data.current.year} SEZONU`}
          eyebrowIcon="leaf-outline"
          accessibilityLabel={`${data.current.year} yaş çay alım fiyatı kilogram başına ${formatLira(data.current.pricePerKg)}`}
        >
          <TeaGlass running={active} />
          <Text style={styles.heroLabel}>Yaş Çay Alım Fiyatı</Text>
          <View style={styles.heroPriceRow}>
            <Text style={styles.heroPrice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{formatNumber(data.current.pricePerKg)} ₺</Text>
            <Text style={styles.heroUnit}>/ kg</Text>
          </View>
          {change ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {change.percent >= 0 ? '▲' : '▼'} %{formatNumber(Math.abs(change.percent), 1)} · {change.previous.year}:{' '}
                {formatLira(change.previous.pricePerKg)}
              </Text>
            </View>
          ) : null}
          <Text style={styles.heroMeta}>
            {data.current.announcedBy}
            {'\n'}İlan tarihi: {formatDateTr(data.current.announcedAt)}
          </Text>
        </HeroCard>

        <SectionTitle light hint="Mini oyun · 60 saniye">
          Çay Hasadı
        </SectionTitle>
        <Card style={styles.card}>
          <View style={styles.gameRow}>
            <View style={styles.gameIcon}>
              <Icon name="cut-outline" size={26} color={tint(colors, G.accent)} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.gameTitle}>Filizleri makasla kes</Text>
              <Text style={styles.gameText}>Parmağını çay çalılarının üzerinde sürükle; taze filizi zamanında kes, sepeti doldur.</Text>
              {best > 0 ? <Text style={styles.gameBest}>En iyi hasadın: {formatNumber(best, 1)} kg</Text> : null}
            </View>
          </View>
          <Pressable
            onPress={openGame}
            style={({ pressed }) => [styles.gameButton, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel="Çay Hasadı oyununu aç"
          >
            <Icon name="play" size={17} color="#0E2A18" />
            <Text style={styles.gameButtonText}>Oyna</Text>
          </Pressable>
        </Card>

        <SectionTitle light hint="Mini oyun · kafe işletme">
          Çay Bahçem
        </SectionTitle>
        <Card style={styles.card}>
          <View style={styles.gameRow}>
            <View style={styles.gameIcon}>
              <Icon name="cafe-outline" size={26} color={tint(colors, G.accent)} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.gameTitle}>Kendi çay bahçeni işlet</Text>
              <Text style={styles.gameText}>
                Yamaçların dibindeki bahçende ince belli çay, Rize simidi, Laz böreği ve muhlama ikram et; kazandıkça kafeni büyüt.
              </Text>
              {cafeProgress ? (
                <Text style={styles.gameBest}>
                  Gün {cafeProgress.day} · kasada {formatNumber(cafeProgress.money, 0)} TL
                </Text>
              ) : null}
            </View>
          </View>
          <Pressable
            onPress={openCafe}
            style={({ pressed }) => [styles.gameButton, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel={cafeProgress ? 'Çay Bahçem oyununa devam et' : 'Çay Bahçem oyununu aç'}
          >
            <Icon name="play" size={17} color="#0E2A18" />
            <Text style={styles.gameButtonText}>{cafeProgress ? 'Devam et' : 'Oyna'}</Text>
          </Pressable>
        </Card>

        <SectionTitle light hint="Teslim ettiğiniz yaş çayın tutarını hesaplayın">
          Hesaplayıcı
        </SectionTitle>
        <Card style={styles.card}>
          <Text style={styles.label}>Yaş çay miktarı (kg)</Text>
          <TextInput
            value={kgInput}
            onChangeText={setKgInput}
            placeholder="Örnek: 1250"
            placeholderTextColor={G.faint}
            keyboardType="decimal-pad"
            style={styles.input}
            accessibilityLabel="Yaş çay miktarı, kilogram"
            maxLength={12}
          />
          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Tutar</Text>
            <Text style={styles.resultValue} numberOfLines={1} adjustsFontSizeToFit>
              {kg ? formatLira(kg * data.current.pricePerKg) : '—'}
            </Text>
          </View>
          <Text style={styles.hint}>
            {formatNumber(data.current.pricePerKg)} ₺/kg üzerinden brüt tutardır. Kesintiler, destekler ve ödeme
            koşulları dahil değildir.
          </Text>
        </Card>

        <SectionTitle light>Yıllara göre alım fiyatı</SectionTitle>
        <Card style={styles.card}>
          {data.history.map((h) => {
            const current = h.year === currentYear;
            return (
              <View key={h.year} style={styles.barRow}>
                <Text style={[styles.barYear, current && styles.barYearCurrent]} numberOfLines={1}>
                  {h.year}
                </Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${(h.pricePerKg / maxPrice) * 100}%` }]}>
                    <LinearGradient
                      colors={current ? [tint(colors, '#5FD08F'), tint(colors, G.amber)] : [tint(colors, 'rgba(95,208,143,0.55)'), tint(colors, 'rgba(155,232,180,0.8)')]}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </View>
                </View>
                <Text style={[styles.barValue, current && styles.barValueCurrent]} numberOfLines={1}>
                  {formatLira(h.pricePerKg)}
                </Text>
              </View>
            );
          })}
        </Card>

        {data.notes.length > 0 ? (
          <>
            <SectionTitle light>Bilgi</SectionTitle>
            <Card style={styles.card}>
              {data.notes.map((n) => (
                <View key={n} style={styles.noteRow}>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={[styles.note, { flex: 1 }]}>{n}</Text>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        <SectionTitle light>Kuru çay satış fiyatları</SectionTitle>
        <Card style={styles.card}>
          <Text style={styles.body}>
            ÇAYKUR ürünlerinin güncel satış fiyatları ürüne ve ambalaja göre değişir. Doğru bilgi için resmî
            kaynağı kullanın.
          </Text>
          <LinkRow glass label="ÇAYKUR ürünleri ve fiyatları" url="https://www.caykur.gov.tr" />
        </Card>

        <SectionTitle light>Kaynaklar</SectionTitle>
        <Card style={styles.card}>
          {data.links.map((l) => (
            <LinkRow glass key={l.url} label={l.label} url={l.url} />
          ))}
        </Card>

        <Text style={styles.updated}>Veri güncelleme tarihi: {formatDateTr(data.updatedAt)}</Text>
      </ScrollView>
      {gameMounted ? (
        <TeaHarvestGame visible={gameOpen && active} onClose={closeGame} pricePerKg={data.current.pricePerKg} best={best} onRecord={onRecord} />
      ) : null}
      {cafe ? <CafeGame visible={cafe.open} save={cafe.save} onClose={closeCafe} onSave={onCafeSave} /> : null}
    </View>
  );
}

// ——— Vitrin kartındaki ince belli çay bardağı ve tüten buhar ———

function TeaGlass({ running }: { running: boolean }) {
  const { colors } = useTheme();
  const reduced = useSceneStill();
  const moving = running && !reduced;
  const clock = useLoopClock(3600, moving);
  const wisps = [0, 1, 2].map((i) => {
    const t = loopPhase(clock, 1, i / 3);
    return {
      left: 15 + i * 7,
      translateY: moving ? t.interpolate({ inputRange: [0, 1], outputRange: [0, -26] }) : -8 - i * 4,
      translateX: moving ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, i % 2 ? 3 : -3, 0] }) : 0,
      opacity: moving ? t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.45, 0] }) : 0.3,
    };
  });
  return (
    <View style={glassStyles.wrap} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {wisps.map((w, i) => (
        <Animated.View
          key={i}
          style={[glassStyles.wisp, { left: w.left, opacity: w.opacity, transform: [{ translateY: w.translateY }, { translateX: w.translateX }] }]}
        />
      ))}
      {/* Bardak: geniş ağız, ince bel, dolgun gövde; içinde demli çay */}
      <View style={glassStyles.rim} />
      <View style={glassStyles.upper}>
        <LinearGradient colors={[tint(colors, G.tea[0]), tint(colors, G.tea[1])]} style={[StyleSheet.absoluteFill, { top: 5 }]} />
        <View style={glassStyles.shine} />
      </View>
      <View style={glassStyles.waist}>
        <LinearGradient colors={[tint(colors, G.tea[1]), tint(colors, G.tea[1])]} style={StyleSheet.absoluteFill} />
      </View>
      <View style={glassStyles.lower}>
        <LinearGradient colors={[tint(colors, G.tea[1]), tint(colors, '#5E1A0B')]} style={StyleSheet.absoluteFill} />
      </View>
      <View style={glassStyles.saucer} />
    </View>
  );
}

const glassStyles = StyleSheet.create({
  wrap: { position: 'absolute', top: 4, right: 6, width: 46, height: 88, alignItems: 'center', justifyContent: 'flex-end' },
  wisp: { position: 'absolute', top: 10, width: 3, height: 14, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.7)' },
  rim: { width: 34, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.6)' },
  upper: {
    width: 32,
    height: 27,
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  shine: { position: 'absolute', left: 5, top: 5, width: 3, height: 13, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.4)' },
  waist: { width: 13, height: 3, overflow: 'hidden' },
  lower: {
    width: 22,
    height: 14,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    overflow: 'hidden',
  },
  saucer: { width: 46, height: 5, borderRadius: 3, marginTop: 1, backgroundColor: 'rgba(255,255,255,0.45)' },
});
