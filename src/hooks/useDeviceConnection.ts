import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AppState } from 'react-native';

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
} from '../bands/airfit';
import { detectBandType, getAdapter, listAdapters } from '../bands/registry';
import { AirfitBandClient } from '../bands/airfit/transport';
import type { BandSession, BandType } from '../bands/types';
import {
  liveMeasureStart,
  liveMeasureStop,
  parseLiveMeasure,
  setTimeRequest as fitbandSetTimeRequest,
  type LiveMetricKind,
} from '../bands/fitband-a';
import { FitBandATransport } from '../bands/fitband-a/transport';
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
} from '../bands/veepoo';
import { VeepooTransport } from '../bands/veepoo/transport';
import {
  Group as YcbtGroup,
  measureStart as ycbtMeasureStart,
  measureStop as ycbtMeasureStop,
  parseLiveReading as parseYcbtLiveReading,
  type MonitorKind as YcbtMonitorKind,
} from '../bands/ycbt';
import { YcbtTransport } from '../bands/ycbt/transport';
import { RwRingTransport } from '../bands/rwring/transport';
import { isBluetoothOn, isDeviceBusy, requestBluetoothPermissions, setConnectionReleaser, startScan, stopScan, waitUntilDeviceFree } from '../ble/core';
import { APP_NAME } from '../branding';
import type { Battery } from '../domain/Battery';
import { medianBpm, type ManualHeartReading } from '../domain/manualHeart';
import {
  hasAppliedAutoMeasureDefaults,
  loadDevice,
  markAutoMeasureDefaultsApplied,
  saveDevice,
  type StoredDevice,
} from '../storage/appState';
import type { LiveMeasurement, PressureEstimate } from '../ui/Dashboard';
import type { MetricKey } from '../ui/metrics';
import type { ToastApi } from './useToast';

export type Phase = 'idle' | 'scanning' | 'connecting' | 'connected';

/** Hasil pindai setelah dicocokkan ke registry band (src/bands/registry.ts). */
export interface ScannedDevice {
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
export const measurableMetricsFor = (bandType: BandType | null): MetricKey[] => {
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

export interface DeviceConnectionOptions {
  /** Sesi band aktif; dimiliki bersama hook data hari (yang membacanya untuk mengambil hari). */
  clientRef: MutableRefObject<BandSession | null>;
  liveRef: MutableRefObject<LiveMeasurement>;
  syncingRef: MutableRefObject<boolean>;
  /** Perangkat yang sedang tersambung; dibaca hook akun untuk mengirim data ke EpicSehat. */
  deviceRef: MutableRefObject<{ id: string; name: string; bandType?: BandType } | null>;
  toast: ToastApi;
  loadDays: (offsets: number[], force: boolean, showProgress: boolean) => Promise<void>;
  addPressure: (estimate: PressureEstimate) => void;
  addHeartReading: (reading: ManualHeartReading) => void;
  /** Lupakan data hari milik perangkat yang baru dilupakan pengguna (memori dan cache). */
  clearData: () => void | Promise<void>;
  /** Perangkat baru tersambung: data cache milik perangkat lain dibuang. */
  adoptDevice: (deviceId: string) => void;
  pushToEpicSehat: () => Promise<void>;
  /**
   * Boleh menyambung otomatis ke perangkat tersimpan (meminta izin Bluetooth
   * bila perlu). false selama pengaturan dibaca dan selama onboarding belum
   * selesai - dialog izin sistem tidak boleh muncul sebelum onboarding.
   */
  autoConnect: boolean;
}

/**
 * Semua urusan perangkat: pindai, sambung/sambung ulang, pengukuran langsung,
 * baterai, pengukuran otomatis di perangkat, dan diagnostik. Tidak tahu apa pun
 * soal layar/tab - koneksi yang putus hanya mengubah `phase` dan menampilkan
 * toast; data yang sudah diambil dan layar yang sedang dibuka tidak disentuh.
 */
export function useDeviceConnection(options: DeviceConnectionOptions) {
  const client = options.clientRef;
  const liveRef = options.liveRef;
  const syncingRef = options.syncingRef;
  const deviceRef = options.deviceRef;
  // Listener paket dan timer dibuat sekali lalu hidup lama; mereka harus selalu
  // memanggil versi terbaru dari fungsi-fungsi di bawah, bukan salinan lama.
  const latest = useRef(options);
  latest.current = options;
  const toast: ToastApi = {
    toast: null,
    show: (...args) => latest.current.toast.show(...args),
    clear: () => latest.current.toast.clear(),
  };
  const loadDays = (offsets: number[], force: boolean, showProgress: boolean) =>
    latest.current.loadDays(offsets, force, showProgress);
  const pushToEpicSehat = () => latest.current.pushToEpicSehat();
  const addPressure = (estimate: PressureEstimate) => latest.current.addPressure(estimate);

  const [phase, setPhase] = useState<Phase>('idle');
  const [devices, setDevices] = useState<ScannedDevice[]>([]);
  const [deviceName, setDeviceName] = useState('');
  // undefined = penyimpanan belum dibaca; null = belum ada perangkat tersimpan.
  const [storedDevice, setStoredDevice] = useState<StoredDevice | null | undefined>(undefined);
  const [battery, setBattery] = useState<Battery | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [live, setLive] = useState<LiveMeasurement>(null);
  const [liveBpm, setLiveBpm] = useState<number | null>(null);
  const [liveValue, setLiveValue] = useState<number | null>(null);
  const [connectedBandType, setConnectedBandType] = useState<BandType | null>(null);
  // Saklar pengukuran otomatis di band (khusus AirFit Pro); null = belum dibaca.
  const [autoMeasure, setAutoMeasure] = useState<AutoMeasureStates | null>(null);
  const [autoMeasureBusy, setAutoMeasureBusy] = useState(false);
  // Percobaan sambung otomatis pertama sudah selesai (tersambung, gagal, atau tidak ada yang disambung) - dipakai splash.
  const [initialAttemptDone, setInitialAttemptDone] = useState(false);

  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const measureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bacaan selama pengukuran detak jantung; null = tidak ada yang akan disimpan.
  const heartSamples = useRef<number[] | null>(null);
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
   * Kembali ke keadaan "tidak tersambung". Koneksi yang masih tercatat SELALU
   * ditutup di sini - termasuk yang sudah diputus perangkat/sistem - supaya
   * kunci koneksi (src/ble/core.ts) ikut lepas; tanpa itu sambung berikutnya ke
   * perangkat yang sama ditolak "sedang dipakai" dan sinkron latar selalu dilewati.
   *
   * Yang TIDAK dilakukan (berbeda dari versi sebelum navigasi dipisah dari
   * koneksi): menghapus data hari yang sudah diambil dan memindahkan pengguna ke
   * layar lain - layar apa pun yang sedang dibuka tetap, hanya status koneksinya
   * yang berubah.
   *
   * Perangkat tersimpan hanya dilupakan bila `forget` (pengguna menekan
   * Putuskan). Putus karena di luar jangkauan atau diputus Android saat app di
   * latar bukan alasan melupakan perangkat: sinkron latar dan sambung otomatis
   * saat app dibuka bergantung padanya.
   */
  const resetToIdle = useCallback((note: string, forget = false, level: 'warning' | 'error' = 'warning') => {
    clearTimers();
    heartSamples.current = null;
    const previous = client.current;
    client.current = null;
    void previous?.close().catch(() => undefined);
    deviceRef.current = null;
    if (forget) {
      void saveDevice(null);
      setStoredDevice(null);
      setDeviceName('');
      void latest.current.clearData();
    }
    syncingRef.current = false;
    setLiveState(null);
    setPhase('idle');
    setBattery(null);
    setLiveBpm(null);
    setLiveValue(null);
    setConnectedBandType(null);
    setAutoMeasure(null);
    setAutoMeasureBusy(false);
    if (note) latest.current.toast.show(note, level);
    else latest.current.toast.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      clearTimers();
      cancelReconnect();
      void stopScan();
      void client.current?.close();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Baca perangkat tersimpan sekali saat dibuka: nama untuk tampilan saat belum
  // tersambung, dan keputusan layar awal (belum ada perangkat -> layar pasangkan).
  useEffect(() => {
    void loadDevice().then((stored) => {
      setStoredDevice(stored);
      if (stored) setDeviceName((current) => current || stored.name);
    });
  }, []);

  // Aplikasi di latar tetapi masih memegang koneksi: lepaskan bila menganggur,
  // supaya pengukuran terjadwal bisa memakai perangkat. Tersambung lagi sendiri
  // saat aplikasi kembali ke layar.
  useEffect(() => {
    setConnectionReleaser(async (deviceId) => {
      const session = client.current;
      if (AppState.currentState === 'active' || !session || session.deviceId !== deviceId) return;
      if (syncingRef.current || liveRef.current || connectingRef.current) return;
      client.current = null;
      // Ditunggu sampai benar-benar putus, supaya tidak memutus koneksi berikutnya.
      await session.close().catch(() => undefined);
      resetToIdle('');
    });
    return () => setConnectionReleaser(null);
    // syncingRef/liveRef adalah ref milik App, identitasnya tetap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetToIdle]);

  // Saat aplikasi dibuka, dan setiap kali kembali ke layar: sambung otomatis
  // ke perangkat yang terakhir dipakai, supaya pengguna tidak perlu memindai &
  // memilih lagi. Android/iOS memutus koneksi BLE saat proses aplikasi
  // dihentikan (dan kadang saat app lama di latar), jadi ini bukan memulihkan
  // koneksi lama, melainkan menyambung baru secara diam-diam.
  useEffect(() => {
    if (!options.autoConnect) return;
    void reconnectRef.current(0).finally(() => setInitialAttemptDone(true));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reconnectRef.current(0);
    });
    return () => subscription.remove();
  }, [options.autoConnect]);

  const scan = async () => {
    toast.clear();
    if (!(await requestBluetoothPermissions())) {
      toast.show(`Izin Bluetooth ditolak. Izinkan lewat Pengaturan > Aplikasi > ${APP_NAME}.`);
      return;
    }
    if (!(await isBluetoothOn())) {
      toast.show('Bluetooth ponsel belum menyala.', 'warning');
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
        toast.show(`Pencarian gagal: ${error}`);
      },
    );
    scanTimer.current = setTimeout(() => {
      void stopScan();
      setPhase((current) => (current === 'scanning' ? 'idle' : current));
    }, SCAN_SECONDS * 1000);
  };

  /** Hentikan pindai yang sedang berjalan (mis. pengguna meninggalkan layar pasangkan). */
  const stopScanning = () => {
    if (scanTimer.current) clearTimeout(scanTimer.current);
    scanTimer.current = null;
    void stopScan();
    setPhase((current) => (current === 'scanning' ? 'idle' : current));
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
      !(transport instanceof YcbtTransport) &&
      !(transport instanceof RwRingTransport)
    ) {
      return;
    }
    addLog(`-> ${toHex(frame)}  ${label}`);
    try {
      await transport.send(frame);
    } catch (error) {
      toast.show(`Gagal mengirim (${label}): ${(error as Error).message}`);
    }
  };

  const recordBpm = (bpm: number) => {
    setLiveBpm(bpm);
    heartSamples.current?.push(bpm);
  };

  /** Pengukuran detak jantung selesai: simpan nilai tengahnya lalu kirim ke EpicSehat. */
  const saveHeartResult = () => {
    const samples = heartSamples.current;
    const deviceId = deviceRef.current?.id;
    heartSamples.current = null;
    if (!samples || !deviceId) return;
    const bpm = medianBpm(samples);
    if (bpm === null) {
      toast.show('Hasil belum tersimpan: bacaan terlalu sedikit. Ukur lagi dengan tangan diam.', 'warning');
      return;
    }
    latest.current.addHeartReading({ bpm, takenAt: Date.now(), deviceId });
    toast.show(`Tersimpan: ${bpm} bpm`, 'success');
    void pushToEpicSehat();
  };

  /** Akhiri pengukuran live yang sedang berjalan dan beri tahu perangkat. */
  const stopMeasure = async () => {
    const kind = liveRef.current;
    if (!kind) return;
    if (measureTimer.current) clearTimeout(measureTimer.current);
    measureTimer.current = null;
    setLiveState(null);
    if (kind === 'heart') saveHeartResult();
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
    toast.clear();
    heartSamples.current = kind === 'heart' ? [] : null;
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
      if (isFitbandLiveKind(kind)) toast.show('Pengukuran tidak berhasil. Pastikan band terpasang rapat dan tangan diam.', 'warning');
      else if (kind === 'pressure') toast.show('Perangkat tidak memberi hasil tekanan darah. Coba lagi dengan tangan diam.', 'warning');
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
          toast.show(`Gagal mengubah pengaturan: ${errorText(error)}`);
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
                toast.show(
                  `Pengukuran otomatis ${toEnable.map((item) => AUTO_MEASURE_LABEL[item]).join(', ')} dinyalakan di band. Bisa dimatikan di Setting.`,
                  'success',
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
      toast.show('Tunggu sinkronisasi atau pengukuran selesai sebelum mengubah pengaturan.', 'warning');
      return;
    }
    toast.clear();
    await runAutoMeasure(transport, { item, enabled });
  };
  /**
   * Satu percobaan sambung ulang diam-diam ke perangkat tersimpan. Hanya saat
   * app di layar dan tidak sedang tersambung/memindai; gagal -> jadwalkan
   * percobaan berikutnya. Tidak ada perangkat tersimpan (pengguna menekan
   * Putuskan) -> berhenti.
   */
  const reconnectToStored = async (attempt: number) => {
    if (!latest.current.autoConnect) return;
    if (AppState.currentState !== 'active') return;
    if (phaseRef.current !== 'idle' || connectingRef.current) return;
    const stored = await loadDevice();
    if (!stored) return;
    if (!(await requestBluetoothPermissions())) return;
    if (!(await isBluetoothOn())) {
      toast.show('Bluetooth ponsel belum menyala.', 'warning');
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
    toast.clear();
    setLog([]);
    try {
      // Sinkron latar belakang mungkin sedang memegang perangkat ini (perangkat
      // hanya melayani satu koneksi) - tunggu ia selesai, jangan langsung gagal.
      if (isDeviceBusy(found.id)) {
        toast.show('Menunggu sinkronisasi latar belakang selesai...', 'info', 0);
        await waitUntilDeviceFree(found.id, BUSY_WAIT_MS);
        toast.clear();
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
      latest.current.adoptDevice(found.id);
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
              if (reading.status === 'value') recordBpm(reading.value);
              else if (reading.status === 'error') {
                heartSamples.current = null;
                toast.show(`Perangkat menolak pengukuran (kode ${reading.errorCode}). Pastikan terpasang di pergelangan.`);
                void stopMeasure();
              }
            }
          } else if (liveRef.current === 'pressure') {
            const reading = parseBloodPressure(frame);
            if (reading?.status === 'value') {
              const estimate = { systolic: reading.systolic, diastolic: reading.diastolic, takenAt: new Date() };
              addPressure(estimate);
              void stopMeasure();
              // Perangkat tidak menyimpan riwayat tekanan darah, jadi langsung dikirim.
              void pushToEpicSehat();
            } else if (reading?.status === 'error') {
              toast.show(`Perangkat menolak pengukuran (kode ${reading.errorCode}). Pastikan terpasang di pergelangan.`);
              void stopMeasure();
            }
          }

          // Perangkat mengakhiri pengukuran sendiri.
          if (frame.cmd === Cmd.RealtimeStop && liveRef.current) {
            if (measureTimer.current) clearTimeout(measureTimer.current);
            measureTimer.current = null;
            if (liveRef.current === 'heart') saveHeartResult();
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
            if (reading?.status === 'value') recordBpm(reading.bpm);
            else if (reading?.status === 'notWorn') {
              heartSamples.current = null;
              toast.show('Band belum terpasang di pergelangan. Pasang rapat lalu coba lagi.');
              void stopMeasure();
            }
          } else if (liveRef.current === 'pressure') {
            const reading = parseVeepooBloodPressure(packet);
            if (reading?.status === 'value') {
              const estimate = { systolic: reading.systolic, diastolic: reading.diastolic, takenAt: new Date() };
              addPressure(estimate);
              void stopMeasure();
              // Hasil manual belum ikut terbaca dari riwayat band (belum ada
              // parser tekanan darah di data 5 menit), jadi langsung dikirim.
              void pushToEpicSehat();
            } else if (reading?.status === 'error') {
              toast.show(BLOOD_PRESSURE_ERRORS[reading.reason]);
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
            recordBpm(reading.value);
          } else if (reading.kind === 'spo2' && kind === 'spo2') {
            // Jangan berhenti di angka pertama: cincin baru menyimpan hasil ke
            // riwayat setelah ia sendiri mengirim "selesai" (04 0e), teramati
            // nyata ~11 detik sesudah angka pertama (2026-12-03).
            setLiveValue(reading.value);
          } else if (reading.kind === 'finished') {
            if (!reading.ok) {
              heartSamples.current = null;
              toast.show('Cincin tidak mendapat hasil. Pakai cincin rapat di jari, tangan diam, lalu coba lagi.');
            }
            void stopMeasure();
            // Hasil manual ikut tersimpan di riwayat cincin - sinkron ulang supaya terkirim ke EpicSehat.
            if (reading.ok) void loadDays([0], true, false);
          }
        });
      }
      if (bandType === 'rwring' && session.raw instanceof RwRingTransport) {
        session.raw.onFrame((frame, raw) => {
          // Balasan riwayat bisa ribuan byte - cukup ringkasannya di diagnostik.
          const head = raw.length > 48 ? `${toHex(raw.subarray(0, 48))} ... (${raw.length} byte)` : toHex(raw);
          addLog(`<- ${head}${frame.crcOk ? '' : '  [CRC salah]'}`);
        });
      }
      deviceRef.current = { id: found.id, name: found.name, bandType };
      // Dibaca layanan latar belakang (src/background/sync.ts) untuk menyambung
      // ulang sendiri tanpa memindai, termasuk saat aplikasi ini tidak terbuka.
      const stored: StoredDevice = { id: found.id, name: found.name, bandType };
      void saveDevice(stored);
      setStoredDevice(stored);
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
          toast.show('Jam perangkat tidak berhasil disetel. Data baru mungkin tercatat pada waktu yang keliru.');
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
      if (bandType === 'rwring' && session.raw instanceof RwRingTransport) {
        // Sesi, zona waktu, jam, baterai, firmware, dan target tasbih sudah
        // dibaca di dalam connect() (lihat RwRingTransport.handshake).
        addLog(`Cincin tasbih, firmware ${session.raw.firmware || '?'}, target tasbih ${session.raw.tasbihGoal ?? '?'}`);
        if (session.raw.battery) setBattery(session.raw.battery);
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
        false,
        auto ? 'warning' : 'error',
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

  return {
    phase,
    devices,
    deviceName,
    storedDevice,
    battery,
    initialAttemptDone,
    log,
    live,
    liveBpm,
    liveValue,
    connectedBandType,
    autoMeasure,
    autoMeasureBusy,
    scan,
    stopScanning,
    connect,
    disconnect,
    previewUiOnly,
    startMeasure,
    stopMeasure,
    changeAutoMeasure,
    cancelReconnect,
    /** Coba sambung ulang ke perangkat tersimpan sekarang (mis. dari badge "tidak terhubung"). */
    reconnectNow: () => reconnectRef.current(0),
  };
}
