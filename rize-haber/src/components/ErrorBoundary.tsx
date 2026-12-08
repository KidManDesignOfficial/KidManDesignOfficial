/**
 * Çizim hatası güvencesi. Release sürümünde yakalanmayan bir çizim hatası uygulamanın tamamını kapatır;
 * bu sınır hatayı yalnızca ilgili bölümde tutar ve "Yeniden dene" seçeneği sunar.
 *
 * - `ScreenBoundary`: her sekmeyi ayrı sarar; bir sekmedeki hata diğer sekmeleri etkilemez.
 * - `RootBoundary`: en dıştaki güvence (tema sağlayıcısının da dışında; sabit renkler kullanır).
 *
 * Hata, cihaz kaydına (logcat, `ReactNativeJS`) yazılır; emülatör testi bu satırı arar. Kullanıcıya ait
 * hiçbir bilgi kaydedilmez ya da gönderilmez.
 */
import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const ROOT = 'Uygulama';

type Props = { name: string; children: ReactNode; dark?: boolean };
type State = { error: Error | null; tries: number };

class Boundary extends Component<Props, State> {
  state: State = { error: null, tries: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary:${this.props.name}] ${error?.message ?? error}`, info?.componentStack ?? '');
  }

  retry = () => this.setState((s) => ({ error: null, tries: s.tries + 1 }));

  render() {
    // Yeniden denemede alt ağaç sıfırdan kurulur (bozuk durum taşınmaz).
    if (!this.state.error) return <Fragment key={this.state.tries}>{this.props.children}</Fragment>;
    const dark = this.props.dark ?? true;
    return (
      <View style={[styles.box, { backgroundColor: dark ? '#10241A' : '#F4F7F5' }]} accessibilityRole="alert">
        <Text style={[styles.title, { color: dark ? '#FFFFFF' : '#14261C' }]}>Bu bölüm açılamadı</Text>
        <Text style={[styles.body, { color: dark ? 'rgba(255,255,255,0.72)' : '#4A5A50' }]}>
          {this.props.name === ROOT
            ? 'Beklenmeyen bir sorun oluştu. Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın.'
            : 'Beklenmeyen bir sorun oluştu. Diğer bölümler çalışmaya devam ediyor. Sorun sürerse Ayarlar → Görüş bildir’den bize yazabilirsiniz.'}
        </Text>
        <Pressable
          onPress={this.retry}
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.75 }]}
          accessibilityRole="button"
          accessibilityLabel={`${this.props.name} bölümünü yeniden yükle`}
        >
          <Text style={styles.buttonText}>Yeniden dene</Text>
        </Pressable>
      </View>
    );
  }
}

/** Tek bir sekmeyi saran güvence. `name` yalnızca kayıt ve erişilebilirlik etiketi içindir. */
export function ScreenBoundary({ name, children, dark }: Props) {
  return (
    <Boundary name={name} dark={dark}>
      {children}
    </Boundary>
  );
}

/** Uygulamanın en dış güvencesi. */
export function RootBoundary({ children }: { children: ReactNode }) {
  return <Boundary name={ROOT}>{children}</Boundary>;
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 420 },
  button: {
    marginTop: 8,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1B6B3A',
  },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
