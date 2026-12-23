import type { AppNotification } from '../api/client';
import type { IconName } from './metrics';

/** Bandingkan kursor `sequence` (bilangan bulat 64-bit dalam string) tanpa BigInt: makin panjang makin besar. */
export function compareSequence(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Gabungkan halaman baru ke daftar lama tanpa duplikat (id sama diambil dari yang baru), terbaru di atas. */
export function mergeNotifications(existing: AppNotification[], incoming: AppNotification[]): AppNotification[] {
  const byId = new Map<string, AppNotification>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => compareSequence(b.sequence, a.sequence));
}

export function markLocallyRead(items: AppNotification[], ids: string[] | undefined, readAt: string): AppNotification[] {
  const target = ids ? new Set(ids) : null;
  return items.map((item) => (!item.readAt && (!target || target.has(item.id)) ? { ...item, readAt } : item));
}

export type NotificationTab = 'unread' | 'read';

/**
 * Isi satu tab. `keptIds` = pesan yang baru dibaca selagi tab "Belum dibaca"
 * terbuka: tetap di situ sampai pasien pindah tab, supaya tidak lenyap saat diketuk.
 */
export function itemsForTab(items: AppNotification[], tab: NotificationTab, keptIds: ReadonlySet<string>): AppNotification[] {
  return items.filter((item) => (tab === 'unread' ? !item.readAt || keptIds.has(item.id) : !!item.readAt));
}

/** Angka di lencana: 1-99, selebihnya "99+". */
export function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

const LABELS: Record<string, { label: string; icon: IconName }> = {
  CHECKIN_REMINDER: { label: 'Pengingat check-in', icon: 'clipboard-check-outline' },
  RECOMMENDATION: { label: 'Rekomendasi', icon: 'lightbulb-on-outline' },
  CLINIC_MESSAGE: { label: 'Pesan klinik', icon: 'hospital-building' },
  CAMPAIGN: { label: 'Informasi', icon: 'bullhorn-outline' },
  SUPPORT_REPLY: { label: 'Balasan Bantuan Teknis', icon: 'lifebuoy' },
};

export function notificationKind(type: string): { label: string; icon: IconName } {
  return LABELS[type] ?? { label: 'Pesan', icon: 'bell-outline' };
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "Baru saja", "5 menit lalu", "Hari ini 09:30", "Kemarin 09:30", atau "21 Des 09:30" / "21 Des 2025". */
export function formatNotificationTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (dayDiff === 0) return `Hari ini ${clock}`;
  if (dayDiff === 1) return `Kemarin ${clock}`;
  const day = `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? `${day} ${clock}` : `${day} ${date.getFullYear()}`;
}
