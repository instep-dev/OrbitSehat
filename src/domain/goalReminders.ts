import { dayEndMs, type CachedDay } from './dayCacheRules';
import { dateKeyOfOffset } from './dayKey';
import { sleepStageMinutes, type DaySnapshot } from './DaySnapshot';
import type { Goals } from './goalsRules';

// Pengingat harian target langkah dan tidur: isi dan jadwalnya, tanpa efek
// samping. Penjadwalan notifikasinya di src/reminders/goalReminders.ts.

export type ReminderKind = 'steps' | 'sleep';

/** Saklar di "Atur Notifikasi". */
export type ReminderPrefs = Record<ReminderKind, boolean>;

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = { steps: true, sleep: true };

export function parseReminderPrefs(raw: unknown): ReminderPrefs {
  const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    steps: typeof input.steps === 'boolean' ? input.steps : DEFAULT_REMINDER_PREFS.steps,
    sleep: typeof input.sleep === 'boolean' ? input.sleep : DEFAULT_REMINDER_PREFS.sleep,
  };
}

/** Jam tampil (waktu lokal): langkah pagi hari, tidur malam hari. */
export const REMINDER_HOURS: Record<ReminderKind, number> = { steps: 6, sleep: 21 };

/** Berapa hari ke depan dijadwalkan, supaya pengingat tetap datang walau aplikasi lama tidak dibuka. */
export const REMINDER_DAYS_AHEAD = 7;

const ID_PREFIX = 'goal-';

export interface Reminder {
  id: string;
  kind: ReminderKind;
  /** Waktu tampil (ms epoch). */
  at: number;
  title: string;
  body: string;
}

export const isReminderId = (id: string): boolean => id.startsWith(ID_PREFIX);

/**
 * Pengingat hari ini yang jamnya sudah lewat tetapi masih menunggu: sistem
 * menundanya (hemat baterai). Jangan dibatalkan saat menjadwalkan ulang, atau
 * pengingatnya tidak pernah tampil. Yang saklarnya dimatikan tetap dibatalkan.
 */
export function isDelayedReminder(id: string, prefs: ReminderPrefs, now: Date): boolean {
  const today = dateKeyOfOffset(0, now);
  return (['steps', 'sleep'] as const).some(
    (kind) => prefs[kind] && id === `${ID_PREFIX}${kind}-${today}` && now.getHours() >= REMINDER_HOURS[kind],
  );
}

const num = (value: number) => value.toLocaleString('id-ID');

function duration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} jam` : `${hours} jam ${minutes} menit`;
}

function stepsOf(snapshot: DaySnapshot): number {
  const fromSlots = snapshot.steps.reduce((sum, slot) => sum + slot.steps, 0);
  return Math.max(fromSlots, snapshot.summary?.steps ?? 0);
}

/**
 * Pesan pagi tentang langkah `cached` (hari kemarin). Data yang diambil sebelum
 * hari itu berakhir masih bisa bertambah: "tercapai" sudah pasti, "belum
 * tercapai" belum, jadi yang terakhir memakai pesan umum.
 */
export function stepsMessage(dateKey: string, cached: CachedDay | undefined, target: number): { title: string; body: string } {
  const steps = cached ? stepsOf(cached.snapshot) : 0;
  const final = !!cached && cached.fetchedAt >= dayEndMs(dateKey);

  if (steps >= target) {
    return {
      title: 'Target langkah tercapai',
      body: final
        ? `Hebat! Kemarin ${num(steps)} langkah, melewati target ${num(target)}. Pertahankan hari ini.`
        : `Hebat! Kemarin Anda sudah melewati target ${num(target)} langkah. Pertahankan hari ini.`,
    };
  }
  if (final && steps > 0) {
    return {
      title: 'Ayo kejar target langkah',
      body: `Kemarin ${num(steps)} dari ${num(target)} langkah. Hari ini kesempatan baru, mulai dengan jalan 10 menit.`,
    };
  }
  return {
    title: 'Target langkah hari ini',
    body: `Targetnya ${num(target)} langkah. Mulai dengan jalan singkat, sedikit demi sedikit pasti sampai.`,
  };
}

/** Pesan malam tentang tidur semalam (tidur yang berakhir pada hari pengingat). */
export function sleepMessage(cached: CachedDay | undefined, targetHours: number): { title: string; body: string } {
  const night = cached?.snapshot.sleep;
  const stages = night ? sleepStageMinutes(night) : null;
  const total = stages ? stages.light + stages.deep + stages.rem + stages.awake : 0;
  const target = duration(targetHours * 60);

  if (total >= targetHours * 60) {
    return {
      title: 'Target tidur tercapai',
      body: `Tidur semalam ${duration(total)}, sesuai target. Jaga jam tidur yang sama malam ini.`,
    };
  }
  if (total > 0) {
    return {
      title: 'Perbaiki tidur malam ini',
      body: `Semalam Anda tidur ${duration(total)} dari target ${target}. Coba tidur lebih awal malam ini.`,
    };
  }
  return {
    title: 'Waktunya bersiap tidur',
    body: `Target tidur Anda ${target}. Jauhkan layar dan tidur tepat waktu malam ini.`,
  };
}

/** Semua pengingat yang harus menunggu dijadwalkan, menurut data dan saklar saat ini. */
export function planReminders(input: {
  now: Date;
  goals: Goals;
  prefs: ReminderPrefs;
  /** Cache hari, berkunci tanggal (YYYY-MM-DD). */
  days: Record<string, CachedDay>;
  daysAhead?: number;
}): Reminder[] {
  const { now, goals, prefs, days, daysAhead = REMINDER_DAYS_AHEAD } = input;
  const reminders: Reminder[] = [];
  for (let ahead = 0; ahead < daysAhead; ahead += 1) {
    const dateKey = dateKeyOfOffset(-ahead, now);
    for (const kind of ['steps', 'sleep'] as const) {
      if (!prefs[kind]) continue;
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, REMINDER_HOURS[kind]).getTime();
      if (at <= now.getTime()) continue;
      const yesterday = dateKeyOfOffset(1 - ahead, now);
      const message =
        kind === 'steps'
          ? stepsMessage(yesterday, days[yesterday], goals.stepLevels[1])
          : sleepMessage(days[dateKey], goals.sleepHours);
      reminders.push({ id: `${ID_PREFIX}${kind}-${dateKey}`, kind, at, ...message });
    }
  }
  return reminders;
}

// ── Kartu pop-up di dalam aplikasi ───────────────────────────────────────────

export function parseReminderId(id: string): { kind: ReminderKind; dateKey: string } | null {
  const match = /^goal-(steps|sleep)-(\d{4}-\d{2}-\d{2})$/.exec(id);
  return match ? { kind: match[1] as ReminderKind, dateKey: match[2] } : null;
}

/**
 * Pengingat yang berlaku saat aplikasi dibuka tanpa mengetuk notifikasi: hanya
 * yang terbaru. Langkah dari jam 6 sampai sebelum jam 21, tidur dari jam 21
 * sampai tengah malam. null di luar itu atau bila saklarnya dimatikan.
 */
export function dueReminderId(now: Date, prefs: ReminderPrefs): string | null {
  const hour = now.getHours();
  const kind = hour >= REMINDER_HOURS.sleep ? 'sleep' : hour >= REMINDER_HOURS.steps ? 'steps' : null;
  return kind && prefs[kind] ? `${ID_PREFIX}${kind}-${dateKeyOfOffset(0, now)}` : null;
}

export interface ReminderContent {
  kind: ReminderKind;
  /** Tanggal data yang dibahas: kemarin untuk langkah, hari pengingat untuk tidur. */
  dataDateKey: string;
  title: string;
  body: string;
  /** Pencapaian terhadap target (1 = 100%); null bila datanya belum bisa dipakai. */
  ratio: number | null;
}

/** Isi kartu untuk satu pengingat, dihitung dari data yang tersimpan sekarang. */
export function reminderContent(id: string, goals: Goals, days: Record<string, CachedDay>): ReminderContent | null {
  const parsed = parseReminderId(id);
  if (!parsed) return null;
  const { kind, dateKey } = parsed;

  if (kind === 'sleep') {
    const night = days[dateKey]?.snapshot.sleep;
    const stages = night ? sleepStageMinutes(night) : null;
    const total = stages ? stages.light + stages.deep + stages.rem + stages.awake : 0;
    return {
      kind,
      dataDateKey: dateKey,
      ...sleepMessage(days[dateKey], goals.sleepHours),
      ratio: total > 0 ? total / (goals.sleepHours * 60) : null,
    };
  }

  const [year, month, day] = dateKey.split('-').map(Number);
  const dataDateKey = dateKeyOfOffset(1, new Date(year, month - 1, day));
  const cached = days[dataDateKey];
  const target = goals.stepLevels[1];
  const steps = cached ? stepsOf(cached.snapshot) : 0;
  // Sama dengan stepsMessage: angka hanya ditampilkan bila sudah pasti.
  const usable = steps >= target || (steps > 0 && !!cached && cached.fetchedAt >= dayEndMs(dataDateKey));
  return { kind, dataDateKey, ...stepsMessage(dataDateKey, cached, target), ratio: usable ? steps / target : null };
}
