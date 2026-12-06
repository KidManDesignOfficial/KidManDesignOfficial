/**
 * "Çay Hasadı" mini oyununun tam ekran penceresi (Çay sekmesi). Oyun HTML5 Canvas sayfasıdır
 * (src/harvest/harvestPage.ts, kurallar harvestEngine.ts); bu bileşen onu açar, güvenli alan
 * boşluklarını ve duraklatmayı iletir, rekoru kaydettirir ve titreşimi uygulamanın ayarına göre çalar.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppActive } from '../appState';
import { harvestHtml, type HarvestCommand, type HarvestMessage } from '../harvest/harvestPage';
import { pressFeedback, successFeedback, tapFeedback } from '../haptics';
import { GameWebView, type GameWebViewHandle } from '../webgame/GameWebView';
import { useReducedMotion } from './motion';

const BG = '#2f6233';

type Props = {
  visible: boolean;
  onClose: () => void;
  pricePerKg: number;
  best: number;
  onRecord: (kg: number) => void;
};

export function TeaHarvestGame({ visible, onClose, pricePerKg, best, onRecord }: Props) {
  const reduced = useReducedMotion();
  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        {visible ? <HarvestSession best={best} pricePerKg={pricePerKg} reduced={reduced} onClose={onClose} onRecord={onRecord} /> : null}
      </View>
    </Modal>
  );
}

/** Bir açılış: sayfa yalnızca bir kez kurulur (rekor sayfanın içinde de güncellenir). */
function HarvestSession({
  best,
  pricePerKg,
  reduced,
  onClose,
  onRecord,
}: {
  best: number;
  pricePerKg: number;
  reduced: boolean;
  onClose: () => void;
  onRecord: (kg: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const active = useAppActive();
  const web = useRef<GameWebViewHandle>(null);
  const ready = useRef(false);
  const [html] = useState(() => harvestHtml({ best, price: pricePerKg }));

  const send = useCallback((cmd: HarvestCommand) => web.current?.send(cmd), []);
  const sendInsets = useCallback(() => {
    send({ type: 'insets', top: insets.top, bottom: insets.bottom, reduced });
  }, [send, insets.top, insets.bottom, reduced]);

  useEffect(() => {
    if (ready.current) sendInsets();
  }, [sendInsets]);

  // Uygulama arka plana geçince oyun saati durur.
  useEffect(() => {
    if (ready.current) send({ type: active ? 'resume' : 'pause' });
  }, [active, send]);

  const onMessage = useCallback(
    (raw: unknown) => {
      const m = raw as HarvestMessage;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'ready') {
        ready.current = true;
        sendInsets();
      } else if (m.type === 'record') {
        if (typeof m.kg === 'number' && Number.isFinite(m.kg) && m.kg > 0) onRecord(m.kg);
      } else if (m.type === 'haptic') {
        if (m.kind === 'success') successFeedback();
        else if (m.kind === 'press') pressFeedback();
        else tapFeedback();
      } else if (m.type === 'close') {
        onClose();
      }
    },
    [sendInsets, onClose, onRecord],
  );

  return <GameWebView ref={web} html={html} commandFn="harvestCmd" title="Çay Hasadı oyunu" background={BG} onMessage={onMessage} />;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: BG } });
