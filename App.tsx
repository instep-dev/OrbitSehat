import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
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
import { SafeAreaProvider } from 'react-native-safe-area-context';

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
} from './src/bands/airfit';
import { detectBandType, getAdapter, listAdapters } from './src/bands/registry';
import { AirfitBandClient } from './src/bands/airfit/transport';
import type { BandSession, BandType } from './src/bands/types';
import {
  liveMeasureStart,
  liveMeasureStop,
  parseLiveMeasure,
  setTimeRequest as fitbandSetTimeRequest,
  type LiveMetricKind,
} from './src/bands/fitband-a';
import { FitBandATransport } from './src/bands/fitband-a/transport';
import {
  Opcode as VeepooOpcode,
  bloodPressureStart as veepooBloodPressureStart,
  bloodPressureStop as veepooBloodPressureStop,
  defaultsToEnable,
  liveHeartRateStart as veepooLiveHeartRateStart,
  liveHeartRateStop as veepooLiveHeartRateStop,
  parseBloodPressure as parseVeepooBloodPressure,
  parseLiveHeartRate as parseVeepooLiveHeartRate,
  type AutoMeasureItem,
  type AutoMeasureStates,
} from './src/bands/veepoo';
import { VeepooTransport } from './src/bands/veepoo/transport';
import {
  Group as YcbtGroup,
  measureStart as ycbtMeasureStart,
  measureStop as ycbtMeasureStop,
  parseLiveReading as parseYcbtLiveReading,
  type MonitorKind as YcbtMonitorKind,
} from './src/bands/ycbt';
import { YcbtTransport } from './src/bands/ycbt/transport';
import { isBluetoothOn, isDeviceBusy, requestBluetoothPermissions, startScan, stopScan, waitUntilDeviceFree } from './src/ble/core';
import { ApiError, getStatus, grantConsent, login, uploadDay, type Session, type SyncStatus } from './src/api/client';
import type { Battery } from './src/domain/Battery';
import { clearSession, loadSession, saveSession } from './src/api/sessionStore';
import { registerBackgroundSyncTask } from './src/background/task';
import { hasAppliedAutoMeasureDefaults, loadDevice, markAutoMeasureDefaultsApplied, saveDevice } from './src/storage/appState';
import { buildSyncPayload, type SyncPayload } from './src/sync/payload';
import { syncDay, type DaySnapshot } from './src/sync/syncDay';
import { DayUploader } from './src/sync/uploader';
import { AccountScreen, BatteryOptimizationNotice, ConsentScreen, LoginScreen } from './src/ui/Account';
import { AppVersionInfo } from './src/ui/AppVersionInfo';
import { Button, Footer, Icon } from './src/ui/components';
import { Dashboard, type LiveMeasurement, type PressureEstimate } from './src/ui/Dashboard';
import { HistoryScreen } from './src/ui/History';
import { MetricDetail, WEEK_DAYS } from './src/ui/MetricDetail';
import type { MetricKey } from './src/ui/metrics';
import { colors, heroGradient } from './src/ui/theme';
import { TabBar, type TabKey } from './src/ui/TabBar';

type Phase = 'idle' | 'scanning' | 'connecting' | 'connected';
// Layar yang menutupi tab bar sepenuhnya; 'tabs' menampilkan Beranda/Riwayat/Akun
// lewat TabBar - lihat renderConnected() dan activeTab di bawah.
type Screen =
  | { name: 'tabs' }
  | { name: 'detail'; metric: MetricKey }
  | { name: 'diagnostics' }
  | { name: 'login' }
  | { name: 'consent' };

/** Hasil pindai setelah dicocokkan ke registry band (src/bands/registry.ts). */
interface ScannedDevice {
  id: string;
  name: string;
  rssi: number | null;
  bandType: BandType | null;
  /** true bila jenis band berhasil dikenali dari nama/service yang diiklankan. */
  likelyBand: boolean;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const SCAN_SECONDS = 12;
// HRV balas cepat (beberapa detik); SpO2/stres pernah butuh sampai ~90 detik saat diuji nyata.
const MEASURE_SECONDS = { heart: 60, pressure: 90, hrv: 20, spo2: 100, stress: 100 };
const LOG_LIMIT = 60;
// Jeda percobaan sambung ulang otomatis setelah koneksi putus / gagal saat app
// dibuka. Setelah habis, percobaan berikutnya baru saat app kembali ke layar.
const RECONNECT_DELAYS_MS = [3_000, 10_000, 30_000, 60_000];
// Sinkron latar belakang bisa memegang perangkat puluhan detik (riwayat cincin
// dibaca per jenis data) - layar menunggu selama ini sebelum menyerah.
const BUSY_WAIT_MS = 60_000;

const realtimeTypeOf = (kind: 'heart' | 'pressure') =>
  kind === 'heart' ? RealtimeType.HeartRate : RealtimeType.BloodPressure;

const isFitbandLiveKind = (kind: Exclude<LiveMeasurement, null>): kind is LiveMetricKind =>
  kind === 'hrv' || kind === 'spo2' || kind === 'stress';

/** Metrik yang punya tombol "Ukur sekarang" di dashboard, per jenis band - lihat connect() dan commands.ts masing-masing adapter. */
const measurableMetricsFor = (bandType: BandType | null): MetricKey[] => {
  if (bandType === 'airfit') return ['heart', 'pressure'];
  if (bandType === 'fitband-a') return ['hrv', 'spo2', 'stress'];
  if (bandType === 'veepoo') return ['heart', 'pressure'];
  if (bandType === 'ycbt') return ['heart', 'spo2'];
  return [];
};

const AUTO_MEASURE_LABEL: Record<AutoMeasureItem, string> = { hrv: 'HRV', stress: 'stres', spo2: 'SpO2' };

const BLOOD_PRESSURE_ERRORS = {
  wearOff: 'Band belum terpasang di pergelangan. Pasang rapat lalu coba lagi.',
  charging: 'Band sedang mengisi daya. Lepas dari pengisi daya lalu coba lagi.',
  lowBattery: 'Baterai band terlalu lemah untuk mengukur tekanan darah. Isi daya dulu.',
  busy: 'Band sedang sibuk mengukur hal lain. Coba lagi sebentar lagi.',
} as const;

/** Detak jantung dan tekanan darah live AirFit Pro memakai perintah Veepoo sendiri (D0 dan 90), bukan perintah realtime AirFit. */
const isVeepooLive = (session: BandSession | null, kind: Exclude<LiveMeasurement, null>) =>
  (kind === 'heart' || kind === 'pressure') && session?.type === 'veepoo';

/** Detak jantung dan SpO2 live cincin R99 memakai perintah YCBT `03 2f` dengan mode per sensor. */
const ycbtLiveKind = (session: BandSession | null, kind: Exclude<LiveMeasurement, null>) =>
  session?.type === 'ycbt' && (kind === 'heart' || kind === 'spo2') ? kind : null;

export default function App() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [screen, setScreen] = useState<Screen>({ name: 'tabs' });
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [devices, setDevices] = useState<ScannedDevice[]>([]);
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
  const [liveValue, setLiveValue] = useState<number | null>(null);
  const [connectedBandType, setConnectedBandType] = useState<BandType | null>(null);
  const [pressures, setPressures] = useState<PressureEstimate[]>([]);
  // Saklar pengukuran otomatis di band (khusus AirFit Pro); null = belum dibaca.
  const [autoMeasure, setAutoMeasure] = useState<AutoMeasureStates | null>(null);
  const [autoMeasureBusy, setAutoMeasureBusy] = useState(false);
  // Akun Portal Pasien EpicSehat dan keadaan pengiriman data.
  const [sessionReady, setSessionReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lastUploadedAt, setLastUploadedAt] = useState<Date | null>(null);

  const client = useRef<BandSession | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const syncStatusRef = useRef<SyncStatus | null>(null);
  const deviceRef = useRef<{ id: string; name: string } | null>(null);
  const pressuresRef = useRef<PressureEstimate[]>([]);
  const uploadingRef = useRef(false);
  const uploader = useRef(
    new DayUploader((payload) => {
      const current = sessionRef.current;
      if (!current) throw new ApiError('Sesi berakhir. Silakan masuk kembali.', 401);
      return uploadDay(current.accessToken, payload);
    }),
  );
  // Salinan state untuk dibaca dari listener paket dan dari loop sinkronisasi, yang tidak ikut render ulang.
  const liveRef = useRef<LiveMeasurement>(null);
  const daysRef = useRef<Record<number, DaySnapshot>>({});
  const syncingRef = useRef(false);
  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const measureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<Phase>('idle');
  const connectingRef = useRef(false);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Versi terbaru reconnectToStored(), dibaca timer dan listener AppState yang
  // dibuat sekali dan tidak ikut render ulang.
  const reconnectRef = useRef<(attempt: number) => Promise<void>>(async () => undefined);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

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

  const applySession = (next: Session | null) => {
    sessionRef.current = next;
    setSession(next);
  };

  const applyStatus = (next: SyncStatus | null) => {
    syncStatusRef.current = next;
    setSyncStatus(next);
  };

  /** Lupakan akun di ponsel ini; data yang sudah terkirim tetap ada di EpicSehat. */
  const signOut = async (note: string | null) => {
    applySession(null);
    applyStatus(null);
    uploader.current.reset();
    setLastUploadedAt(null);
    setAccountError(note);
    await clearSession();
  };

  /** Tangani galat dari EpicSehat; sesi yang ditolak berarti pasien harus masuk kembali. */
  const handleApiError = async (error: unknown) => {
    if (error instanceof ApiError && error.sessionExpired) {
      await signOut('Sesi EpicSehat berakhir. Silakan masuk kembali.');
    } else {
      setAccountError(errorText(error));
    }
  };

  const refreshStatus = async (): Promise<SyncStatus | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    try {
      const status = await getStatus(current.accessToken);
      applyStatus(status);
      setAccountError(null);
      return status;
    } catch (error) {
      await handleApiError(error);
      return null;
    }
  };

  /**
   * Kirim ke EpicSehat semua hari yang sudah diambil dari perangkat dan berubah
   * sejak terakhir terkirim. Diam-diam tidak melakukan apa pun bila pasien
   * belum masuk, belum memberi persetujuan, atau pengiriman dinonaktifkan.
   */
  const pushToEpicSehat = async () => {
    const status = syncStatusRef.current;
    const device = deviceRef.current;
    if (!sessionRef.current || !status?.consentGranted || !status.syncEnabled || !device) return;
    if (uploadingRef.current) return;

    const utcOffsetMinutes = -new Date().getTimezoneOffset();
    const payloads = Object.values(daysRef.current)
      .map((snapshot) => buildSyncPayload(snapshot, device, pressuresRef.current, utcOffsetMinutes))
      .filter((payload): payload is SyncPayload => payload !== null);
    if (payloads.length === 0) return;

    uploadingRef.current = true;
    setUploading(true);
    try {
      await uploader.current.push(payloads);
      setLastUploadedAt(new Date());
      setAccountError(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        // Persetujuan dicabut atau pengiriman dinonaktifkan sejak status terakhir dibaca.
        await refreshStatus();
        setAccountError(errorText(error));
      } else {
        await handleApiError(error);
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  };

  const cancelReconnect = () => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    reconnectTimer.current = null;
  };

  /** Jadwalkan percobaan sambung ulang ke-`attempt` (0 = pertama); berhenti setelah RECONNECT_DELAYS_MS habis. */
  const scheduleReconnect = (attempt: number) => {
    cancelReconnect();
    if (attempt >= RECONNECT_DELAYS_MS.length) return;
    reconnectTimer.current = setTimeout(() => {
      reconnectTimer.current = null;
      void reconnectRef.current(attempt);
    }, RECONNECT_DELAYS_MS[attempt]);
  };

  /**
   * Kembali ke layar awal. Koneksi yang masih tercatat SELALU ditutup di sini -
   * termasuk yang sudah diputus perangkat/sistem - supaya kunci koneksi
   * (src/ble/core.ts) ikut lepas; tanpa itu sambung berikutnya ke perangkat
   * yang sama ditolak "sedang dipakai" dan sinkron latar selalu dilewati.
   *
   * Perangkat tersimpan hanya dilupakan bila `forget` (pengguna menekan
   * Putuskan). Putus karena di luar jangkauan atau diputus Android saat app di
   * latar bukan alasan melupakan perangkat: sinkron latar dan sambung otomatis
   * saat app dibuka bergantung padanya.
   */
  const resetToIdle = useCallback((note: string, forget = false) => {
    clearTimers();
    const previous = client.current;
    client.current = null;
    void previous?.close().catch(() => undefined);
    deviceRef.current = null;
    if (forget) void saveDevice(null);
    pressuresRef.current = [];
    daysRef.current = {};
    syncingRef.current = false;
    setLiveState(null);
    setPhase('idle');
    setScreen({ name: 'tabs' });
    setActiveTab('home');
    setBattery(null);
    setLiveBpm(null);
    setLiveValue(null);
    setConnectedBandType(null);
    setPressures([]);
    setAutoMeasure(null);
    setAutoMeasureBusy(false);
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
      cancelReconnect();
      void stopScan();
      void client.current?.close();
    },
    [],
  );

  // Saat aplikasi dibuka: pulihkan sesi EpicSehat yang tersimpan, lalu baca statusnya.
  useEffect(() => {
    void (async () => {
      applySession(await loadSession());
      setSessionReady(true);
      await refreshStatus();
    })();
    // Hanya sekali saat aplikasi dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Daftarkan tugas cadangan sekali di awal (lihat src/background/task.ts).
  useEffect(() => {
    void registerBackgroundSyncTask();
  }, []);

  // Saat aplikasi dibuka, dan setiap kali kembali ke layar: sambung otomatis
  // ke perangkat yang terakhir dipakai, supaya pengguna tidak perlu memindai &
  // memilih lagi. Android/iOS memutus koneksi BLE saat proses aplikasi
  // dihentikan (dan kadang saat app lama di latar), jadi ini bukan memulihkan
  // koneksi lama, melainkan menyambung baru secara diam-diam.
  useEffect(() => {
    void reconnectRef.current(0);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reconnectRef.current(0);
    });
    return () => subscription.remove();
  }, []);

  /**
   * Syarat sinkron latar belakang (src/background/task.ts) benar-benar
   * berguna: pasien sudah masuk, menyetujui, dan pengiriman tidak
   * dinonaktifkan. Hanya dipakai untuk menampilkan ajakan menonaktifkan
   * optimisasi baterai pada kondisi itu - tugasnya sendiri didaftarkan
   * sekali di atas dan berjalan terlepas dari ini, dijadwalkan OS.
   */
  const backgroundSyncMatters = !!session && !!syncStatus?.consentGranted && syncStatus.syncEnabled;

  // Tombol kembali Android: dari detail/diagnostik/login/consent kembali ke tab
  // semula; dari tab lain kembali ke tab Beranda dulu, baru menutup aplikasi.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen.name !== 'tabs') {
        setScreen({ name: 'tabs' });
        setDayOffset(0);
        return true;
      }
      if (activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [screen.name, activeTab]);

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
      (found) => {
        const bandType = detectBandType(found.name, found.serviceUUIDs);
        const likelyBand = bandType !== null;
        // Sembunyikan noise BLE di sekitar (headset, dsb.) yang tidak punya nama
        // dan tidak dikenali sebagai band mana pun.
        if (!found.name && !likelyBand) return;
        const scanned: ScannedDevice = { id: found.id, name: found.name || '(tanpa nama)', rssi: found.rssi, bandType, likelyBand };
        setDevices((previous) =>
          [...previous.filter((d) => d.id !== scanned.id), scanned].sort(
            (a, b) => Number(b.likelyBand) - Number(a.likelyBand) || (b.rssi ?? -999) - (a.rssi ?? -999),
          ),
        );
      },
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

  // Baterai, diagnostik, dan pengiriman perintah mentah: AirFit, Fit Band
  // Type-A, dan AirFit Pro (Veepoo) punya transport berbeda tapi semuanya
  // menyediakan send() yang sama bentuknya - lihat catatan di connect() di
  // bawah soal fitur mana yang aktif untuk band mana.
  const send = async (label: string, frame: Uint8Array) => {
    const transport = client.current?.raw;
    if (
      !(transport instanceof AirfitBandClient) &&
      !(transport instanceof FitBandATransport) &&
      !(transport instanceof VeepooTransport) &&
      !(transport instanceof YcbtTransport)
    ) {
      return;
    }
    addLog(`-> ${toHex(frame)}  ${label}`);
    try {
      await transport.send(frame);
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
    const ycbtKind = ycbtLiveKind(client.current, kind);
    if (ycbtKind) {
      await send('stop pengukuran', ycbtMeasureStop(ycbtKind));
    } else if (isFitbandLiveKind(kind)) {
      await send('stop pengukuran', liveMeasureStop(kind));
    } else if (isVeepooLive(client.current, kind)) {
      await send('stop pengukuran', kind === 'heart' ? veepooLiveHeartRateStop() : veepooBloodPressureStop());
    } else {
      await send('stop pengukuran', realtimeStop(realtimeTypeOf(kind)));
    }
  };

  const startMeasure = async (kind: Exclude<LiveMeasurement, null>) => {
    if (syncingRef.current || liveRef.current) return;
    setMessage('');
    if (kind === 'heart') setLiveBpm(null);
    else if (isFitbandLiveKind(kind)) setLiveValue(null);
    setLiveState(kind);
    const ycbtKind = ycbtLiveKind(client.current, kind);
    if (ycbtKind) {
      await send(`mulai ukur ${kind}`, ycbtMeasureStart(ycbtKind));
    } else if (isFitbandLiveKind(kind)) {
      await send(`mulai ukur ${kind}`, liveMeasureStart(kind));
    } else if (isVeepooLive(client.current, kind)) {
      if (kind === 'heart') await send('mulai detak jantung', veepooLiveHeartRateStart());
      else await send('mulai tekanan darah', veepooBloodPressureStart());
    } else {
      await send(kind === 'heart' ? 'mulai detak jantung' : 'mulai tekanan darah', realtimeStart(realtimeTypeOf(kind)));
    }
    measureTimer.current = setTimeout(() => {
      if (isFitbandLiveKind(kind)) setMessage('Pengukuran tidak berhasil. Pastikan band terpasang rapat dan tangan diam.');
      else if (kind === 'pressure') setMessage('Perangkat tidak memberi hasil tekanan darah. Coba lagi dengan tangan diam.');
      void stopMeasure();
    }, MEASURE_SECONDS[kind] * 1000);
  };

  /**
   * Cincin R99 tidak merekam HR/SpO2 sama sekali sampai monitor otomatisnya
   * dinyalakan (cincin baru: semua riwayat kosong). Dinyalakan SEKALI per
   * perangkat dengan interval minimum cincin (30 menit); cincin tidak punya
   * perintah baca status monitor (`02 07` dibalas `fc`), jadi tidak ada saklar
   * di tab Akun - pengaturan dari app SmartHealth tidak ditimpa lagi sesudahnya.
   */
  const applyYcbtMonitorDefaults = async (transport: YcbtTransport, deviceId: string) => {
    if (await hasAppliedAutoMeasureDefaults(deviceId)) return;
    const kinds: YcbtMonitorKind[] = ['heart', 'spo2'];
    let allOk = true;
    for (const kind of kinds) {
      try {
        const ok = await transport.setMonitor(kind, true);
        addLog(`Monitor otomatis ${kind}: ${ok ? 'aktif' : 'ditolak cincin'}`);
        allOk &&= ok;
      } catch (error) {
        addLog(`Gagal menyalakan monitor ${kind}: ${(error as Error).message}`);
        allOk = false;
      }
    }
    if (allOk) await markAutoMeasureDefaultsApplied(deviceId);
  };

  /**
   * Baca status pengukuran otomatis AirFit Pro dari band, dan bila `change`
   * diberikan, ubah satu saklar lebih dulu. Band hanya melayani satu perintah
   * sekaligus, jadi jalur sinkronisasi dikunci selama ini berjalan.
   *
   * `defaultsForDevice` = id perangkat yang baru tersambung: bila bawaan belum
   * pernah diterapkan padanya, pengukuran otomatis yang masih mati (HRV, stres,
   * SpO2) dinyalakan SEKALI - band lama (AirFit) juga mengukurnya tanpa diminta.
   * Sesudahnya saklar di tab Akun yang menentukan; bawaan tidak diterapkan lagi.
   */
  const runAutoMeasure = async (
    transport: VeepooTransport,
    change?: { item: AutoMeasureItem; enabled: boolean },
    defaultsForDevice?: string,
  ) => {
    syncingRef.current = true;
    setAutoMeasureBusy(true);
    try {
      if (change) {
        try {
          await transport.setAutoMeasure(change.item, change.enabled);
        } catch (error) {
          setMessage(`Gagal mengubah pengaturan: ${errorText(error)}`);
        }
      }
      try {
        let states = await transport.readAutoMeasure();
        if (defaultsForDevice && !(await hasAppliedAutoMeasureDefaults(defaultsForDevice))) {
          const toEnable = defaultsToEnable(states);
          if (toEnable) {
            let allOk = true;
            for (const item of toEnable) {
              try {
                await transport.setAutoMeasure(item, true);
              } catch (error) {
                allOk = false;
                addLog(`Gagal menyalakan pengukuran otomatis ${item}: ${errorText(error)}`);
              }
            }
            // Penanda hanya dipasang bila semuanya berhasil - kalau ada yang gagal dicoba lagi di sambungan berikutnya.
            if (allOk) await markAutoMeasureDefaultsApplied(defaultsForDevice);
            if (toEnable.length > 0) {
              states = await transport.readAutoMeasure();
              if (allOk) {
                setMessage(
                  `Pengukuran otomatis ${toEnable.map((item) => AUTO_MEASURE_LABEL[item]).join(', ')} dinyalakan di band. Bisa dimatikan di tab Akun.`,
                );
              }
            }
          }
        }
        setAutoMeasure(states);
      } catch (error) {
        addLog(`Gagal membaca pengaturan otomatis: ${errorText(error)}`);
      }
    } finally {
      syncingRef.current = false;
      setAutoMeasureBusy(false);
    }
  };

  const changeAutoMeasure = async (item: AutoMeasureItem, enabled: boolean) => {
    const transport = client.current?.raw;
    if (!(transport instanceof VeepooTransport)) return;
    if (syncingRef.current || liveRef.current) {
      setMessage('Tunggu sinkronisasi atau pengukuran selesai sebelum mengubah pengaturan.');
      return;
    }
    setMessage('');
    await runAutoMeasure(transport, { item, enabled });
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
    // Apa pun yang baru diambil dari perangkat langsung diteruskan ke EpicSehat.
    await pushToEpicSehat();
  };

  const submitLogin = async (phone: string, password: string) => {
    setAccountBusy(true);
    setAccountError(null);
    try {
      const next = await login(phone, password);
      await saveSession(next);
      applySession(next);
      uploader.current.reset();
      const status = await refreshStatus();
      // Belum ada persetujuan: langsung tawarkan, karena tanpa itu tidak ada data yang dikirim.
      setScreen(status && !status.consentGranted ? { name: 'consent' } : { name: 'tabs' });
      await pushToEpicSehat();
    } catch (error) {
      setAccountError(errorText(error));
    } finally {
      setAccountBusy(false);
    }
  };

  const agreeConsent = async () => {
    const current = sessionRef.current;
    if (!current) return;
    setAccountBusy(true);
    setAccountError(null);
    try {
      await grantConsent(current.accessToken);
      await refreshStatus();
      setScreen({ name: 'tabs' });
      await pushToEpicSehat();
    } catch (error) {
      await handleApiError(error);
      if (!sessionRef.current) setScreen({ name: 'tabs' });
    } finally {
      setAccountBusy(false);
    }
  };

  const openAccountScreen = (name: 'login' | 'consent') => {
    setAccountError(null);
    setScreen(name === 'login' ? { name: 'login' } : { name: 'consent' });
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
    // Pengukuran langsung dimulai dari halaman detail; meninggalkannya
    // membatalkan pengukuran supaya sensor band tidak terus menyala dan
    // sinkronisasi tidak tertahan.
    if (liveRef.current) void stopMeasure();
    setScreen({ name: 'tabs' });
    setDayOffset(0);
  };

  /**
   * Satu percobaan sambung ulang diam-diam ke perangkat tersimpan. Hanya saat
   * app di layar dan tidak sedang tersambung/memindai; gagal -> jadwalkan
   * percobaan berikutnya. Tidak ada perangkat tersimpan (pengguna menekan
   * Putuskan) -> berhenti.
   */
  const reconnectToStored = async (attempt: number) => {
    if (AppState.currentState !== 'active') return;
    if (phaseRef.current !== 'idle' || connectingRef.current) return;
    const stored = await loadDevice();
    if (!stored) return;
    if (!(await requestBluetoothPermissions())) return;
    if (!(await isBluetoothOn())) {
      setMessage('Bluetooth ponsel belum menyala.');
      scheduleReconnect(attempt + 1);
      return;
    }
    const ok = await connect({ id: stored.id, name: stored.name, rssi: null, bandType: stored.bandType, likelyBand: true }, true);
    if (!ok) scheduleReconnect(attempt + 1);
  };
  reconnectRef.current = reconnectToStored;

  /** Koneksi diputus perangkat/sistem (bukan oleh pengguna): bereskan, lalu coba sambung ulang. */
  const handleUnexpectedDisconnect = () => {
    resetToIdle('Koneksi ke perangkat terputus. Menyambung ulang...');
    scheduleReconnect(0);
  };

  /**
   * Sambung ke perangkat. `auto` = percobaan diam-diam (saat app dibuka /
   * sambung ulang): galat ditampilkan lebih lunak karena akan dicoba lagi.
   * true = tersambung.
   */
  const connect = async (found: ScannedDevice, auto = false): Promise<boolean> => {
    if (connectingRef.current) return false;
    connectingRef.current = true;
    cancelReconnect();
    clearTimers();
    await stopScan();
    phaseRef.current = 'connecting';
    setPhase('connecting');
    setMessage('');
    setLog([]);
    try {
      // Sinkron latar belakang mungkin sedang memegang perangkat ini (perangkat
      // hanya melayani satu koneksi) - tunggu ia selesai, jangan langsung gagal.
      if (isDeviceBusy(found.id)) {
        setMessage('Menunggu sinkronisasi latar belakang selesai...');
        await waitUntilDeviceFree(found.id, BUSY_WAIT_MS);
        setMessage('');
      }
      // Deteksi saat memindai cuma heuristik dari nama/UUID yang diiklankan -
      // paket iklan tidak selalu menyertakan service UUID-nya, jadi ini hanya
      // dipakai untuk urutan/badge "Kompatibel", BUKAN gerbang keras. Kalau
      // tidak terdeteksi, coba semua adapter terdaftar; yang benar-benar
      // menentukan cocok/tidak adalah pemeriksaan service GATT asli di dalam
      // connect() masing-masing adapter (baru ada setelah koneksi BLE sungguhan
      // terbentuk, jauh lebih bisa diandalkan daripada data iklan).
      const candidates = found.bandType ? [getAdapter(found.bandType)] : listAdapters();
      let session: BandSession | null = null;
      let bandType: BandType | null = null;
      let lastError: unknown = new Error('Perangkat ini tidak didukung aplikasi.');
      for (const adapter of candidates) {
        try {
          session = await adapter.connect(found.id, handleUnexpectedDisconnect);
          bandType = adapter.type;
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!session || !bandType) throw lastError;
      client.current = session;
      setConnectedBandType(bandType);
      // Baterai, diagnostik paket mentah, dan pengukuran detak jantung/tekanan
      // darah langsung baru digeneralisasi untuk protokol AirFit; band lain
      // butuh jalurnya sendiri di adapter masing-masing sebelum fitur ini bisa
      // ikut aktif untuknya.
      if (bandType === 'airfit' && session.raw instanceof AirfitBandClient) {
        const transport = session.raw;
        transport.onFrame((frame, raw) => {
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
              pressuresRef.current = [estimate, ...pressuresRef.current];
              setPressures(pressuresRef.current);
              void stopMeasure();
              // Perangkat tidak menyimpan riwayat tekanan darah, jadi langsung dikirim.
              void pushToEpicSehat();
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
      }
      if (bandType === 'fitband-a' && session.raw instanceof FitBandATransport) {
        const transport = session.raw;
        transport.onFrame((frame) => {
          const kind = liveRef.current;
          if (!kind || !isFitbandLiveKind(kind)) return;
          const value = parseLiveMeasure(frame, kind);
          if (value === null) return;
          setLiveValue(value);
          void stopMeasure();
          // Hasil manual ini juga baru masuk ke buffer riwayat band (lihat
          // history.ts) - sinkron ulang hari ini supaya langsung terlihat dan
          // ikut terkirim ke EpicSehat, bukan cuma tampil sekilas di kartu.
          void loadDays([0], true, false);
        });
      }
      if (bandType === 'veepoo' && session.raw instanceof VeepooTransport) {
        session.raw.onPacket((packet) => {
          // Data 5 menit/tidur bisa ratusan paket per sinkron - tidak dicatat
          // di diagnostik supaya log tidak tertimbun.
          if (packet[0] !== VeepooOpcode.Origin && packet[0] !== VeepooOpcode.Sleep) addLog(`<- ${toHex(packet)}`);
          if (liveRef.current === 'heart') {
            const reading = parseVeepooLiveHeartRate(packet);
            if (reading?.status === 'value') setLiveBpm(reading.bpm);
            else if (reading?.status === 'notWorn') {
              setMessage('Band belum terpasang di pergelangan. Pasang rapat lalu coba lagi.');
              void stopMeasure();
            }
          } else if (liveRef.current === 'pressure') {
            const reading = parseVeepooBloodPressure(packet);
            if (reading?.status === 'value') {
              const estimate = { systolic: reading.systolic, diastolic: reading.diastolic, takenAt: new Date() };
              pressuresRef.current = [estimate, ...pressuresRef.current];
              setPressures(pressuresRef.current);
              void stopMeasure();
              // Hasil manual belum ikut terbaca dari riwayat band (belum ada
              // parser tekanan darah di data 5 menit), jadi langsung dikirim.
              void pushToEpicSehat();
            } else if (reading?.status === 'error') {
              setMessage(BLOOD_PRESSURE_ERRORS[reading.reason]);
              void stopMeasure();
            }
          }
        });
      }
      if (bandType === 'ycbt' && session.raw instanceof YcbtTransport) {
        session.raw.onFrame((frame, raw) => {
          // Data riwayat bisa ratusan frame per sinkron - tidak dicatat di diagnostik.
          if (frame.group !== YcbtGroup.Health) addLog(`<- ${toHex(raw)}${frame.crcOk ? '' : '  [CRC salah]'}`);
          const kind = liveRef.current;
          if (kind !== 'heart' && kind !== 'spo2') return;
          const reading = parseYcbtLiveReading(frame);
          if (!reading) return;
          if (reading.kind === 'heart' && kind === 'heart') {
            setLiveBpm(reading.value);
          } else if (reading.kind === 'spo2' && kind === 'spo2') {
            // Jangan berhenti di angka pertama: cincin baru menyimpan hasil ke
            // riwayat setelah ia sendiri mengirim "selesai" (04 0e), teramati
            // nyata ~11 detik sesudah angka pertama (2026-12-03).
            setLiveValue(reading.value);
          } else if (reading.kind === 'finished') {
            if (!reading.ok) {
              setMessage('Cincin tidak mendapat hasil. Pakai cincin rapat di jari, tangan diam, lalu coba lagi.');
            }
            void stopMeasure();
            // Hasil manual ikut tersimpan di riwayat cincin - sinkron ulang supaya terkirim ke EpicSehat.
            if (reading.ok) void loadDays([0], true, false);
          }
        });
      }
      deviceRef.current = { id: found.id, name: found.name };
      // Dibaca layanan latar belakang (src/background/sync.ts) untuk menyambung
      // ulang sendiri tanpa memindai, termasuk saat aplikasi ini tidak terbuka.
      void saveDevice({ id: found.id, name: found.name, bandType });
      setDeviceName(found.name);
      setPhase('connected');
      if (bandType === 'airfit' && session.raw instanceof AirfitBandClient) {
        const transport = session.raw;
        // Setel jam perangkat lebih dulu dan tunggu balasannya, supaya data yang
        // direkam setelah ini jatuh di tanggal dan jam yang benar.
        const timeRequest = setTimeRequest(new Date());
        addLog(`-> ${toHex(timeRequest)}  setel jam`);
        const timeReply = await transport.collect(timeRequest, Cmd.SetTime, 500, 3000);
        if (timeReply.length === 0 || timeReply.some((frame) => frame.failed)) {
          setMessage('Jam perangkat tidak berhasil disetel. Data baru mungkin tercatat pada waktu yang keliru.');
        }
        await send('baterai', batteryRequest());
      }
      if (bandType === 'fitband-a' && session.raw instanceof FitBandATransport) {
        // Setel jam perangkat lebih dulu, sama seperti AirFit - band ini tidak
        // membalas permintaan ini (fire-and-forget, dikonfirmasi lewat probe
        // nyata), jadi tidak ada balasan yang ditunggu.
        await send('setel jam', fitbandSetTimeRequest(new Date()));
        try {
          setBattery(await session.raw.readBattery());
        } catch (error) {
          addLog(`Gagal baca baterai: ${(error as Error).message}`);
        }
      }
      if (bandType === 'veepoo' && session.raw instanceof VeepooTransport) {
        // Jam band sudah disetel saat handshake password di dalam connect()
        // (lihat VeepooTransport.confirmPassword) - di sini tinggal baterai.
        addLog(`AirFit Pro #${session.raw.deviceNumber}, firmware ${session.raw.firmware}`);
        try {
          const reading = await session.raw.readBattery();
          if (reading) setBattery(reading);
        } catch (error) {
          addLog(`Gagal baca baterai: ${(error as Error).message}`);
        }
      }
      if (bandType === 'ycbt' && session.raw instanceof YcbtTransport) {
        // Jam cincin sudah disetel dan info perangkat dibaca di dalam connect()
        // (lihat YcbtTransport.handshake).
        addLog(`Cincin #${session.raw.deviceId}, firmware ${session.raw.firmware}`);
        if (session.raw.battery) setBattery(session.raw.battery);
        await applyYcbtMonitorDefaults(session.raw, found.id);
      }
      await loadDays([0], true, false);
      if (bandType === 'veepoo' && session.raw instanceof VeepooTransport) {
        await runAutoMeasure(session.raw, undefined, found.id);
      }
      return true;
    } catch (error) {
      resetToIdle(
        auto
          ? `Perangkat ${found.name} belum terjangkau. Mencoba lagi otomatis - pastikan perangkat menyala dan dekat ponsel.`
          : `Gagal tersambung: ${(error as Error).message}`,
      );
      return false;
    } finally {
      connectingRef.current = false;
    }
  };

  /** Pengguna menekan Putuskan: tutup koneksi dan lupakan perangkat (sinkron latar ikut berhenti). */
  const disconnect = async () => {
    cancelReconnect();
    resetToIdle('', true);
  };

  /**
   * Khusus development: lewati pindai/sambung BLE supaya tab UI bisa diperiksa
   * tanpa band fisik - lihat tombol __DEV__ di welcome screen. client.current
   * sengaja dibiarkan null; semua aksi yang butuh band (send, loadDays) sudah
   * null-safe jadi tidak akan crash, hanya tidak melakukan apa-apa.
   */
  const previewUiOnly = () => {
    setDeviceName('Mode pratinjau UI');
    setBattery({ percent: 82, charging: false });
    setPhase('connected');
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
          liveValue={liveValue}
          pressures={pressures}
          measurable={measurableMetricsFor(connectedBandType).includes(screen.metric)}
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
    if (screen.name === 'login') {
      return <LoginScreen busy={accountBusy} error={accountError} onSubmit={submitLogin} onBack={goHome} />;
    }
    if (screen.name === 'consent') {
      return <ConsentScreen busy={accountBusy} error={accountError} onAgree={agreeConsent} onBack={goHome} />;
    }
    return (
      <View style={styles.tabScreen}>
        <View style={styles.tabContent}>{renderTab()}</View>
        <TabBar active={activeTab} onChange={setActiveTab} />
      </View>
    );
  };

  const renderTab = () => {
    if (activeTab === 'history') {
      return (
        <HistoryScreen
          days={days}
          dayOffset={dayOffset}
          syncing={syncing}
          weekProgress={weekProgress}
          live={live}
          liveBpm={liveBpm}
          liveValue={liveValue}
          pressures={pressures}
          onSelectDay={selectDay}
          onLoadWeek={loadWeek}
          onMeasure={startMeasure}
          onStopMeasure={stopMeasure}
        />
      );
    }
    if (activeTab === 'account') {
      return (
        <AccountScreen
          ready={sessionReady}
          session={session}
          status={syncStatus}
          uploading={uploading}
          lastUploadedAt={lastUploadedAt}
          error={accountError}
          onLogin={() => openAccountScreen('login')}
          onConsent={() => openAccountScreen('consent')}
          onRetry={() => void refreshStatus()}
          onUpload={() => void loadDays([0], true, false)}
          onLogout={() => void signOut(null)}
          batteryNotice={backgroundSyncMatters ? <BatteryOptimizationNotice /> : null}
          autoMeasure={
            connectedBandType === 'veepoo'
              ? {
                  states: autoMeasure,
                  busy: autoMeasureBusy,
                  locked: syncing || live !== null,
                  onToggle: (item, enabled) => void changeAutoMeasure(item, enabled),
                }
              : undefined
          }
          deviceName={deviceName}
          battery={battery}
          syncing={syncing}
          lastSyncedAt={lastSyncedAt}
          onDisconnect={disconnect}
        />
      );
    }
    return (
      <Dashboard
        today={days[0] ?? null}
        syncing={syncing}
        pressures={pressures}
        live={live}
        liveBpm={liveBpm}
        liveValue={liveValue}
        onRefresh={() => loadDays([0], true, false)}
        onOpenMetric={(metric) => {
          // dayOffset dipakai bersama tab Riwayat; tanpa tombol periode di halaman detail, pastikan yang tampil hari ini.
          setDayOffset(0);
          setScreen({ name: 'detail', metric });
        }}
      />
    );
  };

  return (
    <SafeAreaProvider>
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
                  {__DEV__ ? (
                    <Pressable onPress={previewUiOnly} hitSlop={8} style={styles.devPreviewLink}>
                      <Text style={styles.devPreviewText}>Lewati koneksi, pratinjau UI (dev)</Text>
                    </Pressable>
                  ) : null}
                </View>
                {devices.length > 0 ? <Text style={styles.listTitle}>Perangkat di sekitar</Text> : null}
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
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 44,
  },
  tabScreen: { flex: 1 },
  tabContent: { flex: 1 },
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
  diagnostics: { padding: 16, paddingBottom: 40 },
  diagnosticsHeader: { flexDirection: 'row', alignItems: 'center' },
  diagnosticsTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, marginLeft: 12 },
  logLine: { fontFamily: 'monospace', fontSize: 10, color: colors.muted, marginTop: 2 },
});
