import type { SupportCategory } from '../../api/support';

export const CATEGORY_OPTIONS: { key: SupportCategory; label: string }[] = [
  { key: 'BUG', label: 'Masalah teknis' },
  { key: 'COMPLAINT', label: 'Keluhan' },
  { key: 'SUGGESTION', label: 'Saran' },
  { key: 'QUESTION', label: 'Pertanyaan' },
  { key: 'OTHER', label: 'Lainnya' },
];

export const categoryLabel = (category: string) => CATEGORY_OPTIONS.find((c) => c.key === category)?.label ?? 'Lainnya';

const STATUS_LABELS: Record<string, string> = {
  OPEN: 'Terkirim',
  IN_PROGRESS: 'Sedang ditangani',
  WAITING_USER: 'Menunggu balasan Anda',
  RESOLVED: 'Selesai',
  CLOSED: 'Ditutup',
};

export const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;

/** Laporan yang ditutup tidak menerima balasan; pasien membuat laporan baru. */
export const canReply = (status: string) => status !== 'CLOSED';

/** Batas yang sama dengan server: judul minimal 3 huruf, isi tidak boleh kosong. */
export const canSubmit = (subject: string, message: string) => subject.trim().length >= 3 && message.trim().length > 0;
