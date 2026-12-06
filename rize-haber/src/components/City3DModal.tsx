/**
 * Ayarlar → Önizleme → "3B Rize" (ve Keşfet açıksa Kuşbakışı → "Gerçek 3B"): Rize Merkez'in gerçek veriden (OSM binaları/yolları, AWS arazi yüksekliği)
 * kurulan three.js modelini tam ekran açar. Sahne `src/city3d/mainScene.ts` sayfasıdır; bu bileşen veriyi
 * (gömülü / önbellek) yükler, güvenli alan boşluklarını ve duraklatmayı iletir. Kapalıyken hiçbir şey çizilmez.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppActive } from '../appState';
import { fetchRemoteCityData, loadLocalCityData } from '../city3d/osmFetcher';
import { city3dHtml, type City3DCommand, type City3DMessage } from '../city3d/mainScene';
import { GameWebView, type GameWebViewHandle } from '../webgame/GameWebView';
import { useReducedMotion } from './motion';

const BG = '#20354a';

export function City3DModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const reduced = useReducedMotion();
  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>{visible ? <City3DSession reduced={reduced} onClose={onClose} /> : null}</View>
    </Modal>
  );
}

function City3DSession({ reduced, onClose }: { reduced: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const active = useAppActive();
  const web = useRef<GameWebViewHandle>(null);
  const ready = useRef(false);
  const insetsSent = useRef(false);
  const [html, setHtml] = useState<string | null>(null);

  // Veri: gömülü/önbellek hemen; depodaki güncel kopya arka planda indirilip bir sonraki açılış için saklanır.
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    loadLocalCityData().then((data) => {
      if (alive) setHtml(city3dHtml({ data, reduced }));
    });
    fetchRemoteCityData(ctrl.signal).catch(() => {});
    return () => {
      alive = false;
      ctrl.abort();
    };
    // Sayfa açılışta bir kez kurulur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback((cmd: City3DCommand) => web.current?.send(cmd), []);
  const sendInsets = useCallback(() => {
    send({ type: 'insets', top: insets.top, bottom: insets.bottom, reduced });
  }, [send, insets.top, insets.bottom, reduced]);

  useEffect(() => {
    if (ready.current) sendInsets();
  }, [sendInsets]);

  // Uygulama arka plana geçince çizim durur (pil).
  useEffect(() => {
    if (ready.current) send({ type: active ? 'resume' : 'pause' });
  }, [active, send]);

  const onMessage = useCallback(
    (raw: unknown) => {
      const m = raw as City3DMessage;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'progress') {
        // Yükleme sırasında da boşluklar gitsin (kapat düğmesi çentiğin altında kalmasın).
        if (!insetsSent.current) {
          insetsSent.current = true;
          sendInsets();
        }
      } else if (m.type === 'ready') {
        ready.current = true;
        sendInsets();
        if (!active) send({ type: 'pause' });
      } else if (m.type === 'close') {
        onClose();
      }
    },
    [sendInsets, send, active, onClose],
  );

  if (!html) {
    return (
      <View style={styles.wait}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }
  return <GameWebView ref={web} html={html} commandFn="city3dCmd" title="3B Rize şehir modeli" background={BG} onMessage={onMessage} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
