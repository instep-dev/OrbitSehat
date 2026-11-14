import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  BandClient,
  isBluetoothOn,
  requestBluetoothPermissions,
  startScan,
  stopScan,
  type FoundDevice,
} from './src/ble/BandClient';
import {
  Cmd,
  RealtimeType,
  batteryRequest,
  parseBattery,
  parseRealtime,
  realtimeStart,
  realtimeStop,
  toHex,
  type Battery,
} from './src/protocol';

type Phase = 'idle' | 'scanning' | 'connecting' | 'connected';

const SCAN_SECONDS = 12;
const MEASURE_SECONDS = 60;
const LOG_LIMIT = 40;

export default function App() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [devices, setDevices] = useState<FoundDevice[]>([]);
  const [deviceName, setDeviceName] = useState('');
  const [battery, setBattery] = useState<Battery | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [message, setMessage] = useState('');
  const [log, setLog] = useState<string[]>([]);

  const client = useRef<BandClient | null>(null);
  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const measureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addLog = useCallback((line: string) => {
    setLog((previous) => [line, ...previous].slice(0, LOG_LIMIT));
  }, []);

  const clearTimers = () => {
    if (scanTimer.current) clearTimeout(scanTimer.current);
    if (measureTimer.current) clearTimeout(measureTimer.current);
    scanTimer.current = measureTimer.current = null;
  };

  const resetToIdle = useCallback((note: string) => {
    clearTimers();
    client.current = null;
    setPhase('idle');
    setBattery(null);
    setBpm(null);
    setMeasuring(false);
    setMessage(note);
  }, []);

  useEffect(
    () => () => {
      clearTimers();
      void stopScan();
      void client.current?.close();
    },
    [],
  );

  const scan = async () => {
    setMessage('');
    if (!(await requestBluetoothPermissions())) {
      setMessage('Izin Bluetooth ditolak. Izinkan lewat Pengaturan > Aplikasi > OrbitSehat.');
      return;
    }
    if (!(await isBluetoothOn())) {
      setMessage('Bluetooth ponsel belum menyala.');
      return;
    }
    setDevices([]);
    setPhase('scanning');
    await startScan(
      (found) =>
        setDevices((previous) =>
          [...previous.filter((d) => d.id !== found.id), found].sort(
            (a, b) => Number(b.likelyBand) - Number(a.likelyBand) || (b.rssi ?? -999) - (a.rssi ?? -999),
          ),
        ),
      (error) => {
        setPhase('idle');
        setMessage(`Scan gagal: ${error}`);
      },
    );
    scanTimer.current = setTimeout(() => {
      void stopScan();
      setPhase((current) => (current === 'scanning' ? 'idle' : current));
    }, SCAN_SECONDS * 1000);
  };

  const stopMeasuring = () => {
    if (measureTimer.current) clearTimeout(measureTimer.current);
    measureTimer.current = null;
    setMeasuring(false);
  };

  const send = async (label: string, frame: Uint8Array) => {
    if (!client.current) return;
    addLog(`-> ${toHex(frame)}  ${label}`);
    try {
      await client.current.send(frame);
    } catch (error) {
      setMessage(`Gagal mengirim (${label}): ${(error as Error).message}`);
    }
  };

  const connect = async (found: FoundDevice) => {
    clearTimers();
    await stopScan();
    setPhase('connecting');
    setMessage('');
    setLog([]);
    try {
      const connected = await BandClient.connect(found.id, () => resetToIdle('Koneksi ke band terputus.'));
      client.current = connected;
      connected.onFrame((frame, raw) => {
        addLog(`<- ${toHex(raw)}${frame.checksumOk ? '' : '  [checksum salah]'}`);
        if (!frame.checksumOk) return;
        const batteryReading = parseBattery(frame);
        if (batteryReading) setBattery(batteryReading);
        const reading = parseRealtime(frame);
        if (reading?.type === RealtimeType.HeartRate) {
          if (reading.status === 'value') setBpm(reading.value);
          else if (reading.status === 'error') {
            stopMeasuring();
            setMessage(`Band menolak pengukuran (kode ${reading.errorCode}). Pastikan band terpasang di pergelangan.`);
          }
        }
        if (frame.cmd === Cmd.RealtimeStop) stopMeasuring();
      });
      setDeviceName(found.name);
      setPhase('connected');
      await send('baterai', batteryRequest());
    } catch (error) {
      resetToIdle(`Gagal tersambung: ${(error as Error).message}`);
    }
  };

  const stopHeart = async () => {
    stopMeasuring();
    await send('stop detak jantung', realtimeStop(RealtimeType.HeartRate));
  };

  const startHeart = async () => {
    setMessage('');
    setBpm(null);
    setMeasuring(true);
    await send('mulai detak jantung', realtimeStart(RealtimeType.HeartRate));
    measureTimer.current = setTimeout(() => void stopHeart(), MEASURE_SECONDS * 1000);
  };

  const disconnect = async () => {
    const current = client.current;
    resetToIdle('');
    await current?.close();
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Text style={styles.title}>OrbitSehat</Text>

      {message ? <Text style={styles.message}>{message}</Text> : null}

      {phase === 'connected' ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.card}>
            <Text style={styles.label}>Tersambung ke</Text>
            <Text style={styles.value}>{deviceName}</Text>
            <Text style={styles.label}>
              Baterai:{' '}
              {battery ? `${battery.percent}%${battery.charging ? ' (mengisi daya)' : ''}` : 'membaca...'}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Detak jantung</Text>
            <Text style={styles.heart}>{bpm ?? '--'}</Text>
            <Text style={styles.label}>
              {measuring && bpm === null ? 'mengukur, tahan tangan diam...' : 'bpm'}
            </Text>
            <Button
              label={measuring ? 'Berhenti' : 'Ukur detak jantung'}
              onPress={measuring ? stopHeart : startHeart}
            />
          </View>

          <Button label="Baca baterai lagi" onPress={() => send('baterai', batteryRequest())} secondary />
          <Button label="Putuskan" onPress={disconnect} secondary />

          <Text style={styles.sectionTitle}>Paket mentah (terbaru di atas)</Text>
          {log.map((line, index) => (
            <Text key={`${index}-${line}`} style={styles.logLine}>
              {line}
            </Text>
          ))}
        </ScrollView>
      ) : (
        <View style={styles.content}>
          <Text style={styles.hint}>
            Tutup paksa QWatch Pro lebih dulu. Band hanya bisa tersambung ke satu aplikasi.
          </Text>
          {phase === 'connecting' ? (
            <ActivityIndicator size="large" style={styles.spinner} />
          ) : (
            <Button label={phase === 'scanning' ? 'Mencari band...' : 'Cari band'} onPress={scan} disabled={phase === 'scanning'} />
          )}
          <FlatList
            data={devices}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <Pressable
                style={[styles.device, item.likelyBand && styles.deviceLikely]}
                onPress={() => connect(item)}
                disabled={phase === 'connecting'}
              >
                <Text style={styles.deviceName}>
                  {item.name}
                  {item.likelyBand ? '  (kemungkinan band)' : ''}
                </Text>
                <Text style={styles.deviceMeta}>
                  {item.id} · sinyal {item.rssi ?? '?'} dBm
                </Text>
              </Pressable>
            )}
          />
        </View>
      )}
    </View>
  );
}

function Button(props: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      style={[styles.button, props.secondary && styles.buttonSecondary, props.disabled && styles.buttonDisabled]}
    >
      <Text style={[styles.buttonText, props.secondary && styles.buttonTextSecondary]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f4f7fb',
    paddingTop: (Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 44) + 12,
    paddingHorizontal: 16,
  },
  title: { fontSize: 24, fontWeight: '700', color: '#10243e', marginBottom: 8 },
  message: { backgroundColor: '#fdecea', color: '#8a1c12', padding: 10, borderRadius: 8, marginBottom: 8 },
  content: { flex: 1, paddingBottom: 24 },
  scrollContent: { paddingBottom: 24 },
  hint: { color: '#4a5a70', marginBottom: 12 },
  spinner: { marginVertical: 24 },
  card: { backgroundColor: '#ffffff', borderRadius: 12, padding: 16, marginBottom: 12 },
  label: { color: '#4a5a70', fontSize: 14 },
  value: { color: '#10243e', fontSize: 18, fontWeight: '600', marginBottom: 6 },
  heart: { color: '#c62828', fontSize: 64, fontWeight: '700', textAlign: 'center' },
  sectionTitle: { marginTop: 16, marginBottom: 6, fontWeight: '600', color: '#10243e' },
  logLine: { fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo', fontSize: 10, color: '#33415a' },
  device: { backgroundColor: '#ffffff', borderRadius: 10, padding: 12, marginTop: 8 },
  deviceLikely: { borderWidth: 2, borderColor: '#1565c0' },
  deviceName: { color: '#10243e', fontSize: 16, fontWeight: '600' },
  deviceMeta: { color: '#4a5a70', fontSize: 12, marginTop: 2 },
  button: { backgroundColor: '#1565c0', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 10 },
  buttonSecondary: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#1565c0' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  buttonTextSecondary: { color: '#1565c0' },
});
