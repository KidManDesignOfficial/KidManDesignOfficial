/** Telefonda (Android/iOS) kafe oyununu WebView içinde çalıştırır. Web sürümü: CafeWebView.web.tsx */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';

import type { CafeCommand, CafeMessage } from './cafePage';

// Paketin tür tanımı varsayılan `P = undefined` ile katı modda props'u `never` yapıyor; açıkça örnekliyoruz.
const WebView = RNWebView<object>;
type WebViewRef = RNWebView<object>;

export type CafeWebViewHandle = { send: (cmd: CafeCommand) => void };

type Props = { html: string; onMessage: (m: CafeMessage) => void };

export const CafeWebView = forwardRef<CafeWebViewHandle, Props>(function CafeWebView({ html, onMessage }, ref) {
  const view = useRef<WebViewRef>(null);
  useImperativeHandle(ref, () => ({
    send: (cmd) => view.current?.injectJavaScript(`window.cafeCmd && window.cafeCmd(${JSON.stringify(cmd)}); true;`),
  }));
  return (
    <WebView
      ref={view}
      // Sabit köken: localStorage kaydı açılışlar arasında aynı yerde kalır.
      source={{ html, baseUrl: 'https://localhost/' }}
      originWhitelist={['*']}
      style={styles.web}
      containerStyle={styles.web}
      onMessage={(e: WebViewMessageEvent) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data) as CafeMessage);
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

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: '#4d7f45' } });
