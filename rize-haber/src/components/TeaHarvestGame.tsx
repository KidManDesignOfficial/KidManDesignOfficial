/**
 * "Çay Hasadı" mini oyunu (Çay sekmesi). Tam ekran açılır; kurallar `teaGame.ts` içindedir.
 *
 * Parmağınla bahçenin üzerinde sürükle: makas izinden geçen çalıların filizini keser. Açık yeşil
 * (taze) filiz en çok kiloyu verir; genç filizi kesmek boşa gider, kabalaşmış yaprak az kilo verir.
 * 60 saniyede toplanan yaş çay, güncel alım fiyatıyla liraya çevrilir. Sepette kilo biriktikçe işçi
 * tutulabilir: yevmiyesi sepetten düşer, işçi bahçede yürüyüp olgun filizleri kendisi keser.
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
  MAX_WORKERS,
  READY,
  ROUND_SECONDS,
  addCrewCuts,
  addCuts,
  cutAlong,
  grow,
  hire,
  hireCost,
  makeGarden,
  newStroke,
  spawnWorker,
  stageOf,
  stepWorkers,
  verdict,
  workerSpeed,
  type Bush,
  type Cut,
  type Stage,
  type Tally,
  type Worker,
  type WorkerMode,
} from '../teaGame';
import { Icon } from './Icon';
import { useAnimatedValue, useLoopClock, useReducedMotion } from './motion';

type Phase = 'intro' | 'play' | 'done';
type Point = { x: number; y: number };
type Burst = { key: number; x: number; y: number; stage: Stage; kg: number; crew?: boolean };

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
  skin: '#E9BE98',
  basket: '#9C6B3C',
  basketDark: '#6E4724',
  shalwar: '#3B2B4A',
};

/** İşçilerin kıyafetleri: renkli yazma ve elbise (Karadeniz çay toplayıcıları). */
const LOOKS = [
  { dress: '#C0392B', scarf: '#F4D03F', apron: '#F6EFE3' },
  { dress: '#7D3C98', scarf: '#F5B7B1', apron: '#EDE7F6' },
  { dress: '#1F618D', scarf: '#F8C471', apron: '#E8F1F8' },
] as const;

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
  const [workers, setWorkers] = useState<Worker[]>([]);

  // Dokunma olayları en güncel duruma ref'lerden ulaşır (PanResponder bir kez kurulur).
  const phaseRef = useRef<Phase>('intro');
  const bushesRef = useRef<Bush[]>([]);
  const tallyRef = useRef<Tally>(EMPTY_TALLY);
  const workersRef = useRef<Worker[]>([]);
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
    workersRef.current = [];
    setWorkers([]);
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

  // Oyun saati: filizler büyür, işçiler çalışır, süre azalır.
  const running = visible && appActive && phase === 'play';
  const fieldW = size?.w ?? 0;
  useEffect(() => {
    if (!running) return;
    const speed = workerSpeed(fieldW);
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      bushesRef.current = grow(bushesRef.current, dt);
      if (workersRef.current.length) {
        const s = stepWorkers(workersRef.current, bushesRef.current, dt, speed);
        workersRef.current = s.workers;
        bushesRef.current = s.bushes;
        setWorkers(s.workers);
        if (s.cuts.length) {
          tallyRef.current = addCrewCuts(tallyRef.current, s.cuts);
          setTally(tallyRef.current);
          setBursts((b) => [
            ...b.slice(-14),
            ...s.cuts.map((c) => ({ key: ++burstKey.current, x: c.x, y: c.y, stage: c.stage, kg: c.kg, crew: true })),
          ]);
        }
      }
      setBushes(bushesRef.current);
      setLeft((l) => {
        const n = Math.max(0, l - dt);
        if (n === 0) setTimeout(finish, 0);
        return n;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [running, finish, fieldW]);

  // İşçi tut: yevmiye sepetten düşer, işçi bahçenin altından girer.
  const onHire = () => {
    if (phaseRef.current !== 'play' || !size) return;
    const t = hire(tallyRef.current);
    if (!t) return;
    tallyRef.current = t;
    setTally(t);
    workersRef.current = [...workersRef.current, spawnWorker(workersRef.current.length, size.w, size.h)];
    setWorkers(workersRef.current);
    tapFeedback();
  };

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
  const cost = hireCost(tally.workers);
  const canHire = phase === 'play' && cost !== null && tally.kg + 1e-9 >= cost;
  const unit = (bushes[0]?.r ?? 36) * 0.042;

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
            {[...workers]
              .sort((a, b) => a.y - b.y)
              .map((w) => (
                <WorkerView key={w.id} id={w.id} x={w.x} y={w.y} mode={w.mode} facing={w.facing} u={unit} still={reduced || !running} />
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

        {/* İşçi çubuğu: oyun boyunca hep yerinde (bahçe boyutu değişmesin). */}
        <View style={styles.crewBar}>
          <View style={styles.crewHeads} accessibilityLabel={`${tally.workers} işçi, en çok ${MAX_WORKERS}`}>
            {Array.from({ length: MAX_WORKERS }, (_, i) => (
              <Icon key={i} name={i < tally.workers ? 'person' : 'person-outline'} size={17} color={i < tally.workers ? C.gold : 'rgba(255,255,255,0.4)'} />
            ))}
            <Text style={styles.crewText}>İşçi</Text>
          </View>
          <Pressable
            onPress={onHire}
            disabled={!canHire}
            style={({ pressed }) => [styles.hireBtn, !canHire && styles.hireOff, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canHire }}
            accessibilityLabel={cost === null ? 'Ekip tam' : `İşçi tut, yevmiye ${formatNumber(cost, 1)} kilo`}
          >
            {cost !== null && !canHire ? (
              <View style={[styles.hireFill, { width: `${Math.min(1, tally.kg / cost) * 100}%` }]} />
            ) : null}
            <Icon name={cost === null ? 'people' : 'person-add'} size={17} color={canHire ? C.ink : C.soft} />
            <Text style={[styles.hireText, !canHire && { color: C.soft }]}>
              {cost === null ? 'Ekip tam' : `İşçi tut · ${formatNumber(cost, 1)} kg`}
            </Text>
          </Pressable>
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
            <Text style={styles.tip}>
              Sepette kilo biriktikçe <Text style={{ color: C.gold, fontWeight: '800' }}>işçi tut</Text>: yevmiyesi sepetten düşer, sonra senin için
              olgun filizleri toplar. Erken tutan kazanır.
            </Text>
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
            {tally.workers > 0 ? (
              <Text style={styles.tip}>
                {tally.workers} işçin {formatNumber(tally.crewKg, 1)} kg topladı, yevmiyeleri {formatNumber(tally.wages, 1)} kg tuttu
                {tally.crewKg >= tally.wages ? ' (kârlı).' : ' (geç tutuldu, zarar).'}
              </Text>
            ) : null}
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
  const color = burst.crew ? '#FFE3A3' : burst.stage === 'fresh' ? C.white : burst.stage === 'coarse' ? '#F3F0B0' : '#FFD0C0';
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

/**
 * Çay toplayıcı: renkli yazma, sırtında küfe, elinde makas. Konum oyun saatinin adımları arasında
 * yumuşatılır; yürürken bacaklar ve gövde sallanır, keserken kol makası açıp kapar.
 * Ölçüler `u` birimindedir (figür 24u × 40u; ayaklar `x, y` noktasında).
 */
const WorkerView = memo(function WorkerView({
  id,
  x,
  y,
  mode,
  facing,
  u,
  still,
}: {
  id: number;
  x: number;
  y: number;
  mode: WorkerMode;
  facing: 1 | -1;
  u: number;
  still: boolean;
}) {
  const look = LOOKS[id % LOOKS.length];
  const px = useAnimatedValue(x);
  const py = useAnimatedValue(y);
  useEffect(() => {
    if (still) {
      px.setValue(x);
      py.setValue(y);
      return;
    }
    const a = Animated.parallel([
      Animated.timing(px, { toValue: x, duration: TICK_MS, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(py, { toValue: y, duration: TICK_MS, easing: Easing.linear, useNativeDriver: true }),
    ]);
    a.start();
    return () => a.stop();
  }, [x, y, px, py, still]);

  const moving = !still && mode !== 'wait';
  const clock = useLoopClock(mode === 'cut' ? 360 : 460, moving);
  const walking = moving && mode === 'walk';
  const bob = walking ? clock.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -1.4 * u, 0, -1.4 * u, 0] }) : 0;
  const legA = walking ? clock.interpolate({ inputRange: [0, 0.25, 0.5, 1], outputRange: [0, -2.4 * u, 0, 0] }) : 0;
  const legB = walking ? clock.interpolate({ inputRange: [0, 0.5, 0.75, 1], outputRange: [0, 0, -2.4 * u, 0] }) : 0;
  const arm = !moving
    ? '-10deg'
    : clock.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: mode === 'cut' ? ['-75deg', '-35deg', '-75deg'] : ['-22deg', '18deg', '-22deg'],
      });
  const box = (l: number, t: number, w: number, h: number, extra: object = {}) => ({
    position: 'absolute' as const,
    left: l * u,
    top: t * u,
    width: w * u,
    height: h * u,
    ...extra,
  });

  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: -12 * u,
        top: -40 * u,
        width: 24 * u,
        height: 40 * u,
        transform: [{ translateX: px }, { translateY: py }, { scaleX: facing }],
      }}
    >
      <View style={box(3, 37.5, 18, 5, { borderRadius: 3 * u, backgroundColor: 'rgba(0,0,0,0.22)' })} />
      <Animated.View style={[box(8.6, 30, 3.4, 8.5, { borderRadius: 1.5 * u, backgroundColor: C.shalwar }), { transform: [{ translateY: legA }] }]} />
      <Animated.View style={[box(12.6, 30, 3.4, 8.5, { borderRadius: 1.5 * u, backgroundColor: C.shalwar }), { transform: [{ translateY: legB }] }]} />
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, transform: [{ translateY: bob }] }}>
        {/* Sırttaki küfe ve içindeki yaprak */}
        <View style={box(1.6, 11.2, 7.6, 3.6, { borderRadius: 2 * u, backgroundColor: C.fresh })} />
        <View style={box(1, 13, 8.6, 13, { borderRadius: 2 * u, backgroundColor: C.basket, borderWidth: Math.max(1, 0.6 * u), borderColor: C.basketDark })} />
        <View style={box(1.6, 17.5, 7.4, 0.8, { backgroundColor: C.basketDark, opacity: 0.6 })} />
        <View style={box(1.6, 21.5, 7.4, 0.8, { backgroundColor: C.basketDark, opacity: 0.6 })} />
        {/* Elbise ve önlük */}
        <View style={box(7.4, 15.5, 11.2, 15.5, { borderTopLeftRadius: 5 * u, borderTopRightRadius: 5 * u, borderBottomLeftRadius: 2 * u, borderBottomRightRadius: 2 * u, backgroundColor: look.dress })} />
        <View style={box(12.4, 20.5, 6, 9.5, { borderRadius: 1.5 * u, backgroundColor: look.apron, opacity: 0.92 })} />
        {/* Küfe askısı */}
        <View style={box(8.2, 16, 1.4, 9, { borderRadius: 0.7 * u, backgroundColor: C.basketDark })} />
        {/* Baş ve yazma */}
        <View style={box(8.6, 6, 9, 9, { borderRadius: 4.5 * u, backgroundColor: C.skin })} />
        <View style={box(6.4, 8.8, 4.4, 7.6, { borderRadius: 2.2 * u, backgroundColor: look.scarf })} />
        <View style={box(7.6, 4.4, 11, 7, { borderTopLeftRadius: 5.5 * u, borderTopRightRadius: 5.5 * u, borderBottomLeftRadius: 1.2 * u, borderBottomRightRadius: 1.2 * u, backgroundColor: look.scarf })} />
        <View style={box(10, 6.2, 1.4, 1.4, { borderRadius: 0.7 * u, backgroundColor: look.dress, opacity: 0.7 })} />
        <View style={box(13.6, 5.6, 1.4, 1.4, { borderRadius: 0.7 * u, backgroundColor: look.dress, opacity: 0.7 })} />
        <View style={box(15.6, 11.8, 1.3, 1.3, { borderRadius: 0.7 * u, backgroundColor: C.ink })} />
        {/* Kol ve makas: omuzdan döner */}
        <Animated.View
          style={[
            box(14.6, 16.5, 3.2, 9.5, { borderRadius: 1.6 * u, backgroundColor: look.dress }),
            { transform: [{ translateY: -4.75 * u }, { rotate: arm }, { translateY: 4.75 * u }] },
          ]}
        >
          <View style={box(0.1, 7.6, 3, 3, { borderRadius: 1.5 * u, backgroundColor: C.skin })} />
          <Icon name="cut" size={Math.max(8, 6 * u)} color="#E6ECEF" style={{ position: 'absolute', left: -1.5 * u, top: 9 * u, transform: [{ rotate: '90deg' }] }} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
});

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
  crewBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: C.hill[2] },
  crewHeads: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  crewText: { color: C.soft, fontSize: 13, fontWeight: '700', marginLeft: 4 },
  hireBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: C.gold,
    overflow: 'hidden',
  },
  hireOff: { backgroundColor: 'rgba(255,255,255,0.1)' },
  hireFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(242,193,78,0.28)' },
  hireText: { color: C.ink, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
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
