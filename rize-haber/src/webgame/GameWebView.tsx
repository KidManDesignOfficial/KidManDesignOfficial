/**
 * Canvas mini oyunlarını (Çay Bahçem, Çay Hasadı) telefonda WebView içinde çalıştırır.
 * Web sürümü: GameWebView.web.tsx. Sayfa `window[commandFn](komut)` ile komut alır, iletileri JSON olarak yollar.
 */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';

// Paketin tür tanımı varsayılan `P = undefined` ile katı modda props'u `never` yapıyor; açıkça örnekliyoruz.
const WebView = RNWebView<object>;
type WebViewRef = RNWebView<object>;

export type GameWebViewHandle = { send: (cmd: object) => void };

type Props = {
  html: string;
  /** Sayfadaki komut işlevinin adı (ör. "cafeCmd"). */
  commandFn: string;
  /** Erişilebilirlik ve iframe başlığı. */
  title: string;
  background: string;
  onMessage: (m: unknown) => void;
};

export const GameWebView = forwardRef<GameWebViewHandle, Props>(function GameWebView({ html, commandFn, background, onMessage }, ref) {
  const view = useRef<WebViewRef>(null);
  useImperativeHandle(ref, () => ({
    send: (cmd) => {
      const fn = JSON.stringify(commandFn);
      view.current?.injectJavaScript(`window[${fn}] && window[${fn}](${JSON.stringify(cmd)}); true;`);
    },
  }));
  return (
    <WebView
      ref={view}
      // Sabit köken: localStorage kaydı açılışlar arasında aynı yerde kalır.
      source={{ html, baseUrl: 'https://localhost/' }}
      originWhitelist={['*']}
      style={[styles.web, { backgroundColor: background }]}
      containerStyle={[styles.web, { backgroundColor: background }]}
      onMessage={(e: WebViewMessageEvent) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data));
        } catch {
          // yok say
        }
      }}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      androidLayerType="hardware"
      allowsInlineMediaPlayback={false}
      mediaPlaybackRequiresUserAction={false}
      textZoom={100}
      // Oyun sayfası hiçbir yere gitmez; beklenmedik gezinme engellenir.
      onShouldStartLoadWithRequest={(r: WebViewNavigation) => r.url.startsWith('https://localhost') || r.url === 'about:blank'}
    />
  );
});

const styles = StyleSheet.create({ web: { flex: 1 } });
