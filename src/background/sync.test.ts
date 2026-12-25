import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api/client';
import { dateKeyOfOffset } from '../domain/dayKey';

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
const loadCachedDays = vi.fn();
const loadPressureSlot = vi.fn();
const savePressureSlot = vi.fn();
const appendPressure = vi.fn();
const loadPressures = vi.fn();
const measureAirfitPressure = vi.fn();
const loadBackfilledDays = vi.fn();
const saveBackfilledDays = vi.fn();
const releaseIdleConnection = vi.fn();
vi.mock('../bands/airfit/measure', () => ({ measureAirfitPressure: (...args: unknown[]) => measureAirfitPressure(...args) }));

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
  releaseIdleConnection: (...args: unknown[]) => releaseIdleConnection(...args),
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
  loadPressureSlot: () => loadPressureSlot(),
  loadBackfilledDays: () => loadBackfilledDays(),
  saveBackfilledDays: (...args: unknown[]) => saveBackfilledDays(...args),
  savePressureSlot: (...args: unknown[]) => savePressureSlot(...args),
}));

// Cache memakai AsyncStorage (modul native) - ditiru.
vi.mock('../storage/dayCache', () => ({
  loadHeartReadings: async () => [],
  loadCachedDays: () => loadCachedDays(),
  saveCachedDay: (...args: unknown[]) => saveCachedDay(...args),
  appendPressure: (...args: unknown[]) => appendPressure(...args),
  loadPressures: () => loadPressures(),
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
    // Bawaan: kemarin sudah final, supaya hasil tes tidak bergantung jam menjalankannya.
    loadCachedDays.mockImplementation(async () => ({ [dateKeyOfOffset(1)]: { fetchedAt: Number.MAX_SAFE_INTEGER } }));
    // Bawaan: semua hari lampau sudah disusulkan.
    loadBackfilledDays.mockResolvedValue([1, 2, 3, 4, 5, 6].map((offset) => dateKeyOfOffset(offset, new Date(2026, 10, 16))));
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
    loadPressureSlot.mockResolvedValue(null);
    loadPressures.mockResolvedValue([]);
    measureAirfitPressure.mockResolvedValue(null);
    // Siang hari, di luar jadwal tekanan darah, supaya hasil tes tidak bergantung jam menjalankannya.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 16, 12, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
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

  it('dini hari mengambil ulang kemarin yang belum final, untuk pengingat pagi', async () => {
    vi.setSystemTime(new Date(2026, 10, 16, 3, 0));
    loadCachedDays.mockResolvedValue({});
    uploadDay.mockResolvedValue({ date: '2026-11-16', samplesSaved: 0, dailySummaries: [] });
    syncDay.mockImplementation((_client: unknown, offset: number) => emptySnapshot(offset === 0 ? '2026-11-16' : '2026-11-15'));
    await runBackgroundSyncOnce();
    expect(syncDay).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('pada jam terjadwal mengukur tekanan darah dan mengirimnya walau belum ada tier yang jatuh waktu', async () => {
    vi.setSystemTime(new Date(2026, 10, 16, 22, 10));
    loadLastSyncedAt.mockResolvedValue(new Date());
    measureAirfitPressure.mockResolvedValue({ systolic: 118, diastolic: 75 });
    loadPressures.mockResolvedValue([{ systolic: 118, diastolic: 75, takenAt: Date.now() }]);
    uploadDay.mockResolvedValue({ date: '2026-11-16', samplesSaved: 1, dailySummaries: [] });

    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'ok', samplesSaved: 1 });
    expect(appendPressure).toHaveBeenCalledWith(expect.objectContaining({ systolic: 118, diastolic: 75 }));
    expect(savePressureSlot).toHaveBeenCalledWith('2026-11-16-22');
    expect(uploadDay.mock.calls[0][1]).toMatchObject({
      device: { type: 'airfit' },
      bloodPressureEstimates: [{ minuteOfDay: 22 * 60 + 10, systolic: 118, diastolic: 75 }],
    });
  });

  it('tidak mengukur dua kali dalam rentang yang sama', async () => {
    vi.setSystemTime(new Date(2026, 10, 16, 22, 30));
    loadPressureSlot.mockResolvedValue('2026-11-16-22');
    await runBackgroundSyncOnce();
    expect(measureAirfitPressure).not.toHaveBeenCalled();
  });

  const fullDay = (date: string) => ({
    ...emptySnapshot(date),
    summary: { steps: 5000, distanceM: 3000, caloriesKcal: 200 },
    heartRate: [{ minuteOfDay: 600, value: 72 }],
  });

  it('menyusulkan hari lampau yang belum terkirim, terlama dulu dan paling banyak dua', async () => {
    loadBackfilledDays.mockResolvedValue([]);
    loadCachedDays.mockResolvedValue({});
    syncDay.mockImplementation(async (_client: unknown, offset: number) => fullDay(dateKeyOfOffset(offset)));
    uploadDay.mockResolvedValue({ date: '', samplesSaved: 1, dailySummaries: [] });

    expect(await runBackgroundSyncOnce()).toEqual({ kind: 'ok', samplesSaved: 3 });
    expect(syncDay.mock.calls.map((call) => call[1])).toEqual([0, 6, 5]);
    expect(saveBackfilledDays).toHaveBeenCalledWith(['2026-11-11', '2026-11-10']);
  });

  it('memakai cache yang sudah final tanpa membaca perangkat lagi', async () => {
    loadBackfilledDays.mockResolvedValue(['2026-11-14', '2026-11-13', '2026-11-12', '2026-11-11', '2026-11-10']);
    loadCachedDays.mockResolvedValue({
      '2026-11-15': { snapshot: fullDay('2026-11-15'), fetchedAt: Number.MAX_SAFE_INTEGER, deviceId: device.id },
    });
    uploadDay.mockResolvedValue({ date: '', samplesSaved: 1, dailySummaries: [] });

    await runBackgroundSyncOnce();
    expect(syncDay).toHaveBeenCalledTimes(1);
    expect(uploadDay).toHaveBeenCalledWith(session.accessToken, expect.objectContaining({ date: '2026-11-15' }));
  });

  it('hari lampau tanpa data tidak dikirim; yang gagal terkirim dicoba lagi', async () => {
    loadBackfilledDays.mockResolvedValue([]);
    loadCachedDays.mockResolvedValue({});
    syncDay.mockImplementation(async (_client: unknown, offset: number) =>
      offset === 5 ? fullDay(dateKeyOfOffset(offset)) : emptySnapshot(dateKeyOfOffset(offset)),
    );
    uploadDay.mockRejectedValue(new Error('jaringan'));

    expect((await runBackgroundSyncOnce()).kind).toBe('ok');
    expect(uploadDay).toHaveBeenCalledTimes(1);
    expect(saveBackfilledDays).toHaveBeenCalledWith(['2026-11-10']);
  });

  it('pengukuran gagal dicoba lagi pada putaran berikutnya', async () => {
    vi.setSystemTime(new Date(2026, 10, 16, 4, 5));
    await runBackgroundSyncOnce();
    expect(measureAirfitPressure).toHaveBeenCalled();
    expect(savePressureSlot).not.toHaveBeenCalled();
  });
});
