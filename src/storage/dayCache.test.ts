import { beforeEach, describe, expect, it, vi } from 'vitest';

// AsyncStorage tiruan di memori (modul asli butuh native).
const memory = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => void memory.set(key, value),
    getAllKeys: async () => [...memory.keys()],
    multiGet: async (keys: string[]) => keys.map((key) => [key, memory.get(key) ?? null] as [string, string | null]),
    multiRemove: async (keys: string[]) => keys.forEach((key) => memory.delete(key)),
  },
}));

const { clearDeviceCache, loadCachedDays, loadPressures, parseCachedDay, parsePressures, removeCachedDays, saveCachedDay, savePressures } =
  await import('./dayCache');

const snap = (date: string) => ({
  date,
  summary: null,
  steps: [],
  heartRate: [{ minuteOfDay: 1, value: 60 }],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
});
const entry = (date: string, deviceId = 'A') => ({ snapshot: snap(date), fetchedAt: 1000, deviceId });
const now = new Date(2026, 11, 6, 12, 0);

beforeEach(() => memory.clear());

describe('parseCachedDay', () => {
  it('menerima bentuk yang benar dan menolak yang rusak', () => {
    expect(parseCachedDay(entry('2026-12-06'))).not.toBeNull();
    expect(parseCachedDay(null)).toBeNull();
    expect(parseCachedDay({ fetchedAt: 1, deviceId: 'A' })).toBeNull();
    expect(parseCachedDay({ ...entry('2026-12-06'), fetchedAt: 'x' })).toBeNull();
    expect(parseCachedDay({ ...entry('2026-12-06'), snapshot: { date: '2026-12-06' } })).toBeNull();
  });
});

describe('cache hari', () => {
  it('menyimpan lalu membaca kembali per tanggal', async () => {
    await saveCachedDay('2026-12-06', entry('2026-12-06'));
    await saveCachedDay('2026-12-05', entry('2026-12-05'));
    const loaded = await loadCachedDays(now);
    expect(Object.keys(loaded).sort()).toEqual(['2026-12-05', '2026-12-06']);
    expect(loaded['2026-12-06'].deviceId).toBe('A');
  });

  it('membuang hari yang lebih tua dari 7 hari dan data rusak saat dibaca', async () => {
    await saveCachedDay('2026-12-06', entry('2026-12-06'));
    await saveCachedDay('2026-11-20', entry('2026-11-20'));
    memory.set('orbitsehat_daycache_2026-12-04', '{bukan json');
    const loaded = await loadCachedDays(now);
    expect(Object.keys(loaded)).toEqual(['2026-12-06']);
    expect([...memory.keys()].filter((key) => key.includes('daycache'))).toEqual(['orbitsehat_daycache_2026-12-06']);
  });

  it('removeCachedDays hanya menghapus tanggal yang diminta', async () => {
    await saveCachedDay('2026-12-06', entry('2026-12-06'));
    await saveCachedDay('2026-12-05', entry('2026-12-05'));
    await removeCachedDays(['2026-12-05']);
    expect(Object.keys(await loadCachedDays(now))).toEqual(['2026-12-06']);
  });
});

describe('tekanan darah', () => {
  it('disimpan, dibaca urut terbaru dulu, dan yang lewat 7 hari dibuang', async () => {
    const nowMs = now.getTime();
    // savePressures membuang data lama berdasarkan jam sistem, jadi jamnya ikut dibekukan.
    vi.useFakeTimers({ now });
    await savePressures([
      { systolic: 110, diastolic: 70, takenAt: nowMs - 3_600_000 },
      { systolic: 120, diastolic: 80, takenAt: nowMs - 60_000 },
      { systolic: 130, diastolic: 85, takenAt: nowMs - 9 * 24 * 3_600_000 },
    ]);
    const loaded = await loadPressures(nowMs);
    expect(loaded.map((p) => p.systolic)).toEqual([120, 110]);
    vi.useRealTimers();
  });

  it('parsePressures menolak bukan-array dan item rusak', () => {
    expect(parsePressures('x')).toEqual([]);
    expect(parsePressures([{ systolic: 1 }, null])).toEqual([]);
  });
});

describe('clearDeviceCache', () => {
  it('menghapus hari dan tekanan darah, tetapi tidak data lain (profil, target, perangkat, sesi)', async () => {
    await saveCachedDay('2026-12-06', entry('2026-12-06'));
    await savePressures([{ systolic: 120, diastolic: 80, takenAt: Date.now() }]);
    memory.set('orbitsehat_profile', '{}');
    memory.set('orbitsehat_goals', '{}');
    memory.set('orbitsehat_device', '{}');
    await clearDeviceCache();
    expect([...memory.keys()].sort()).toEqual(['orbitsehat_device', 'orbitsehat_goals', 'orbitsehat_profile']);
  });
});
