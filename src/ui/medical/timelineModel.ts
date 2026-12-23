// Menyusun keluhan dan respon dokter menjadi satu lini masa "Interaksi Medis".
import type { Complaint, DoctorReply } from '../../api/medical';

export type TimelineFilter = 'all' | 'complaint' | 'monitoring';

/** null = tidak bisa dipastikan (mungkin sudah dijawab respon lama yang tidak bertaut). */
export type SessionStatus = 'answered' | 'waiting' | null;

export type TimelineEntry =
  | { kind: 'complaint'; id: string; number: number; complaint: Complaint; replies: DoctorReply[]; status: SessionStatus }
  | { kind: 'note'; id: string; label: string; monitoring: boolean; reply: DoctorReply };

const NOTE_LABEL: Record<string, string> = {
  WEEKLY_REPORT: 'Laporan mingguan',
  PERIODIC_REPORT: 'Laporan periodik',
  // Membalas keluhan yang sudah tidak ada di daftar (lebih lama dari batasnya).
  COMPLAINT: 'Balasan keluhan lama',
};

const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);

/**
 * Satu sesi per keluhan, berisi balasan yang oleh dokter ditautkan ke keluhan itu.
 * Respon lain berdiri sendiri: pasangannya tidak pernah ditebak dari urutan waktu,
 * karena peringatan yang menempel di keluhan yang salah bisa menyesatkan pasien.
 * Urutan: terbaru di atas; balasan di dalam sesi dari yang paling awal.
 */
export function buildTimeline(complaints: Complaint[], replies: DoctorReply[], total = complaints.length): TimelineEntry[] {
  const newest = [...complaints].sort((a, b) => time(b.createdAt) - time(a.createdAt));
  const sessions = newest.map((complaint, index) => ({
    kind: 'complaint' as const,
    id: complaint.id,
    number: total - index,
    complaint,
    replies: [] as DoctorReply[],
    status: 'waiting' as SessionStatus,
  }));
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const notes: TimelineEntry[] = [];
  for (const reply of [...replies].sort((a, b) => time(a.createdAt) - time(b.createdAt))) {
    const session = reply.complaintId ? byId.get(reply.complaintId) : undefined;
    if (session) session.replies.push(reply);
    else {
      notes.push({
        kind: 'note',
        id: reply.id,
        label: NOTE_LABEL[reply.context ?? ''] ?? 'Catatan dokter',
        monitoring: reply.context === 'WEEKLY_REPORT' || reply.context === 'PERIODIC_REPORT',
        reply,
      });
    }
  }
  // Respon tanpa keterangan (ditulis sebelum dicatat) bisa saja jawaban keluhan sebelumnya.
  const untagged = replies.filter((r) => !r.context);
  for (const session of sessions) {
    const since = time(session.complaint.createdAt);
    if (session.replies.length) session.status = 'answered';
    else if (untagged.some((r) => !r.createdAt || time(r.createdAt) > since)) session.status = null;
  }
  const at = (e: TimelineEntry) => time(e.kind === 'complaint' ? e.complaint.createdAt : e.reply.createdAt);
  return [...sessions, ...notes].sort((a, b) => at(b) - at(a));
}

export const filterTimeline = (entries: TimelineEntry[], filter: TimelineFilter) =>
  filter === 'all' ? entries : entries.filter((e) => (filter === 'complaint' ? e.kind === 'complaint' : e.kind === 'note' && e.monitoring));
