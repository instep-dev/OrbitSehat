import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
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
  parseBloodPressure,
  parseRealtime,
  realtimeStart,
  realtimeStop,
  setTimeRequest,
  toHex,
  type Battery,
} from './src/protocol';
import { syncDay, type DaySnapshot } from './src/sync/syncDay';
import { Button, Footer, Icon } from './src/ui/components';
import { Dashboard, type LiveMeasurement, type PressureEstimate } from './src/ui/Dashboard';
import { MetricDetail, WEEK_DAYS } from './src/ui/MetricDetail';
import type { MetricKey } from './src/ui/metrics';
import { colors, heroGradient } from './src/ui/theme';

type Phase = 'idle' | 'scanning' | 'connecting' | 'connected';
type Screen = { name: 'home' } | { name: 'detail'; metric: MetricKey } | { name: 'diagnostics' };

const SCAN_SECONDS = 12;
const MEASURE_SECONDS = { heart: 60, pressure: 90 };
const LOG_LIMIT = 60;

const realtimeTypeOf = (kind: Exclude<LiveMeasurement, null>) =>
  kind === 'heart' ? RealtimeType.HeartRate : RealtimeType.BloodPressure;

export default function App() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [devices, setDevices] = useState<FoundDevice[]>([]);
  const [deviceName, setDeviceName] = useState('');
  const [battery, setBattery] = useState<Battery | null>(null);
  const [message, setMessage] = useState('');
  const [log, setLog] = useState<string[]>([]);
  // Data per hari yang sudah diambil dari perangkat; kunci = selisih hari (0 = hari ini).
  const [days, setDays] = useState<Record<number, DaySnapshot>>({});
  const [dayOffset, setDayOffset] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [weekProgress, setWeekProgress] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [live, setLive] = useState<LiveMeasurement>(null);
  const [liveBpm, setLiveBpm] = useState<number | null>(null);
  const [pressures, setPressures] = useState<PressureEstimate[]>([]);

  const client = useRef<BandClient | null>(null);
  // Salinan state untuk dibaca dari listener paket dan dari loop sinkronisasi, yang tidak ikut render ulang.
  const liveRef = useRef<LiveMeasurement>(null);
  const daysRef = useRef<Record<number, DaySnapshot>>({});
  const syncingRef = useRef(false);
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

  const setLiveState = (next: LiveMeasurement) => {
    liveRef.current = next;
    setLive(next);
  };

  const storeDay = (offset: number, snapshot: DaySnapshot) => {
    daysRef.current = { ...daysRef.current, [offset]: snapshot };
    setDays(daysRef.current);
  };

  const resetToIdle = useCallback((note: string) => {
    clearTimers();
    client.current = null;
    daysRef.current = {};
    syncingRef.current = false;
    setLiveState(null);
    setPhase('idle');
    setScreen({ name: 'home' });
    setBattery(null);
    setLiveBpm(null);
    setPressures([]);
    setSyncing(false);
    setWeekProgress(null);
    setDays({});
    setLastSyncedAt(null);
    setDayOffset(0);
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

  // Tombol kembali Android: dari detail/diagnostik kembali ke beranda, bukan menutup aplikasi.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen.name === 'home') return false;
      setScreen({ name: 'home' });
      setDayOffset(0);
      return true;
    });
    return () => subscription.remove();
  }, [screen.name]);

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
        setMessage(`Pencarian gagal: ${error}`);
      },
    );
    scanTimer.current = setTimeout(() => {
      void stopScan();
      setPhase((current) => (current === 'scanning' ? 'idle' : current));
    }, SCAN_SECONDS * 1000);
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

  /** Akhiri pengukuran live yang sedang berjalan dan beri tahu perangkat. */
  const stopMeasure = async () => {
    const kind = liveRef.current;
    if (!kind) return;
    if (measureTimer.current) clearTimeout(measureTimer.current);
    measureTimer.current = null;
    setLiveState(null);
    await send('stop pengukuran', realtimeStop(realtimeTypeOf(kind)));
  };

  const startMeasure = async (kind: Exclude<LiveMeasurement, null>) => {
    if (syncingRef.current || liveRef.current) return;
    setMessage('');
    if (kind === 'heart') setLiveBpm(null);
    setLiveState(kind);
    await send(kind === 'heart' ? 'mulai detak jantung' : 'mulai tekanan darah', realtimeStart(realtimeTypeOf(kind)));
    measureTimer.current = setTimeout(() => {
      if (kind === 'pressure') setMessage('Perangkat tidak memberi hasil tekanan darah. Coba lagi dengan tangan diam.');
      void stopMeasure();
    }, MEASURE_SECONDS[kind] * 1000);
  };

  /**
   * Ambil data hari-hari yang diminta dari perangkat, satu per satu. Hari yang
   * sudah ada dilewati kecuali `force`. Perangkat hanya melayani satu perintah
   * dalam satu waktu, jadi hanya satu sinkronisasi yang boleh berjalan.
   */
  const loadDays = async (offsets: number[], force: boolean, showProgress: boolean) => {
    if (!client.current || syncingRef.current || liveRef.current) return;
    const wanted = offsets.filter((offset) => force || !daysRef.current[offset]);
    if (wanted.length === 0) return;
    syncingRef.current = true;
    setSyncing(true);
    setMessage('');
    try {
      for (const [index, offset] of wanted.entries()) {
        if (showProgress) setWeekProgress(`Mengambil data hari ${index + 1} dari ${wanted.length}...`);
        const active = client.current;
        if (!active) return;
        storeDay(offset, await syncDay(active, offset));
        if (offset === 0) setLastSyncedAt(new Date());
      }
    } catch (error) {
      if (client.current) setMessage(`Sinkronisasi gagal: ${(error as Error).message}`);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      setWeekProgress(null);
    }
  };

  const selectDay = async (offset: number) => {
    if (syncingRef.current) return;
    setDayOffset(offset);
    await loadDays([offset], false, false);
  };

  const loadWeek = () =>
    loadDays(
      Array.from({ length: WEEK_DAYS }, (_, offset) => offset),
      false,
      true,
    );

  const goHome = () => {
    setScreen({ name: 'home' });
    setDayOffset(0);
  };

  const connect = async (found: FoundDevice) => {
    clearTimers();
    await stopScan();
    setPhase('connecting');
    setMessage('');
    setLog([]);
    try {
      const connected = await BandClient.connect(found.id, () => resetToIdle('Koneksi ke perangkat terputus.'));
      client.current = connected;
      connected.onFrame((frame, raw) => {
        addLog(`<- ${toHex(raw)}${frame.checksumOk ? '' : '  [checksum salah]'}`);
        if (!frame.checksumOk) return;

        const batteryReading = parseBattery(frame);
        if (batteryReading) setBattery(batteryReading);

        if (liveRef.current === 'heart') {
          const reading = parseRealtime(frame);
          if (reading?.type === RealtimeType.HeartRate) {
            if (reading.status === 'value') setLiveBpm(reading.value);
            else if (reading.status === 'error') {
              setMessage(`Perangkat menolak pengukuran (kode ${reading.errorCode}). Pastikan terpasang di pergelangan.`);
              void stopMeasure();
            }
          }
        } else if (liveRef.current === 'pressure') {
          const reading = parseBloodPressure(frame);
          if (reading?.status === 'value') {
            const estimate = { systolic: reading.systolic, diastolic: reading.diastolic, takenAt: new Date() };
            setPressures((previous) => [estimate, ...previous]);
            void stopMeasure();
          } else if (reading?.status === 'error') {
            setMessage(`Perangkat menolak pengukuran (kode ${reading.errorCode}). Pastikan terpasang di pergelangan.`);
            void stopMeasure();
          }
        }

        // Perangkat mengakhiri pengukuran sendiri.
        if (frame.cmd === Cmd.RealtimeStop && liveRef.current) {
          if (measureTimer.current) clearTimeout(measureTimer.current);
          measureTimer.current = null;
          setLiveState(null);
        }
      });
      setDeviceName(found.name);
      setPhase('connected');
      // Setel jam perangkat lebih dulu dan tunggu balasannya, supaya data yang
      // direkam setelah ini jatuh di tanggal dan jam yang benar.
      const timeRequest = setTimeRequest(new Date());
      addLog(`-> ${toHex(timeRequest)}  setel jam`);
      const timeReply = await connected.collect(timeRequest, Cmd.SetTime, 500, 3000);
      if (timeReply.length === 0 || timeReply.some((frame) => frame.failed)) {
        setMessage('Jam perangkat tidak berhasil disetel. Data baru mungkin tercatat pada waktu yang keliru.');
      }
      await send('baterai', batteryRequest());
      await loadDays([0], true, false);
    } catch (error) {
      resetToIdle(`Gagal tersambung: ${(error as Error).message}`);
    }
  };

  const disconnect = async () => {
    const current = client.current;
    resetToIdle('');
    await current?.close();
  };

  const renderConnected = () => {
    if (screen.name === 'detail') {
      return (
        <MetricDetail
          key={screen.metric}
          metric={screen.metric}
          days={days}
          dayOffset={dayOffset}
          syncing={syncing}
          weekProgress={weekProgress}
          live={live}
          liveBpm={liveBpm}
          pressures={pressures}
          onBack={goHome}
          onSelectDay={selectDay}
          onLoadWeek={loadWeek}
          onMeasure={startMeasure}
          onStopMeasure={stopMeasure}
        />
      );
    }
    if (screen.name === 'diagnostics') {
      return (
        <ScrollView contentContainerStyle={styles.diagnostics}>
          <View style={styles.diagnosticsHeader}>
            <Pressable onPress={goHome} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kembali">
              <Icon name="arrow-left" size={26} color={colors.ink} />
            </Pressable>
            <Text style={styles.diagnosticsTitle}>Diagnostik</Text>
          </View>
          <Text style={styles.hint}>Paket mentah antara aplikasi dan perangkat, terbaru di atas.</Text>
          {log.map((line, index) => (
            <Text key={`${index}-${line}`} style={styles.logLine}>
              {line}
            </Text>
          ))}
        </ScrollView>
      );
    }
    return (
      <Dashboard
        deviceName={deviceName}
        battery={battery}
        today={days[0] ?? null}
        syncing={syncing}
        lastSyncedAt={lastSyncedAt}
        pressures={pressures}
        live={live}
        liveBpm={liveBpm}
        onMeasure={startMeasure}
        onStopMeasure={stopMeasure}
        onRefresh={() => loadDays([0], true, false)}
        onOpenMetric={(metric) => setScreen({ name: 'detail', metric })}
        onOpenDiagnostics={() => setScreen({ name: 'diagnostics' })}
        onDisconnect={disconnect}
      />
    );
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      {message ? <Text style={styles.message}>{message}</Text> : null}

      {phase === 'connected' ? (
        renderConnected()
      ) : (
        <View style={styles.welcome}>
          <FlatList
            data={devices}
            keyExtractor={(item) => item.id}
            ListHeaderComponent={
              <>
                <View style={[styles.hero, { backgroundImage: heroGradient }]}>
                  <Text style={styles.brand}>OrbitSehat</Text>
                  <Text style={styles.tagline}>
                    Pantau aktivitas, detak jantung, dan kebugaran harian dari perangkat Anda.
                  </Text>
                  {phase === 'connecting' ? (
                    <View style={styles.connecting}>
                      <ActivityIndicator size="large" color="#1c6dd0" />
                      <Text style={styles.connectingText}>Menyambungkan...</Text>
                    </View>
                  ) : (
                    <Button
                      label={phase === 'scanning' ? 'Mencari perangkat...' : 'Cari perangkat'}
                      icon="bluetooth-connect"
                      onPress={scan}
                      disabled={phase === 'scanning'}
                    />
                  )}
                  <Text style={styles.hint}>
                    Perangkat hanya bisa tersambung ke satu aplikasi. Tutup aplikasi pendamping lain lebih dulu.
                  </Text>
                </View>
                {devices.length > 0 ? <Text style={styles.listTitle}>Perangkat di sekitar</Text> : null}
              </>
            }
            ListFooterComponent={<Footer />}
            renderItem={({ item }) => (
              <Pressable
                style={[styles.device, item.likelyBand && styles.deviceLikely]}
                onPress={() => connect(item)}
                disabled={phase === 'connecting'}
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 44,
  },
  message: {
    backgroundColor: colors.dangerSurface,
    color: colors.danger,
    padding: 12,
    borderRadius: 12,
    marginHorizontal: 16,
    marginTop: 8,
  },
  welcome: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  hero: { borderRadius: 24, padding: 24, borderWidth: 1, borderColor: colors.border },
  brand: { fontSize: 30, fontWeight: '800', color: colors.ink },
  tagline: { fontSize: 15, color: colors.muted, marginTop: 6, lineHeight: 21 },
  connecting: { alignItems: 'center', marginTop: 20 },
  connectingText: { color: colors.muted, marginTop: 8 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 12, lineHeight: 17 },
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
  diagnostics: { padding: 16, paddingBottom: 40 },
  diagnosticsHeader: { flexDirection: 'row', alignItems: 'center' },
  diagnosticsTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, marginLeft: 12 },
  logLine: { fontFamily: 'monospace', fontSize: 10, color: colors.muted, marginTop: 2 },
});
