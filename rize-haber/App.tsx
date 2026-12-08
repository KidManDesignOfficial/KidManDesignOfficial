import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { RootBoundary, ScreenBoundary } from './src/components/ErrorBoundary';
import { ICON_FONT, Icon, type IconName } from './src/components/Icon';
import { FadeInView } from './src/components/motion';
import { HeaderTitle, TabBar } from './src/components/TabBar';
import { tapFeedback } from './src/haptics';
import { openUrl } from './src/components/ui';
import { FavoritesProvider } from './src/favorites';
import { CLUB_COLORS } from './src/rizespor/names';
import { GLASS } from './src/rizespor/stadium';
import { useRizeSky } from './src/components/RizeScene';
import { useTabChrome } from './src/components/TabBackdrop';
import { MARKET } from './src/economyScene';
import { TEA_GLASS } from './src/teaScene';
import { PRAYER_GLASS, clockPhase, type SkyPhase } from './src/prayerScene';
import DiscoverScreenBase from './src/screens/DiscoverScreen';
import EconomyScreenBase from './src/screens/EconomyScreen';
import NewsScreenBase from './src/screens/NewsScreen';
import PrayerScreenBase from './src/screens/PrayerScreen';
import Onboarding, { hasOnboarded } from './src/screens/Onboarding';
import RizesporScreenBase from './src/screens/RizesporScreen';
import SavedScreenBase from './src/screens/SavedScreen';
import SettingsScreenBase from './src/screens/SettingsScreen';
import TeaScreenBase from './src/screens/TeaScreen';
import WeatherScreenBase from './src/screens/WeatherScreen';
import type { SkyChrome } from './src/weatherScene';
import { loadSettings } from './src/storage';
import { DISCOVER_ENABLED, ThemeProvider, useTheme, type Settings, type TabId, tint } from './src/theme';
import type { WidgetLink } from './src/widgets/links';
import { useWidgetLinks, useWidgetSync } from './src/widgets/useWidgets';
import { usePrayerAlertSync } from './src/usePrayerAlerts';

// Bildirim yanıtı yalnızca telefonda vardır; web önizlemesinde boş döner.
const useNotificationResponse =
  Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse;

// Açılış ekranı, simge yazı tipi ve ayarlar hazır olana kadar görünür kalır; sonra solarak kapanır.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 350 });

type Tab = TabId;

// Ekranlar `memo` ile sarılır: sekme değişince yalnızca görünürlüğü değişen iki ekran yeniden çizilir.
// (Eskiden her dokunuşta arka planda bağlı duran tüm ekranlar baştan çiziliyor, geçiş takılıyordu.)
const NewsScreen = memo(NewsScreenBase);
const SavedScreen = memo(SavedScreenBase);
const RizesporScreen = memo(RizesporScreenBase);
const TeaScreen = memo(TeaScreenBase);
const EconomyScreen = memo(EconomyScreenBase);
const WeatherScreen = memo(WeatherScreenBase);
const DiscoverScreen = memo(DiscoverScreenBase);
const PrayerScreen = memo(PrayerScreenBase);
const SettingsScreen = memo(SettingsScreenBase);

type TabDef = { id: Tab; label: string; icon: IconName; iconActive: IconName; title: string };

const TABS = ([
  { id: 'news', label: 'Haberler', icon: 'newspaper-outline', iconActive: 'newspaper', title: 'Rize Haber' },
  { id: 'rizespor', label: 'Rizespor', icon: 'football-outline', iconActive: 'football', title: 'Çaykur Rizespor' },
  { id: 'tea', label: 'Çay', icon: 'leaf-outline', iconActive: 'leaf', title: 'Çay Fiyatları' },
  { id: 'economy', label: 'Ekonomi', icon: 'trending-up-outline', iconActive: 'trending-up', title: 'Ekonomi' },
  { id: 'weather', label: 'Hava', icon: 'partly-sunny-outline', iconActive: 'partly-sunny', title: 'Hava Durumu' },
  { id: 'prayer', label: 'İmsakiye', icon: 'moon-outline', iconActive: 'moon', title: 'Namaz Vakitleri' },
  { id: 'rize', label: 'Keşfet', icon: 'compass-outline', iconActive: 'compass', title: 'Rize’yi Keşfet' },
] as TabDef[]).filter((t) => DISCOVER_ENABLED || t.id !== 'rize');

export default function App() {
  const [fontsLoaded, fontError] = useFonts(ICON_FONT);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  // Ayarlar açılış ekranı kapanmadan okunur: ilk karede doğru tema ve açılış sekmesi görünür.
  const [stored, setStored] = useState<Partial<Settings> | null>(null);
  useEffect(() => {
    hasOnboarded().then(setOnboarded);
    loadSettings().then(setStored);
  }, []);
  const ready = (fontsLoaded || fontError !== null) && onboarded !== null && stored !== null;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <RootBoundary>
        <ThemeProvider initial={stored}>
          <FavoritesProvider>
            {onboarded ? <Main /> : <Onboarding onDone={() => setOnboarded(true)} />}
          </FavoritesProvider>
        </ThemeProvider>
      </RootBoundary>
    </SafeAreaProvider>
  );
}

function Main() {
  const { colors, fs, settings } = useTheme();
  const startTab = settings.startTab;
  // Dokunulan sekme ve Ayarlar düğmesi: sekme çubuğu ve düğme bunlara ANINDA tepki verir.
  const [pressedTab, setTab] = useState<Tab>(startTab);
  const [settingsPressed, setShowSettings] = useState(false);
  // Ekranın kendisi bir adım geriden gelir (React'in kesintiye uğratılabilen arka plan çizimi):
  // yeni sekme hazırlanırken dokunuşlar ve sekme çubuğu donmaz; art arda dokunuşta yalnızca son sekme çizilir.
  const tab = useDeferredValue(pressedTab);
  const showSettings = useDeferredValue(settingsPressed);
  const [showSaved, setShowSaved] = useState(false);
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);
  const [weatherChrome, setWeatherChrome] = useState<SkyChrome | null>(null);
  // İmsakiye'de içinde bulunulan vaktin göğü (ekran bildirir; ilk karede saate göre tahmin).
  const [prayerPhase, setPrayerPhase] = useState<SkyPhase>(() => clockPhase(Date.now()));
  // Her sekme ilk açıldığında yüklenir: açılış hızlanır, gereksiz ağ isteği ve pil harcanmaz.
  // Bir kez açılan ekran bağlı kalır (veri ve kaydırma konumu korunur).
  const [visited, setVisited] = useState<Set<Tab | 'settings'>>(() => new Set(['news', startTab]));
  const shownNow: Tab | 'settings' = showSettings ? 'settings' : tab;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisited((m) => (m.has(shownNow) ? m : new Set(m).add(shownNow)));
  }, [shownNow]);
  const mounted = (t: Tab | 'settings') => visited.has(t) || shownNow === t;
  const activeTab = TABS.find((t) => t.id === tab)!;

  const goTo = useCallback((t: Tab) => {
    tapFeedback();
    setTab(t);
    setShowSettings(false);
  }, []);
  const openTea = useCallback(() => goTo('tea'), [goTo]);

  useOpenNotifications(goTo, () => setShowSaved(false), setOpenMatchId);

  // Ana ekran widget'ları ve uygulama kısayolları: dokunulan sekmeyi (ve haberi) açar.
  useWidgetSync();
  // Vakit bildirimleri: açılışta, uygulamaya dönünce ve ilçe değişince önümüzdeki 14 gün yeniden kurulur.
  usePrayerAlertSync(settings.prayerDistrictId);
  useWidgetLinks(
    useCallback(
      (link: WidgetLink) => {
        goTo(link.tab);
        if (link.tab === 'news') setShowSaved(false);
        if (link.url) openUrl(link.url, colors);
      },
      [goTo, colors],
    ),
  );

  // Android geri tuşu: önce Ayarlar'ı / Kaydedilenler'i kapat, sonra açılış sekmesine dön.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settingsPressed) {
        setShowSettings(false);
        return true;
      }
      if (showSaved) {
        setShowSaved(false);
        return true;
      }
      if (pressedTab !== startTab) {
        setTab(startTab);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [showSaved, settingsPressed, pressedTab, startTab]);

  const club = tab === 'rizespor' && !showSettings;
  const newsVisible = tab === 'news' && !showSettings;
  const teaVisible = tab === 'tea' && !showSettings;
  const economyVisible = tab === 'economy' && !showSettings;
  // Haberler sekmesi: günün saatine göre Rize manzarası (gündüz / akşam üstü / gece).
  const rizeSky = useRizeSky();
  const weatherVisible = tab === 'weather' && !showSettings;
  const prayerVisible = tab === 'prayer' && !showSettings;
  // Hava sekmesinde başlık ve sekme çubuğu gökyüzünün rengini alır; sahneyle kesintisiz birleşir.
  // Rizespor sekmesinde de aynısı: başlık gece göğüne, sekme çubuğu stadyumun çimine karışır.
  // Haberler, Çay ve Ekonomi sekmelerinde de başlık ve sekme çubuğu kendi sahnelerinin renklerini alır.
  // Ayarlar → Arka planlar'dan başka bir sahne seçildiyse çerçeve o sahnenin renklerini alır.
  const newsChrome = useTabChrome('news', rizeSky);
  const clubChrome = useTabChrome('rizespor');
  const teaChrome = useTabChrome('tea');
  const economyChrome = useTabChrome('economy');
  const prayerChrome = useTabChrome('prayer', undefined, prayerPhase);
  const skyChrome = weatherVisible
    ? weatherChrome
    : club
      ? clubChrome
      : newsVisible
        ? newsChrome
        : teaVisible
          ? teaChrome
          : economyVisible
            ? economyChrome
            : prayerVisible
              ? prayerChrome
              : null;
  const sky = skyChrome?.header ?? null;
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.header },
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
        headerTitle: { flexShrink: 1, color: '#FFFFFF', fontSize: fs(22), fontWeight: '800' },
        headerActions: { flexDirection: 'row', gap: 8 },
        headerButton: {
          minHeight: 36,
          minWidth: 36,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 10,
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.16)',
        },
        headerButtonActive: { backgroundColor: 'rgba(255,255,255,0.32)' },
        headerButtonText: { color: '#FFFFFF', fontSize: fs(14), fontWeight: '700' },
        headerButtonInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
        body: { flex: 1, backgroundColor: colors.background },
        screen: { flex: 1 },
        tabBar: {
          backgroundColor: colors.card,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
        },
        tabLabel: { fontSize: fs(11), fontWeight: '600', color: colors.textMuted },
      }),
    [colors, fs],
  );

  // Seçili sekmenin rengi: sahnesi olan sekmelerde sahnenin vurgusu (tek renk düzeninde seçilen renk).
  const tabAccent = useCallback(
    (id: Tab) =>
      club
        ? tint(colors, GLASS.accent)
        : economyVisible
          ? tint(colors, MARKET.gold)
          : teaVisible
            ? tint(colors, TEA_GLASS.accent)
            : prayerVisible
              ? tint(colors, PRAYER_GLASS.accent)
              : skyChrome
              ? '#FFFFFF'
              : id === 'rizespor'
                ? tint(colors, CLUB_COLORS.green)
                : colors.primary,
    [club, economyVisible, teaVisible, prayerVisible, skyChrome, colors],
  );

  const title = showSettings ? 'Ayarlar' : tab === 'news' && showSaved ? 'Kaydedilenler' : activeTab.title;

  const headerContent = (
    <View style={styles.header}>
      <HeaderTitle title={title} style={styles.headerTitle} />
      <View style={styles.headerActions}>
        {tab === 'news' && !showSettings ? (
          <Pressable
            onPress={() => {
              tapFeedback();
              setShowSaved((v) => !v);
            }}
            style={[styles.headerButton, showSaved && styles.headerButtonActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: showSaved }}
            accessibilityLabel={showSaved ? 'Haberlere dön' : 'Kaydedilen haberler'}
            hitSlop={6}
          >
            <View style={styles.headerButtonInner}>
              <Icon name={showSaved ? 'arrow-back' : 'star'} size={16} color="#FFFFFF" />
              <Text style={styles.headerButtonText}>{showSaved ? 'Haberler' : 'Kayıtlı'}</Text>
            </View>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => {
            tapFeedback();
            setShowSettings((v) => !v);
          }}
          style={[styles.headerButton, settingsPressed && styles.headerButtonActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: settingsPressed }}
          accessibilityLabel={settingsPressed ? 'Ayarları kapat' : 'Ayarlar'}
          hitSlop={6}
        >
          <Icon name={settingsPressed ? 'close' : 'settings-outline'} size={20} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <>
      <StatusBar style="light" />
      {/* Hava ekranında alt çubuk koyu gökyüzü rengindedir: Android gezinme düğmeleri açık renk olur. */}
      <NavigationBar style={skyChrome ? 'light' : 'auto'} />
      <SafeAreaView
        style={[styles.root, sky ? { backgroundColor: sky } : null]} edges={['top', 'left', 'right']}>
        <View style={{ backgroundColor: sky ?? colors.header }}>{headerContent}</View>

        {/* Ekranlar bağlı kalır; sekme değişince yüklenen veri ve kaydırma konumu korunur. */}
        <View style={styles.body}>
          <FadeInView visible={!showSettings && tab === 'news' && !showSaved} style={styles.screen}>
            <ScreenBoundary name="Haberler">
                <NewsScreen active={newsVisible && !showSaved} sky={rizeSky} />
              </ScreenBoundary>
          </FadeInView>
          <FadeInView visible={!showSettings && tab === 'news' && showSaved} style={styles.screen}>
            <ScreenBoundary name="Kaydedilenler">
                <SavedScreen sky={rizeSky} active={newsVisible && showSaved} />
              </ScreenBoundary>
          </FadeInView>
          {mounted('rizespor') ? (
            <FadeInView visible={!showSettings && tab === 'rizespor'} style={styles.screen}>
              <ScreenBoundary name="Rizespor">
                <RizesporScreen openMatchId={openMatchId} active={club} />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
          {mounted('tea') ? (
            <FadeInView visible={teaVisible} style={styles.screen}>
              <ScreenBoundary name="Çay">
                <TeaScreen active={teaVisible} />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
          {mounted('economy') ? (
            <FadeInView visible={economyVisible} style={styles.screen}>
              <ScreenBoundary name="Ekonomi">
                <EconomyScreen active={economyVisible} onOpenTea={openTea} />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
          {mounted('weather') ? (
            <FadeInView visible={weatherVisible} style={styles.screen}>
              <ScreenBoundary name="Hava">
                <WeatherScreen active={weatherVisible} onSkyColors={setWeatherChrome} />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
          {mounted('prayer') ? (
            <FadeInView visible={prayerVisible} style={styles.screen}>
              <ScreenBoundary name="İmsakiye">
                <PrayerScreen active={prayerVisible} onPhase={setPrayerPhase} />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
          {DISCOVER_ENABLED && mounted('rize') ? (
            <FadeInView visible={!showSettings && tab === 'rize'} style={styles.screen}>
              <ScreenBoundary name="Keşfet">
                <DiscoverScreen active={!showSettings && tab === 'rize'} />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
          {mounted('settings') ? (
            <FadeInView visible={showSettings} style={styles.screen}>
              <ScreenBoundary name="Ayarlar">
                <SettingsScreen />
              </ScreenBoundary>
            </FadeInView>
          ) : null}
        </View>

        <TabBar
          tabs={TABS}
          active={settingsPressed ? null : pressedTab}
          onPress={goTo}
          accent={tabAccent}
          idle={skyChrome ? 'rgba(255,255,255,0.62)' : colors.textMuted}
          labelStyle={styles.tabLabel}
          style={[styles.tabBar, skyChrome && { backgroundColor: skyChrome.footer, borderTopColor: 'rgba(255,255,255,0.12)' }]}
        />
      </SafeAreaView>
    </>
  );
}

/**
 * Bildirime dokunulunca: haber bildirimi ise haberi açar; Rizespor bildirimi ise Rizespor
 * sekmesine geçip ilgili maçı açar; vakit bildirimi İmsakiye sekmesini açar.
 */
function useOpenNotifications(goTo: (tab: Tab) => void, closeSaved: () => void, openMatch: (id: string | null) => void) {
  const { colors } = useTheme();
  const response = useNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;

    const data = response.notification.request.content.data ?? {};
    if (data.screen === 'prayer') {
      goTo('prayer');
      return;
    }
    if (data.screen === 'rizespor') {
      goTo('rizespor');
      // Her dokunuş ayrı bir istektir: aynı maç için ikinci bildirim de maçı yeniden açar.
      if (typeof data.matchId === 'string') openMatch(`${data.matchId}#${id}`);
      return;
    }
    goTo('news');
    closeSaved();
    if (typeof data.url === 'string') openUrl(data.url, colors);
  }, [response, goTo, closeSaved, openMatch, colors]);
}
