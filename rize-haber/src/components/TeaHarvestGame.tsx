/**
 * "Çay Hasadı" mini oyunu (Çay sekmesi). Tam ekran açılır; kurallar `teaGame.ts` içindedir.
 *
 * Parmağınla bahçenin üzerinde sürükle: makas izinden geçen çalıların filizini keser. Açık yeşil
 * (taze) filiz en çok kiloyu verir; genç filizi kesmek boşa gider, kabalaşmış yaprak az kilo verir.
 * 60 saniyede toplanan yaş çay, güncel alım fiyatıyla liraya çevrilir.
 *
 * Başarım: çalılar düz View'larla çizilir ve büyüme 0,05'lik adımlarla çizime yansır (memo); oyun
 * saati yalnızca oyun sürerken ve uygulama ön plandayken işler.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppActive } from '../appState';
import { pressFeedback, successFeedback, tapFeedback } from '../haptics';
import { formatLira, formatNumber } from '../tea';
import {
  COARSE,
  EMPTY_TALLY,
  READY,
  ROUND_SECONDS,
  addCuts,
  cutAlong,
  grow,
  makeGarden,
  newStroke,
  stageOf,
  verdict,
  type Bush,
  type Cut,
  type Stage,
  type Tally,
} from '../teaGame';
import { Icon } from './Icon';
import { useAnimatedValue, useReducedMotion } from './motion';

type Phase = 'intro' | 'play' | 'done';
type Point = { x: number; y: number };
type Burst = { key: number; x: number; y: number; stage: Stage; kg: number };

const TICK_MS = 100;
const TRAIL = 9;

const C = {
  sky: ['#CFE8EF', '#EEF5E2'] as const,
  hill: ['#4E9A58', '#2E7440', '#1D5631'] as const,
  soil: '#6B4A2E',
  body: '#1F6A3B',
  bodyLight: '#2C8148',
  young: '#5E9E5F',
  fresh: '#B4F06E',
  freshTip: '#D9FFA0',
  coarse: '#8E8F3A',
  ink: '#0E2A18',
  panel: 'rgba(8,32,18,0.86)',
  white: '#FFFFFF',
  soft: 'rgba(255,255,255,0.78)',
  gold: '#F2C14E',
  warn: '#FF8A65',
};

const STAGE_COLOR: Record<Stage, string> = { young: C.young, fresh: C.fresh, coarse: C.coarse };

export function TeaHarvestGame({
  visible,
  onClose,
  pricePerKg,
  best,
  onRecord,
}: {
  visible: boolean;
  onClose: () => void;
  pricePerKg: number;
  best: number;
  onRecord: (kg: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reduced = useReducedMotion();

  const [phase, setPhase] = useState<Phase>('intro');
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [bushes, setBushes] = useState<Bush[]>([]);
  const [tally, setTally] = useState<Tally>(EMPTY_TALLY);
  const [left, setLeft] = useState(ROUND_SECONDS);
  const [trail, setTrail] = useState<Point[]>([]);
  const [finger, setFinger] = useState<{ p: Point; angle: number } | null>(null);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [record, setRecord] = useState(false);

  // Dokunma olayları en güncel duruma ref'lerden ulaşır (PanResponder bir kez kurulur).
  const phaseRef = useRef<Phase>('intro');
  const bushesRef = useRef<Bush[]>([]);
  const tallyRef = useRef<Tally>(EMPTY_TALLY);
  const strokeRef = useRef(newStroke());
  const lastRef = useRef<Point | null>(null);
  const burstKey = useRef(0);
  const seed = useRef(1);
  const bestRef = useRef(best);
  useEffect(() => {
    bestRef.current = best;
  }, [best]);

  const plant = useCallback((w: number, h: number) => {
    seed.current = (seed.current * 7919 + Date.now()) % 2147483647 || 1;
    const g = makeGarden(w, h, seed.current, { top: 12 });
    bushesRef.current = g;
    setBushes(g);
  }, []);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (size && Math.abs(size.w - w) < 1 && Math.abs(size.h - h) < 1) return;
    setSize({ w, h });
    plant(w, h);
  };

  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const start = () => {
    pressFeedback();
    if (size) plant(size.w, size.h);
    tallyRef.current = EMPTY_TALLY;
    setTally(EMPTY_TALLY);
    setLeft(ROUND_SECONDS);
    setBursts([]);
    setRecord(false);
    setPhaseBoth('play');
  };

  const finish = useCallback(() => {
    setPhaseBoth('done');
    setFinger(null);
    setTrail([]);
    lastRef.current = null;
    const kg = Math.round(tallyRef.current.kg * 10) / 10;
    if (kg > bestRef.current) {
      setRecord(true);
      onRecord(kg);
    }
    successFeedback();
  }, [onRecord]);

  // Açılınca giriş ekranı; kapanınca oyun durur.
  useEffect(() => {
    if (!visible) {
      phaseRef.current = 'intro';
      // Modal kapanınca bir sonraki açılış giriş ekranından başlasın.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhase('intro');
    }
  }, [visible]);

  // Oyun saati: filizler büyür, süre azalır.
  const running = visible && appActive && phase === 'play';
  useEffect(() => {
    if (!running) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      bushesRef.current = grow(bushesRef.current, dt);
      setBushes(bushesRef.current);
      setLeft((l) => {
        const n = Math.max(0, l - dt);
        if (n === 0) setTimeout(finish, 0);
        return n;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [running, finish]);

  const handleMove = useCallback((p: Point) => {
    const a = lastRef.current ?? p;
    lastRef.current = p;
    setTrail((t) => [...t.slice(-(TRAIL - 1)), p]);
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) setFinger({ p, angle: (Math.atan2(dy, dx) * 180) / Math.PI });
    else setFinger((f) => (f ? { ...f, p } : { p, angle: 0 }));
    const stroke = strokeRef.current;
    const { bushes: next, cuts } = cutAlong(bushesRef.current, a, p, stroke);
    if (!cuts.length) return;
    bushesRef.current = next;
    setBushes(next);
    tallyRef.current = addCuts(tallyRef.current, cuts, stroke);
    setTally(tallyRef.current);
    setBursts((b) => [
      ...b.slice(-14),
      ...cuts.map((c: Cut) => ({ key: ++burstKey.current, x: c.x, y: c.y, stage: c.stage, kg: c.kg })),
    ]);
    if (cuts.some((c) => c.stage === 'fresh')) tapFeedback();
    else pressFeedback();
  }, []);

  // Dokunma: bahçe alanı yanıtlayıcıdır; içindeki çizimler dokunma almaz (konum alana göredir).
  const at = (e: GestureResponderEvent): Point => ({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
  const endStroke = () => {
    lastRef.current = null;
    setFinger(null);
    setTrail([]);
  };
  const touch = {
    onStartShouldSetResponder: () => phaseRef.current === 'play',
    onMoveShouldSetResponder: () => phaseRef.current === 'play',
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      strokeRef.current = newStroke();
      lastRef.current = null;
      handleMove(at(e));
    },
    onResponderMove: (e: GestureResponderEvent) => {
      if (phaseRef.current === 'play') handleMove(at(e));
    },
    onResponderRelease: endStroke,
    onResponderTerminate: endStroke,
  };

  const removeBurst = useCallback((key: number) => setBursts((b) => b.filter((x) => x.key !== key)), []);

  const secs = Math.ceil(left);
  const hurry = phase === 'play' && secs <= 10;
  const kgText = `${formatNumber(tally.kg, 1)} kg`;

  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <LinearGradient colors={C.sky} style={StyleSheet.absoluteFill} />
        <Hills />

        {/* Üst şerit: kapat, süre, sepet */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Oyunu kapat" hitSlop={8}>
            <Icon name="close" size={22} color={C.ink} />
          </Pressable>
          <View style={[styles.pill, hurry && styles.pillHurry]} accessibilityLabel={`Kalan süre ${secs} saniye`}>
            <Icon name="time-outline" size={17} color={hurry ? C.white : C.ink} />
            <Text style={[styles.pillText, hurry && { color: C.white }]}>{secs} sn</Text>
          </View>
          <View style={styles.pill} accessibilityLabel={`Toplanan ${kgText}`}>
            <Icon name="basket-outline" size={17} color={C.ink} />
            <Text style={styles.pillText}>{kgText}</Text>
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${(left / ROUND_SECONDS) * 100}%` }, hurry && { backgroundColor: C.warn }]} />
        </View>

        {/* Bahçe: dokunmalar yalnızca bu alana gelir; içindekiler dokunma almaz. */}
        <View style={styles.field} onLayout={onLayout} {...touch}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {size ? <Terraces bushes={bushes} width={size.w} /> : null}
            {bushes.map((b) => (
              <BushView key={b.id} x={b.x} y={b.y} r={b.r} g={Math.round(b.growth * 20) / 20} />
            ))}
            {trail.map((p, i) => {
              const k = (i + 1) / trail.length;
              const d = 4 + 8 * k;
              return <View key={i} style={[styles.trail, { left: p.x - d / 2, top: p.y - d / 2, width: d, height: d, borderRadius: d / 2, opacity: 0.15 + 0.6 * k }]} />;
            })}
            {bursts.map((b) => (
              <CutBurst key={b.key} burst={b} reduced={reduced} onDone={removeBurst} />
            ))}
            {finger ? (
              <View style={[styles.scissors, { left: finger.p.x - 22, top: finger.p.y - 22, transform: [{ rotate: `${finger.angle}deg` }] }]}>
                <Icon name="cut" size={30} color={C.white} />
              </View>
            ) : null}
          </View>
        </View>

        {phase === 'intro' ? (
          <Overlay bottom={insets.bottom}>
            <Text style={styles.title}>Çay Hasadı</Text>
            <Text style={styles.body}>
              Parmağını çalıların üzerinde sürükle, makasla filizleri kes. {ROUND_SECONDS} saniyede ne kadar yaş çay toplarsın?
            </Text>
            <View style={styles.legend}>
              <Legend color={C.young} title="Genç" text="Bekle, boşa gider" />
              <Legend color={C.fresh} title="Taze" text="Hemen kes!" />
              <Legend color={C.coarse} title="Kaba" text="Az kilo verir" />
            </View>
            <Text style={styles.tip}>İpucu: Tek hamlede birden çok taze çalı kesersen seri yaparsın, kilo artar.</Text>
            {best > 0 ? <Text style={styles.best}>En iyi hasadın: {formatNumber(best, 1)} kg</Text> : null}
            <Pressable onPress={start} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Icon name="cut-outline" size={19} color={C.ink} />
              <Text style={styles.primaryText}>Hasada başla</Text>
            </Pressable>
          </Overlay>
        ) : null}

        {phase === 'done' ? (
          <Overlay bottom={insets.bottom}>
            <Text style={styles.eyebrow}>HASAT BİTTİ</Text>
            {record ? (
              <View style={styles.record}>
                <Icon name="trophy" size={15} color={C.ink} />
                <Text style={styles.recordText}>Yeni rekor!</Text>
              </View>
            ) : null}
            <Text style={styles.score}>{kgText}</Text>
            <Text style={styles.body}>
              yaş çay ≈ <Text style={{ color: C.gold, fontWeight: '800' }}>{formatLira(tally.kg * pricePerKg)}</Text>
              {'  '}({formatNumber(pricePerKg)} ₺/kg alım fiyatıyla)
            </Text>
            <View style={styles.stats}>
              <Stat value={tally.fresh} label="taze" color={C.fresh} />
              <Stat value={tally.coarse} label="kaba" color={C.coarse} />
              <Stat value={tally.early} label="erken" color={C.young} />
              <Stat value={tally.bestStreak} label="en iyi seri" color={C.gold} />
            </View>
            <Text style={styles.tip}>{verdict(tally)}</Text>
            {!record && best > 0 ? <Text style={styles.best}>En iyi hasadın: {formatNumber(best, 1)} kg</Text> : null}
            <View style={styles.row}>
              <Pressable onPress={onClose} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                <Text style={styles.secondaryText}>Kapat</Text>
              </Pressable>
              <Pressable onPress={start} style={({ pressed }) => [styles.primary, styles.flex, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                <Icon name="refresh" size={18} color={C.ink} />
                <Text style={styles.primaryText}>Tekrar oyna</Text>
              </Pressable>
            </View>
          </Overlay>
        ) : null}

        <View style={{ height: insets.bottom, backgroundColor: C.hill[2] }} />
      </View>
    </Modal>
  );
}

// ——— Çizim parçaları ———

/** Arkadaki sisli dağlar (Rize yamaçları). */
function Hills() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.mount, { left: -120, top: 40, width: 380, height: 380, backgroundColor: '#8FB8A0' }]} />
      <View style={[styles.mount, { right: -140, top: 70, width: 420, height: 420, backgroundColor: '#7FAE8E' }]} />
      <LinearGradient colors={['rgba(78,154,88,0)', C.hill[0], C.hill[1], C.hill[2]]} locations={[0, 0.12, 0.55, 1]} style={[StyleSheet.absoluteFill, { top: 110 }]} />
      {/* Yamaçtan yükselen sabah sisi */}
      <LinearGradient
        colors={['rgba(238,245,226,0)', 'rgba(238,245,226,0.55)', 'rgba(238,245,226,0)']}
        style={{ position: 'absolute', left: 0, right: 0, top: 90, height: 150 }}
      />
    </View>
  );
}

/** Her sıranın altındaki teras: toprak yol ve çim şeridi. */
const Terraces = memo(function Terraces({ bushes, width }: { bushes: readonly Bush[]; width: number }) {
  const rows = useMemo(() => {
    const m = new Map<number, { y: number; r: number }>();
    for (const b of bushes) if (!m.has(b.row)) m.set(b.row, { y: b.y, r: b.r });
    return [...m.values()];
  }, [bushes]);
  return (
    <>
      {rows.map(({ y, r }, i) => (
        <View key={i} style={{ position: 'absolute', left: 0, width, top: y + r * 0.42 }}>
          <View style={{ height: r * 0.34, backgroundColor: 'rgba(20,70,36,0.35)' }} />
          <View style={{ height: 3, backgroundColor: C.soil, opacity: 0.55 }} />
        </View>
      ))}
    </>
  );
});

/** Çay çalısı: koyu yeşil gövde ve üstünde büyüyen filiz örtüsü. */
const BushView = memo(function BushView({ x, y, r, g }: { x: number; y: number; r: number; g: number }) {
  const stage = stageOf(g);
  const amount = Math.min(g, COARSE) / COARSE;
  const capH = r * (0.16 + 0.46 * amount);
  const capW = r * 2 * (0.62 + 0.26 * amount);
  const top = y - r * 0.5;
  return (
    <>
      <View style={{ position: 'absolute', left: x - r * 1.02, top: y + r * 0.3, width: r * 2.04, height: r * 0.42, borderRadius: r, backgroundColor: 'rgba(0,0,0,0.2)' }} />
      <View style={{ position: 'absolute', left: x - r, top, width: r * 2, height: r * 1.12, borderRadius: r, backgroundColor: C.body, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: r * 0.25, top: r * 0.08, width: r * 1.1, height: r * 0.55, borderRadius: r, backgroundColor: C.bodyLight }} />
      </View>
      <View
        style={{
          position: 'absolute',
          left: x - capW / 2,
          top: top - capH * 0.55,
          width: capW,
          height: capH,
          borderTopLeftRadius: capW / 2,
          borderTopRightRadius: capW / 2,
          borderBottomLeftRadius: capH / 2,
          borderBottomRightRadius: capH / 2,
          backgroundColor: STAGE_COLOR[stage],
        }}
      />
      {stage === 'fresh' ? (
        // İki yaprak bir tomurcuk: taze filizin uçları.
        [-0.45, 0, 0.45].map((k) => (
          <View
            key={k}
            style={{
              position: 'absolute',
              left: x + k * capW * 0.7 - 3,
              top: top - capH * 0.55 - 7,
              width: 6,
              height: 12,
              borderRadius: 4,
              backgroundColor: C.freshTip,
              transform: [{ rotate: `${k * 40}deg` }],
            }}
          />
        ))
      ) : stage === 'young' && g >= READY - 0.15 ? (
        // Olgunlaşmak üzere: küçük bir ipucu.
        <View style={{ position: 'absolute', left: x - 3, top: top - capH * 0.55 - 5, width: 6, height: 8, borderRadius: 3, backgroundColor: C.fresh, opacity: 0.6 }} />
      ) : null}
    </>
  );
});

/** Kesim anı: uçuşan yapraklar ve "+0,5 kg" yazısı. */
function CutBurst({ burst, reduced, onDone }: { burst: Burst; reduced: boolean; onDone: (key: number) => void }) {
  const t = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: reduced ? 500 : 750, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() =>
      onDone(burst.key),
    );
  }, [t, reduced, onDone, burst.key]);
  const label = burst.stage === 'young' ? 'erken!' : `+${formatNumber(burst.kg, 2)} kg`;
  const color = burst.stage === 'fresh' ? C.white : burst.stage === 'coarse' ? '#F3F0B0' : '#FFD0C0';
  const leaves = reduced || burst.stage === 'young' ? [] : [-1, -0.35, 0.35, 1];
  return (
    <>
      {leaves.map((k) => (
        <Animated.View
          key={k}
          style={{
            position: 'absolute',
            left: burst.x - 4,
            top: burst.y - 7,
            width: 8,
            height: 14,
            borderRadius: 5,
            backgroundColor: STAGE_COLOR[burst.stage],
            opacity: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.9, 0] }),
            transform: [
              { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, k * 34] }) },
              { translateY: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -30, -14] }) },
              { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${k * 220}deg`] }) },
            ],
          }}
        />
      ))}
      <Animated.Text
        style={[
          styles.burstText,
          {
            left: burst.x - 50,
            top: burst.y - 34,
            color,
            opacity: t.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
            transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -26] }) }],
          },
        ]}
      >
        {label}
      </Animated.Text>
    </>
  );
}

function Overlay({ children, bottom }: { children: React.ReactNode; bottom: number }) {
  return (
    <View style={[styles.overlay, { paddingBottom: bottom + 20 }]}>
      <View style={styles.panel}>{children}</View>
    </View>
  );
}

function Legend({ color, title, text }: { color: string; title: string; text: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendTitle}>{title}</Text>
      <Text style={styles.legendText}>{text}</Text>
    </View>
  );
}

function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.hill[2] },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
    marginRight: 'auto',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.82)',
  },
  pillHurry: { backgroundColor: C.warn },
  pillText: { color: C.ink, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  progressTrack: { height: 4, marginHorizontal: 16, borderRadius: 2, backgroundColor: 'rgba(14,42,24,0.15)', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#2E7440' },
  field: { flex: 1 },
  mount: { position: 'absolute', borderRadius: 999, opacity: 0.55 },
  trail: { position: 'absolute', backgroundColor: C.white },
  scissors: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14,42,24,0.45)',
  },
  burstText: {
    position: 'absolute',
    width: 100,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 4,
  },
  overlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end', paddingHorizontal: 16, backgroundColor: 'rgba(5,20,10,0.25)' },
  panel: { backgroundColor: C.panel, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  eyebrow: { color: C.soft, fontSize: 12.5, fontWeight: '800', letterSpacing: 1 },
  title: { color: C.white, fontSize: 26, fontWeight: '900' },
  score: { color: C.white, fontSize: 46, fontWeight: '900', letterSpacing: -1, marginTop: 2 },
  body: { color: C.soft, fontSize: 15, lineHeight: 21, marginTop: 6 },
  tip: { color: C.soft, fontSize: 13.5, lineHeight: 19, marginTop: 12 },
  best: { color: C.gold, fontSize: 13.5, fontWeight: '700', marginTop: 8 },
  legend: { flexDirection: 'row', gap: 8, marginTop: 14 },
  legendItem: { flex: 1, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.07)' },
  legendDot: { width: 22, height: 12, borderTopLeftRadius: 11, borderTopRightRadius: 11, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  legendTitle: { color: C.white, fontSize: 14, fontWeight: '800', marginTop: 6 },
  legendText: { color: C.soft, fontSize: 12, marginTop: 2 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: C.fresh,
    marginTop: 16,
  },
  primaryText: { color: C.ink, fontSize: 16.5, fontWeight: '900' },
  secondary: {
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  secondaryText: { color: C.white, fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: C.gold,
  },
  recordText: { color: C.ink, fontSize: 13, fontWeight: '900' },
  stats: { flexDirection: 'row', marginTop: 14, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.07)', paddingVertical: 10 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { color: C.soft, fontSize: 12, marginTop: 2 },
});
