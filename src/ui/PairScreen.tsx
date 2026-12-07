import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { APP_NAME } from '../branding';
import type { Phase, ScannedDevice } from '../hooks/useDeviceConnection';
import { AppVersionInfo } from './AppVersionInfo';
import { Button, Footer, Icon } from './components';
import { colors, heroGradient } from './theme';

/** Layar pindai & pilih perangkat. Salah satu layar biasa - bisa dibuka dan ditutup kapan saja, tanpa memengaruhi tab. */
export function PairScreen(props: {
  phase: Phase;
  devices: ScannedDevice[];
  onScan: () => void;
  onConnect: (device: ScannedDevice) => void;
  onBack: () => void;
  /** Hanya development: lewati pindai/sambung BLE. */
  onPreview?: () => void;
}) {
  return (
    <View style={styles.welcome}>
      <FlatList
        data={props.devices}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            <Pressable
              onPress={props.onBack}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              style={styles.back}
            >
              <Icon name="arrow-left" size={26} color={colors.ink} />
            </Pressable>
            <View style={[styles.hero, { backgroundImage: heroGradient }]}>
              <Text style={styles.brand}>{APP_NAME}</Text>
              <Text style={styles.tagline}>
                Pantau aktivitas, detak jantung, dan kebugaran harian dari perangkat Anda.
              </Text>
              {props.phase === 'connecting' ? (
                <View style={styles.connecting}>
                  <ActivityIndicator size="large" color="#1c6dd0" />
                  <Text style={styles.connectingText}>Menyambungkan...</Text>
                </View>
              ) : (
                <Button
                  label={props.phase === 'scanning' ? 'Mencari perangkat...' : 'Cari perangkat'}
                  icon="bluetooth-connect"
                  onPress={props.onScan}
                  disabled={props.phase === 'scanning'}
                />
              )}
              <Text style={styles.hint}>
                Perangkat hanya bisa tersambung ke satu aplikasi. Tutup aplikasi pendamping lain lebih dulu.
              </Text>
              {props.onPreview ? (
                <Pressable onPress={props.onPreview} hitSlop={8} style={styles.devPreviewLink}>
                  <Text style={styles.devPreviewText}>Lewati koneksi, pratinjau UI (dev)</Text>
                </Pressable>
              ) : null}
            </View>
            {props.devices.length > 0 ? <Text style={styles.listTitle}>Perangkat di sekitar</Text> : null}
          </>
        }
        ListFooterComponent={
          <>
            <Footer />
            <AppVersionInfo />
          </>
        }
        renderItem={({ item }) => (
          <Pressable
            style={[styles.device, item.likelyBand && styles.deviceLikely]}
            onPress={() => props.onConnect(item)}
            disabled={props.phase === 'connecting'}
          >
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceName}>{item.name}</Text>
              <Text style={styles.deviceMeta}>
                {item.id} · sinyal {item.rssi ?? '?'} dBm
              </Text>
            </View>
            {item.likelyBand ? (
              <View style={styles.compatible}>
                <Text style={styles.compatibleText}>Kompatibel</Text>
              </View>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
  back: { alignSelf: 'flex-start', paddingVertical: 8 },
  hero: { borderRadius: 24, padding: 24, borderWidth: 1, borderColor: colors.border },
  brand: { fontSize: 30, fontWeight: '800', color: colors.ink },
  tagline: { fontSize: 15, color: colors.muted, marginTop: 6, lineHeight: 21 },
  connecting: { alignItems: 'center', marginTop: 20 },
  connectingText: { color: colors.muted, marginTop: 8 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 12, lineHeight: 17 },
  devPreviewLink: { alignSelf: 'center', marginTop: 14, paddingVertical: 4 },
  devPreviewText: { fontSize: 12, fontWeight: '700', color: colors.faint, textDecorationLine: 'underline' },
  listTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, marginTop: 20, marginBottom: 4 },
  device: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  deviceLikely: { borderColor: '#1c6dd0', borderWidth: 1.5 },
  deviceInfo: { flex: 1 },
  deviceName: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  deviceMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  compatible: { backgroundColor: '#dbe9ff', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  compatibleText: { color: '#123f7a', fontSize: 11, fontWeight: '700' },
});
