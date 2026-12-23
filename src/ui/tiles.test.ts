import { describe, expect, it } from 'vitest';

import type { DaySnapshot } from '../domain/DaySnapshot';
import { tileContent, type TileInput } from './tiles';

const day = (overrides: Partial<DaySnapshot> = {}): DaySnapshot => ({
  date: '2026-12-06',
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
  ...overrides,
});

const input = (overrides: Partial<TileInput> = {}): TileInput => ({
  today: day(),
  priorDays: [],
  pressures: [],
  sleepGoalHours: 8,
  live: null,
  liveBpm: null,
  liveValue: null,
  ...overrides,
});

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join('');

describe('tileContent', () => {
  it('tanpa data: strip, score belum ada data, keterangan jelas', () => {
    const content = tileContent('heart', input());
    expect(text(content.parts)).toBe('--  bpm'.replace('  ', ' '));
    expect(content.score?.label).toBe('Belum ada data');
    expect(content.note).toBe('Belum ada data hari ini');
  });

  it('detak jantung: nilai terakhir, score dari rata-rata, satuan kecil', () => {
    const content = tileContent(
      'heart',
      input({ today: day({ heartRate: [{ minuteOfDay: 480, value: 70 }, { minuteOfDay: 600, value: 80 }] }) }),
    );
    expect(content.parts).toEqual([{ text: '80' }, { text: ' bpm', small: true }]);
    expect(content.score).toEqual({ label: 'Baik', tone: 'good' });
    expect(content.note).toBe('Rata-rata: 75 bpm');
  });

  it('SpO2 memakai satuan persen', () => {
    const content = tileContent('spo2', input({ today: day({ spo2: [{ dayOffset: 0, hour: 3, min: 94, max: 96 }] }) }));
    expect(content.parts).toEqual([{ text: '96' }, { text: '%', small: true }]);
    expect(content.score?.tone).toBe('good');
  });

  it('tidur: jam dan menit dengan satuan kecil, score terhadap target', () => {
    const sleep = {
      dayOffset: 0,
      startMinute: 1350,
      endMinute: 390,
      segments: [
        { stage: 'light' as const, minutes: 240 },
        { stage: 'deep' as const, minutes: 90 },
        { stage: 'rem' as const, minutes: 60 },
      ],
    };
    const content = tileContent('sleep', input({ today: day({ sleep }) }));
    expect(content.parts).toEqual([{ text: '6' }, { text: 'h', small: true }, { text: ' 30' }, { text: 'm', small: true }]);
    expect(content.score?.tone).toBe('attention');
    expect(content.note).toBe('Jam Tidur: 22:30–06:30');
    expect(tileContent('sleep', input({ today: day({ sleep }), sleepGoalHours: 6 })).score?.tone).toBe('good');
  });

  it('tekanan darah: perkiraan terakhir, score netral, keterangan non-diagnosis', () => {
    const takenAt = new Date(2026, 11, 6, 10, 30);
    const content = tileContent('pressure', input({ pressures: [{ systolic: 118, diastolic: 76, takenAt }] }));
    expect(content.parts).toEqual([{ text: '118/76' }, { text: ' mmHg', small: true }]);
    expect(content.score).toBeUndefined();
    expect(content.note).toBe('Perkiraan data, tidak untuk diagnosis.');
    expect(content.footer).toBe('Data per: 10:30');
    const empty = tileContent('pressure', input());
    expect(text(empty.parts)).toBe('--/-- mmHg');
    expect(empty.score).toBeUndefined();
    expect(empty.note).toBe('Perkiraan data, tidak untuk diagnosis.');
  });

  it('HRV dibandingkan hari-hari sebelumnya', () => {
    const hrv = (value: number) => day({ hrv: [{ minuteOfDay: 600, value }] });
    const good = tileContent('hrv', input({ today: hrv(50), priorDays: [hrv(50), hrv(52)] }));
    expect(good.score?.tone).toBe('good');
    expect(tileContent('hrv', input({ today: hrv(50) })).score?.label).toBe('Belum cukup data');
  });

  it('stres: tanpa satuan, label dari stressLevel', () => {
    const content = tileContent('stress', input({ today: day({ stress: [{ minuteOfDay: 600, value: 25 }] }) }));
    expect(content.parts).toEqual([{ text: '25' }]);
    expect(content.score).toEqual({ label: 'Rileks', tone: 'good' });
    expect(content.note).toBe('Non-Klinis');
  });

  it('saat mengukur langsung: menampilkan hasil langsung, bukan ringkasan hari', () => {
    const waiting = tileContent('heart', input({ live: 'heart' }));
    expect(waiting.note).toBe('Mengukur, tahan tangan diam...');
    const measured = tileContent('heart', input({ live: 'heart', liveBpm: 77 }));
    expect(measured.parts[0].text).toBe('77');
    expect(measured.note).toBe('Sedang mengukur');
    expect(tileContent('spo2', input({ live: 'spo2', liveValue: 97 })).parts[0].text).toBe('97');
  });
});
