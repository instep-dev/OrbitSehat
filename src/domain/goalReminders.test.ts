import { describe, expect, it } from 'vitest';

import type { CachedDay } from './dayCacheRules';
import type { DaySnapshot } from './DaySnapshot';
import {
  dueReminderId,
  isDelayedReminder,
  parseReminderPrefs,
  planReminders,
  reminderContent,
  sleepMessage,
  stepsMessage,
} from './goalReminders';
import { DEFAULT_GOALS } from './goalsRules';

const snapshot = (changes: Partial<DaySnapshot>): DaySnapshot => ({
  date: '2026-12-23',
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
  ...changes,
});

const at = (day: number, hour: number) => new Date(2026, 11, day, hour);

const walked = (steps: number, fetchedAt: Date): CachedDay => ({
  snapshot: snapshot({ summary: { steps, distanceM: 0, caloriesKcal: 0 } }),
  fetchedAt: fetchedAt.getTime(),
  deviceId: 'a',
});

const slept = (minutes: number): CachedDay => ({
  snapshot: snapshot({ sleep: { dayOffset: 0, startMinute: 0, endMinute: minutes, segments: [{ stage: 'light', minutes }] } }),
  fetchedAt: at(24, 7).getTime(),
  deviceId: 'a',
});

describe('stepsMessage', () => {
  it('menyebut angka bila data kemarin sudah final', () => {
    expect(stepsMessage('2026-12-23', walked(8450, at(24, 0)), 8000).body).toContain('8.450 langkah');
    expect(stepsMessage('2026-12-23', walked(5200, at(24, 0)), 8000).body).toContain('5.200 dari 8.000');
  });

  it('tidak menyatakan belum tercapai dari data yang diambil sebelum hari berakhir', () => {
    expect(stepsMessage('2026-12-23', walked(5200, at(23, 14)), 8000).title).toBe('Target langkah hari ini');
    expect(stepsMessage('2026-12-23', walked(9000, at(23, 14)), 8000).title).toBe('Target langkah tercapai');
  });

  it('memakai pesan umum tanpa data', () => {
    expect(stepsMessage('2026-12-23', undefined, 8000).title).toBe('Target langkah hari ini');
    expect(stepsMessage('2026-12-23', walked(0, at(24, 0)), 8000).title).toBe('Target langkah hari ini');
  });
});

describe('sleepMessage', () => {
  it('membedakan tercapai, belum, dan tanpa data', () => {
    expect(sleepMessage(slept(485), 8).body).toContain('8 jam 5 menit');
    expect(sleepMessage(slept(360), 8).body).toContain('6 jam dari target 8 jam');
    expect(sleepMessage(undefined, 7.5).body).toContain('7 jam 30 menit');
  });
});

describe('planReminders', () => {
  const base = { goals: DEFAULT_GOALS, prefs: { steps: true, sleep: true }, days: {} };

  it('hanya menjadwalkan waktu yang belum lewat', () => {
    const ids = planReminders({ ...base, now: at(24, 12), daysAhead: 2 }).map((r) => r.id);
    expect(ids).toEqual(['goal-sleep-2026-12-24', 'goal-steps-2026-12-25', 'goal-sleep-2026-12-25']);
  });

  it('menghormati saklar', () => {
    const plan = planReminders({ ...base, prefs: { steps: false, sleep: true }, now: at(24, 0) });
    expect(plan).toHaveLength(7);
    expect(plan.every((r) => r.kind === 'sleep')).toBe(true);
  });

  it('memakai langkah hari sebelumnya untuk pagi dan tidur hari itu untuk malam', () => {
    const plan = planReminders({
      ...base,
      now: at(24, 1),
      daysAhead: 1,
      days: { '2026-12-23': walked(9000, at(24, 0)), '2026-12-24': slept(360) },
    });
    expect(plan[0].body).toContain('9.000 langkah');
    expect(plan[1].body).toContain('6 jam dari target');
  });
});

describe('isDelayedReminder', () => {
  const on = { steps: true, sleep: true };

  it('melindungi pengingat hari ini yang tertunda', () => {
    expect(isDelayedReminder('goal-steps-2026-12-24', on, at(24, 7))).toBe(true);
    expect(isDelayedReminder('goal-sleep-2026-12-24', on, at(24, 7))).toBe(false);
    expect(isDelayedReminder('goal-steps-2026-12-23', on, at(24, 7))).toBe(false);
  });

  it('tidak melindungi yang saklarnya dimatikan', () => {
    expect(isDelayedReminder('goal-steps-2026-12-24', { ...on, steps: false }, at(24, 7))).toBe(false);
  });
});

describe('parseReminderPrefs', () => {
  it('bawaan menyala', () => {
    expect(parseReminderPrefs(null)).toEqual({ steps: true, sleep: true });
    expect(parseReminderPrefs({ steps: false })).toEqual({ steps: false, sleep: true });
  });
});

describe('kartu pop-up', () => {
  const on = { steps: true, sleep: true };

  it('hanya pengingat terbaru yang jamnya sudah lewat', () => {
    expect(dueReminderId(at(24, 5), on)).toBeNull();
    expect(dueReminderId(at(24, 6), on)).toBe('goal-steps-2026-12-24');
    expect(dueReminderId(at(24, 21), on)).toBe('goal-sleep-2026-12-24');
    expect(dueReminderId(at(24, 22), { ...on, sleep: false })).toBeNull();
  });

  it('memakai data kemarin untuk langkah, dengan persentase bila angkanya pasti', () => {
    const content = reminderContent('goal-steps-2026-12-24', DEFAULT_GOALS, { '2026-12-23': walked(8480, at(24, 0)) });
    expect(content).toMatchObject({ dataDateKey: '2026-12-23', title: 'Target langkah tercapai', ratio: 1.06 });
    expect(reminderContent('goal-steps-2026-12-24', DEFAULT_GOALS, {})?.ratio).toBeNull();
  });

  it('memakai tidur hari itu, dan menolak id yang bukan pengingat', () => {
    expect(reminderContent('goal-sleep-2026-12-24', DEFAULT_GOALS, { '2026-12-24': slept(360) })?.ratio).toBe(0.75);
    expect(reminderContent('lain', DEFAULT_GOALS, {})).toBeNull();
  });
});
