import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';

const getStatus = vi.fn();
const uploadDay = vi.fn();
const loadSession = vi.fn();
const clearSession = vi.fn();
const connect = vi.fn();
const close = vi.fn();
const syncDay = vi.fn();
const loadDevice = vi.fn();
const loadLastSyncedAt = vi.fn();
const saveLastSyncedAt = vi.fn();
const saveSyncIntervalMinutes = vi.fn();
const saveCachedDay = vi.fn();

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return { ...actual, getStatus: (...args: unknown[]) => getStatus(...args), uploadDay: (...args: unknown[]) => uploadDay(...args) };
});
vi.mock('../api/sessionStore', () => ({
  loadSession: (...args: unknown[]) => loadSession(...args),
  clearSession: (...args: unknown[]) => clearSession(...args),
}));
// ble/core importe 'react-native' dan 'react-native-ble-plx' - tidak bisa
// dimuat di lingkungan test (node), jadi seluruh modulnya ditiru.
const isDeviceBusy = vi.fn().mockReturnValue(false);
const abortConnection = vi.fn();
vi.mock('../ble/core', () => ({
  isDeviceBusy: (...args: unknown[]) => isDeviceBusy(...args),
  abortConnection: (...args: unknown[]) => abortConnection(...args),
}));
const getAdapter = vi.fn();
vi.mock('../bands/registry', () => ({
  getAdapter: (...args: unknown[]) => getAdapter(...args),
}));
vi.mock('../sync/syncDay', () => ({ syncDay: (...args: unknown[]) => syncDay(...args) }));
vi.mock('../storage/appState', () => ({
  loadDevice: (...args: unknown[]) => loadDevice(...args),
  loadLastSyncedAt: (...args: unknown[]) => loadLastSyncedAt(...args),
  saveLastSyncedAt: (...args: unknown[]) => saveLastSyncedAt(...args),
  saveSyncIntervalMinutes: (...args: unknown[]) => saveSyncIntervalMinutes(...args),
}));

// Cache memakai AsyncStorage (modul native) - ditiru.
vi.mock('../storage/dayCache', () => ({
  loadHeartReadings: async () => [],
  saveCachedDay: (...args: unknown[]) => saveCachedDay(...args),
}));

const { runBackgroundSyncOnce } = await import('./sync');

const session = { accessToken: 'tok', patientName: 'Budi' };
const status = {
  consentGranted: true,
  syncIntervals: { fastMinutes: 15, standardMinutes: 60, dailyMinutes: 1440 },
  syncEnabled: true,
  lastSyncedAt: null,
};
const device = { id: '31:30:46:31:EF:04', name: 'Perangkat uji', bandType: 'airfit' as const };
const emptySnapshot = (date: string) => ({
  date,
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
});

describe('runBackgroundSyncOnce', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSession.mockResolvedValue(session);
    getStatus.mockResolvedValue(status);
    loadDevice.mockResolvedValue(device);
    // Belum pernah tersambung -> setiap tier langsung dianggap jatuh waktu.
    loadLastSyncedAt.mockResolvedValue(null);
    getAdapter.mockReturnValue({ connect: (...args: unknown[]) => connect(...args) });
    connect.mockResolvedValue({ close });
    close.mockResolvedValue(undefined);
    syncDay.mockResolvedValue(emptySnapshot('2026-11-16'));
    isDeviceBusy.mockReturnValue(false);
  });

  it('tidak merebut koneksi yang sedang dipakai layar lain', async () => {
    isDeviceBusy.mockReturnValue(true);
    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'skipped', reason: 'device-busy' });
    expect(connect).not.toHaveBeenCalled();
  });

  it('tidak melakukan apa pun bila belum ada sesi', async () => {
    loadSession.mockResolvedValue(null);
    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'skipped', reason: 'no-session' });
    expect(getStatus).not.toHaveBeenCalled();
  });

  it('sesi yang ditolak server (401) dihapus dan dilaporkan sebagai tanpa sesi', async () => {
    getStatus.mockRejectedValue(new ApiError('Sesi berakhir.', 401));
    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'skipped', reason: 'no-session' });
    expect(clearSession).toHaveBeenCalled();
  });

  it('dilewati bila persetujuan belum ada atau pengiriman dinonaktifkan', async () => {
    getStatus.mockResolvedValue({ ...status, consentGranted: false });
    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'skipped', reason: 'disabled' });
  });

  it('dilewati bila belum ada tier yang jatuh waktu', async () => {
    // Semua tier baru saja tersinkron -> belum ada yang jatuh waktu.
    loadLastSyncedAt.mockResolvedValue(new Date());
    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'skipped', reason: 'not-due' });
    expect(connect).not.toHaveBeenCalled();
  });

  it('tetap berjalan walau belum waktunya ketika force=true', async () => {
    loadLastSyncedAt.mockResolvedValue(new Date());
    uploadDay.mockResolvedValue({ date: '2026-11-16', samplesSaved: 0, dailySummaries: [] });
    expect((await runBackgroundSyncOnce(true)).kind).toBe('ok');
    expect(connect).toHaveBeenCalled();
  });

  it('dilewati bila belum pernah tersambung ke perangkat', async () => {
    loadDevice.mockResolvedValue(null);
    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'skipped', reason: 'no-device' });
  });

  it('berhasil: menyambung, mengambil, dan mengunggah, lalu mencatat waktu sinkron', async () => {
    syncDay.mockResolvedValue({
      ...emptySnapshot('2026-11-16'),
      heartRate: [{ minuteOfDay: 600, value: 72 }],
    });
    uploadDay.mockResolvedValue({ date: '2026-11-16', samplesSaved: 1, dailySummaries: [] });
    const outcome = await runBackgroundSyncOnce();
    expect(outcome).toEqual({ kind: 'ok', samplesSaved: 1 });
    expect(connect).toHaveBeenCalledWith(device.id, expect.any(Function));
    expect(close).toHaveBeenCalled();
    // Hasil ambil juga disalin ke cache 7 hari, berkunci tanggal hari ini.
    expect(saveCachedDay).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      expect.objectContaining({ deviceId: device.id, fetchedAt: expect.any(Number) }),
    );
    // Status tier disimpan lokal untuk layanan latar belakang berikutnya.
    expect(saveSyncIntervalMinutes).toHaveBeenCalledWith('fast', 15);
    expect(saveSyncIntervalMinutes).toHaveBeenCalledWith('standard', 60);
    expect(saveSyncIntervalMinutes).toHaveBeenCalledWith('daily', 1440);
    // Semua tier jatuh waktu (belum pernah tersambung) -> ketiganya dicatat.
    expect(saveLastSyncedAt).toHaveBeenCalledWith('fast', expect.any(Date));
    expect(saveLastSyncedAt).toHaveBeenCalledWith('standard', expect.any(Date));
    expect(saveLastSyncedAt).toHaveBeenCalledWith('daily', expect.any(Date));
  });

  it('tier yang belum jatuh waktu dikosongkan dari payload dan tidak dicatat ulang', async () => {
    // Tier cepat belum pernah tersambung (jatuh waktu); standar & harian baru saja tersinkron.
    loadLastSyncedAt.mockImplementation((tier: string) => Promise.resolve(tier === 'fast' ? null : new Date()));
    syncDay.mockResolvedValue({
      ...emptySnapshot('2026-11-16'),
      heartRate: [{ minuteOfDay: 600, value: 72 }],
      sleep: { startMinute: 60, endMinute: 300, segments: [{ stage: 'deep', minutes: 120 }] },
    });
    uploadDay.mockResolvedValue({ date: '2026-11-16', samplesSaved: 1, dailySummaries: [] });

    const outcome = await runBackgroundSyncOnce();
    expect(outcome).toEqual({ kind: 'ok', samplesSaved: 1 });
    expect(uploadDay).toHaveBeenCalledWith(
      session.accessToken,
      expect.objectContaining({ heartRate: [{ minuteOfDay: 600, value: 72 }] }),
    );
    expect(uploadDay.mock.calls[0][1]).not.toHaveProperty('sleep');
    expect(saveLastSyncedAt).toHaveBeenCalledWith('fast', expect.any(Date));
    expect(saveLastSyncedAt).not.toHaveBeenCalledWith('standard', expect.any(Date));
    expect(saveLastSyncedAt).not.toHaveBeenCalledWith('daily', expect.any(Date));
  });

  it('hari tanpa data sama sekali tidak diunggah, tapi tetap dianggap berhasil', async () => {
    const outcome = await runBackgroundSyncOnce();
    expect(outcome).toEqual({ kind: 'ok', samplesSaved: 0 });
    expect(uploadDay).not.toHaveBeenCalled();
  });

  it('kegagalan koneksi dilaporkan sebagai galat, tetap menutup klien bila sempat terbentuk', async () => {
    connect.mockRejectedValue(new Error('Perangkat tidak ditemukan.'));
    const outcome = await runBackgroundSyncOnce();
    expect(outcome).toEqual({ kind: 'error', message: 'Perangkat tidak ditemukan.' });
    expect(close).not.toHaveBeenCalled();
  });

  it('saat waktu habis: koneksi dibatalkan, dan yang terbentuk terlambat tetap ditutup', async () => {
    vi.useFakeTimers();
    let resolveLate: (value: { close: typeof close }) => void = () => undefined;
    connect.mockReturnValue(new Promise((resolve) => (resolveLate = resolve)));
    abortConnection.mockResolvedValue(undefined);
    const pending = runBackgroundSyncOnce();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(await pending).toEqual({ kind: 'error', message: 'Perangkat tidak merespons dalam waktu yang wajar.' });
    expect(abortConnection).toHaveBeenCalledWith(device.id);
    expect(close).not.toHaveBeenCalled();
    resolveLate({ close });
    await vi.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('dekat tengah malam ikut mengambil data kemarin', async () => {
    vi.setSystemTime(new Date(2026, 10, 16, 0, 30));
    uploadDay.mockResolvedValue({ date: '2026-11-16', samplesSaved: 0, dailySummaries: [] });
    syncDay.mockImplementation((_client: unknown, offset: number) => emptySnapshot(offset === 0 ? '2026-11-16' : '2026-11-15'));
    await runBackgroundSyncOnce();
    expect(syncDay).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
