/**
 * İmsakiye ekranındaki "Vakit bildirimi" kartı: aç/kapa, hangi vakitler, ses seçimi, deneme
 * bildirimi, izin uyarıları ve sıradaki bildirimin zamanı.
 */
import { useMemo } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { tapFeedback } from '../haptics';
import { PRAYER_KEYS, PRAYER_NAMES, TR_OFFSET_MS, addDays, formatClock, trDate } from '../prayer';
import { ALERT_SOUNDS, ALERT_SOUND_LABELS, toggleAlertKey } from '../prayerAlerts';
import { PRAYER_GLASS as G } from '../prayerScene';
import { tint, useTheme } from '../theme';
import { usePrayerAlerts } from '../usePrayerAlerts';
import { Card } from './ui';
import { Icon } from './Icon';

/** "bugün 14:35", "yarın 05:48", "6 Aralık 05:48" gibi. */
function whenText(at: number, now: number): string {
  const clock = formatClock(Math.floor((at + TR_OFFSET_MS) / 60_000) % 1440);
  const day = trDate(at);
  const today = trDate(now);
  if (day === today) return `bugün ${clock}`;
  if (day === addDays(today, 1)) return `yarın ${clock}`;
  return `${day.slice(8, 10)}.${day.slice(5, 7)} ${clock}`;
}

export function PrayerAlertsCard({ districtId, style, accent }: { districtId: string; style?: StyleProp<ViewStyle>; accent: string }) {
  const { colors, fs } = useTheme();
  const { settings, status, loading, update, allowExact, test } = usePrayerAlerts(districtId);
  const on = settings.enabled;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        bell: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
        bellOn: { backgroundColor: tint(colors, 'rgba(242,196,107,0.22)') },
        title: { color: G.text, fontSize: fs(16), fontWeight: '800' },
        hint: { color: G.soft, fontSize: fs(12.5), lineHeight: fs(17), marginTop: 1 },
        label: { color: G.faint, fontSize: fs(11.5), fontWeight: '800', letterSpacing: 0.6, marginTop: 16, marginBottom: 8 },
        keys: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
        key: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 12,
          paddingVertical: 8,
          minHeight: 40,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: G.border,
          backgroundColor: 'rgba(255,255,255,0.06)',
        },
        keyOn: { backgroundColor: tint(colors, 'rgba(242,196,107,0.2)'), borderColor: tint(colors, 'rgba(242,196,107,0.6)') },
        keyText: { color: G.soft, fontSize: fs(13.5), fontWeight: '700' },
        keyTextOn: { color: G.text },
        seg: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: 'rgba(4,10,24,0.55)', borderWidth: 1, borderColor: G.border },
        segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 10, minHeight: 40 },
        segOn: { backgroundColor: '#FFFFFF' },
        segText: { color: G.soft, fontSize: fs(13.5), fontWeight: '800', textAlign: 'center' },
        segTextOn: { color: '#16203A' },
        button: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          marginTop: 12,
          paddingVertical: 10,
          minHeight: 44,
          borderRadius: 12,
          backgroundColor: G.surfaceStrong,
          borderWidth: 1,
          borderColor: G.border,
        },
        buttonText: { color: G.text, fontSize: fs(14), fontWeight: '800' },
        warn: {
          marginTop: 14,
          padding: 12,
          borderRadius: 12,
          backgroundColor: 'rgba(255,190,110,0.12)',
          borderWidth: 1,
          borderColor: 'rgba(255,190,110,0.45)',
        },
        warnText: { color: '#FFE2BC', fontSize: fs(13), lineHeight: fs(19) },
        warnAction: { color: G.text, fontSize: fs(13.5), fontWeight: '800', marginTop: 8 },
        next: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
        nextText: { color: G.soft, fontSize: fs(13), fontWeight: '600', flex: 1 },
        nextStrong: { color: G.text, fontWeight: '800' },
      }),
    [colors, fs],
  );

  const toggleKey = (key: (typeof PRAYER_KEYS)[number]) => {
    tapFeedback();
    update({ keys: toggleAlertKey(settings.keys, key) });
  };

  return (
    <Card style={style}>
      <View style={styles.head}>
        <View style={[styles.bell, on && styles.bellOn]}>
          <Icon name={on ? 'notifications' : 'notifications-outline'} size={20} color={on ? accent : G.text} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Vakit bildirimi</Text>
          <Text style={styles.hint}>Vakit girince sesli bildirim; uygulama kapalıyken ve internetsiz de çalar.</Text>
        </View>
        {loading ? (
          <ActivityIndicator color={accent} />
        ) : (
          <Switch
            value={on}
            onValueChange={(v) => update({ enabled: v })}
            trackColor={{ true: tint(colors, '#C9963E'), false: 'rgba(255,255,255,0.25)' }}
            thumbColor="#FFFFFF"
            accessibilityLabel="Vakit bildirimi"
          />
        )}
      </View>

      {on ? (
        <>
          <Text style={styles.label}>HANGİ VAKİTLER</Text>
          <View style={styles.keys}>
            {PRAYER_KEYS.map((key) => {
              const sel = settings.keys.includes(key);
              return (
                <Pressable
                  key={key}
                  onPress={() => toggleKey(key)}
                  style={({ pressed }) => [styles.key, sel && styles.keyOn, pressed && { opacity: 0.7 }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: sel }}
                  accessibilityLabel={`${PRAYER_NAMES[key]} vakti bildirimi`}
                >
                  <Icon name={sel ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={sel ? accent : G.faint} />
                  <Text style={[styles.keyText, sel && styles.keyTextOn]}>{PRAYER_NAMES[key]}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>SES</Text>
          <View style={styles.seg} accessibilityRole="radiogroup">
            {ALERT_SOUNDS.map((s) => {
              const sel = settings.sound === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => {
                    if (sel) return;
                    tapFeedback();
                    update({ sound: s });
                  }}
                  style={[styles.segItem, sel && styles.segOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                >
                  <Text style={[styles.segText, sel && styles.segTextOn]} numberOfLines={2}>
                    {ALERT_SOUND_LABELS[s]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            onPress={() => {
              tapFeedback();
              test(settings.sound);
            }}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
          >
            <Icon name="volume-high-outline" size={17} color={G.text} />
            <Text style={styles.buttonText}>Deneme bildirimi gönder</Text>
          </Pressable>

          {status && !status.permission ? (
            <View style={styles.warn}>
              <Text style={styles.warnText}>Bildirim izni kapalı; vakit bildirimleri gelmez.</Text>
              <Text style={styles.warnAction} onPress={() => update({ enabled: true })} accessibilityRole="button">
                İzin ver ›
              </Text>
            </View>
          ) : status && !status.exact && Platform.OS === 'android' ? (
            <View style={styles.warn}>
              <Text style={styles.warnText}>
                “Alarmlar ve hatırlatıcılar” izni kapalı: Android bildirimi birkaç dakika geciktirebilir.
              </Text>
              <Text style={styles.warnAction} onPress={allowExact} accessibilityRole="button">
                Tam vaktinde çalsın ›
              </Text>
            </View>
          ) : null}

          {status?.next ? (
            <View style={styles.next}>
              <Icon name="alarm-outline" size={16} color={G.soft} />
              <Text style={styles.nextText}>
                Sıradaki: <Text style={styles.nextStrong}>{PRAYER_NAMES[status.next.key]}</Text> · {whenText(status.next.at, status.checkedAt)}
              </Text>
            </View>
          ) : settings.keys.length === 0 ? (
            <Text style={[styles.nextText, { marginTop: 14 }]}>Bildirim almak için en az bir vakit seçin.</Text>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
