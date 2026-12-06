/**
 * "Çay Bahçem" kafe oyununun tam ekran penceresi. Oyun HTML5 Canvas sayfasıdır (src/cafe/cafePage.ts);
 * bu bileşen onu açar, güvenli alan boşluklarını ve duraklatmayı iletir, kaydı AsyncStorage'a yedekler
 * ve titreşimi uygulamanın ayarına göre çalar.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppActive } from '../appState';
import { CafeWebView, type CafeWebViewHandle } from '../cafe/CafeWebView';
import { cafeHtml, type CafeMessage } from '../cafe/cafePage';
import { pressFeedback, successFeedback, tapFeedback } from '../haptics';
import { saveCafeGame } from '../storage';
import { useReducedMotion } from './motion';

type Props = {
  visible: boolean;
  /** Açılışta okunan kayıt (sayfa, kendi localStorage kaydıyla karşılaştırıp yenisini kullanır). */
  save: unknown;
  onClose: () => void;
  /** Her kayıtta çağrılır (Çay sekmesindeki karttaki gün/kasa için). */
  onSave: (data: unknown) => void;
};

export function CafeGame({ visible, save, onClose, onSave }: Props) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const active = useAppActive();
  const web = useRef<CafeWebViewHandle>(null);
  const ready = useRef(false);
  // Sayfa yalnızca açılışta kurulur; kayıt sonradan sayfanın içinde ilerler.
  const html = useMemo(() => cafeHtml({ save }), [save]);

  const sendInsets = useCallback(() => {
    web.current?.send({ type: 'insets', top: insets.top, bottom: insets.bottom, reduced });
  }, [insets.top, insets.bottom, reduced]);

  useEffect(() => {
    if (ready.current) sendInsets();
  }, [sendInsets]);

  // Uygulama arka plana geçince oyun durur (sayfa o an kaydeder).
  useEffect(() => {
    if (ready.current) web.current?.send({ type: active ? 'resume' : 'pause' });
  }, [active]);

  const onMessage = useCallback(
    (m: CafeMessage) => {
      if (m.type === 'ready') {
        ready.current = true;
        sendInsets();
      } else if (m.type === 'save') {
        saveCafeGame(m.data);
        onSave(m.data);
      } else if (m.type === 'haptic') {
        if (m.kind === 'success') successFeedback();
        else if (m.kind === 'press') pressFeedback();
        else tapFeedback();
      } else if (m.type === 'close') {
        onClose();
      }
    },
    [sendInsets, onClose, onSave],
  );

  useEffect(() => {
    if (!visible) ready.current = false;
  }, [visible]);

  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>{visible ? <CafeWebView ref={web} html={html} onMessage={onMessage} /> : null}</View>
    </Modal>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#4d7f45' } });
