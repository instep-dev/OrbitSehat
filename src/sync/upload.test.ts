import { describe, expect, it, vi } from 'vitest';

// client.ts memanggil refreshSessionToken() saat sesi diperpanjang; sessionStore.ts
// sungguhan memuat expo-secure-store, yang tidak bisa dimuat di lingkungan test (node).
const refreshSessionToken = vi.fn();
vi.mock('../api/sessionStore', () => ({ loadSession: vi.fn(async () => null), refreshSessionToken: (...args: unknown[]) => refreshSessionToken(...args) }));

import { ApiError, getStatus, login, uploadDay } from '../api/client';
import { buildSyncPayload, type SyncPayload } from './payload';
import type { DaySnapshot } from './syncDay';
import { DayUploader } from './uploader';

const device = { id: '31:30:46:31:EF:04', name: 'Perangkat uji' };

const snapshot = (overrides: Partial<DaySnapshot> = {}): DaySnapshot => ({
  date: '2026-11-16',
  summary: { steps: 5726, distanceM: 4100, caloriesKcal: 210.5 },
  steps: [{ date: '2026-11-16', minuteOfDay: 480, steps: 900, distanceM: 640, caloriesKcal: 31.2 }],
  heartRate: [
    { minuteOfDay: 600, value: 72 },
    { minuteOfDay: 605, value: 0 },
  ],
  stress: [{ minuteOfDay: 630, value: 32 }],
  hrv: [{ minuteOfDay: 630, value: 48 }],
  spo2: [{ dayOffset: 0, hour: 3, min: 94, max: 98 }],
  sleep: {
    dayOffset: 0,
    startMinute: 72,
    endMinute: 321,
    segments: [
      { stage: 'light', minutes: 184 },
      { stage: 'deep', minutes: 45 },
      { stage: 'rem', minutes: 18 },
      { stage: 'awake', minutes: 2 },
    ],
  },
  ...overrides,
});

const emptyDay: DaySnapshot = {
  date: '2026-11-15',
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
};

describe('buildSyncPayload', () => {
  it('menyusun satu hari sesuai bentuk yang diterima EpicSehat', () => {
    const payload = buildSyncPayload(snapshot(), device, [], 420)!;
    expect(payload.date).toBe('2026-11-16');
    expect(payload.utcOffsetMinutes).toBe(420);
    expect(payload.device).toEqual({ id: '31:30:46:31:EF:04', name: 'Perangkat uji' });
    expect(payload.summary).toEqual({ steps: 5726, distanceM: 4100, caloriesKcal: 210.5 });
    // Field milik aplikasi (date pada slot langkah, dayOffset) tidak ikut: server menolak field asing.
    expect(payload.steps).toEqual([{ minuteOfDay: 480, steps: 900, distanceM: 640, caloriesKcal: 31.2 }]);
    expect(payload.spo2).toEqual([{ hour: 3, min: 94, max: 98 }]);
    expect(payload.sleep).toEqual({
      startMinute: 72,
      endMinute: 321,
      segments: [
        { stage: 'light', minutes: 184 },
        { stage: 'deep', minutes: 45 },
        { stage: 'rem', minutes: 18 },
        { stage: 'awake', minutes: 2 },
      ],
    });
  });

  it('membuang titik di luar batas server supaya sisanya tetap terkirim', () => {
    const payload = buildSyncPayload(snapshot(), device, [], 420)!;
    expect(payload.heartRate).toEqual([{ minuteOfDay: 600, value: 72 }]);
  });

  it('hanya menyertakan perkiraan tekanan darah yang diukur pada hari itu', () => {
    const payload = buildSyncPayload(
      snapshot(),
      device,
      [
        { systolic: 118, diastolic: 76, takenAt: new Date(2026, 10, 16, 9, 30) },
        { systolic: 121, diastolic: 79, takenAt: new Date(2026, 10, 15, 21, 5) },
      ],
      420,
    )!;
    expect(payload.bloodPressureEstimates).toEqual([{ minuteOfDay: 570, systolic: 118, diastolic: 76 }]);
  });

  it('hari tanpa data sama sekali tidak dikirim', () => {
    expect(buildSyncPayload(emptyDay, device, [], 420)).toBeNull();
  });
});

describe('DayUploader', () => {
  const payloadOf = (overrides: Partial<DaySnapshot> = {}) => buildSyncPayload(snapshot(overrides), device, [], 420)!;

  it('tidak mengirim ulang hari yang tidak berubah', async () => {
    const upload = vi.fn(async (_payload: SyncPayload) => undefined);
    const uploader = new DayUploader(upload);
    expect(await uploader.push([payloadOf()])).toBe(1);
    expect(await uploader.push([payloadOf()])).toBe(0);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('mengirim ulang hari yang datanya bertambah', async () => {
    const upload = vi.fn(async (_payload: SyncPayload) => undefined);
    const uploader = new DayUploader(upload);
    await uploader.push([payloadOf()]);
    const more = payloadOf({ heartRate: [{ minuteOfDay: 600, value: 72 }, { minuteOfDay: 660, value: 80 }] });
    expect(await uploader.push([more])).toBe(1);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('hari yang gagal dikirim dicoba lagi pada kesempatan berikutnya', async () => {
    const upload = vi
      .fn(async (_payload: SyncPayload) => undefined)
      .mockRejectedValueOnce(new ApiError('Tidak dapat menghubungi EpicSehat.', 0));
    const uploader = new DayUploader(upload);
    await expect(uploader.push([payloadOf()])).rejects.toBeInstanceOf(ApiError);
    expect(await uploader.push([payloadOf()])).toBe(1);
  });

  it('mengirim hari terlama lebih dulu', async () => {
    const dates: string[] = [];
    const uploader = new DayUploader(async (payload) => {
      dates.push(payload.date);
    });
    await uploader.push([payloadOf(), payloadOf({ date: '2026-11-14' })]);
    expect(dates).toEqual(['2026-11-14', '2026-11-16']);
  });
});

describe('klien API EpicSehat', () => {
  const respond = (status: number, body: unknown) =>
    vi.fn(async (_url: unknown, _init?: unknown) => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('login mengembalikan token dan nama pasien', async () => {
    const fetchImpl = respond(200, { accessToken: 'tok', patient: { id: 'p1', name: 'Budi' } });
    expect(await login('0812', 'rahasia', fetchImpl)).toEqual({ accessToken: 'tok', patientName: 'Budi' });
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/portal\/auth\/login$/);
    expect(JSON.parse(init.body as string)).toEqual({ phone: '0812', password: 'rahasia' });
  });

  it('meneruskan pesan galat dari server', async () => {
    const fetchImpl = respond(401, { message: 'Nomor telepon atau password salah, atau akun terkunci sementara.' });
    await expect(login('0812', 'salah', fetchImpl)).rejects.toMatchObject({
      status: 401,
      message: 'Nomor telepon atau password salah, atau akun terkunci sementara.',
    });
  });

  it('mengirim token sebagai Bearer dan menandai sesi yang ditolak', async () => {
    const fetchImpl = respond(401, { message: 'Sesi berakhir. Silakan masuk kembali.' });
    const error = await getStatus('tok', fetchImpl).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).sessionExpired).toBe(true);
    const [, init] = vi.mocked(fetchImpl).mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('server tak terjangkau menjadi galat yang bisa dibaca pasien', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const payload = buildSyncPayload(snapshot(), device, [], 420)!;
    await expect(uploadDay('tok', payload, fetchImpl)).rejects.toMatchObject({ status: 0 });
  });

  it('menyimpan token sesi baru ketika server mengembalikan header X-Portal-Token', async () => {
    const statusBody = { consentGranted: true, syncIntervals: { fastMinutes: 15, standardMinutes: 60, dailyMinutes: 1440 }, syncEnabled: true, lastSyncedAt: null };
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify(statusBody), { status: 200, headers: { 'X-Portal-Token': 'token-baru' } }),
    ) as unknown as typeof fetch;
    await getStatus('tok-lama', fetchImpl);
    expect(refreshSessionToken).toHaveBeenCalledWith('token-baru');
  });

  it('tidak memanggil refreshSessionToken bila server tidak mengirim header itu', async () => {
    const fetchImpl = respond(200, { consentGranted: true, syncIntervals: { fastMinutes: 15, standardMinutes: 60, dailyMinutes: 1440 }, syncEnabled: true, lastSyncedAt: null });
    await getStatus('tok', fetchImpl);
    expect(refreshSessionToken).not.toHaveBeenCalled();
  });
});
