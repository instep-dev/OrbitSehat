import { describe, expect, it } from 'vitest';

import type { Complaint, DoctorReply } from '../../api/medical';
import { buildTimeline, filterTimeline } from './timelineModel';

const complaint = (id: string, day: number): Complaint => ({ id, text: id, channel: 'MOBILE_APP', createdAt: `2026-12-${day}T02:00:00Z` });
const reply = (id: string, day: number, context: DoctorReply['context'], complaintId: string | null = null): DoctorReply => ({
  id,
  type: 'COMMENT',
  content: id,
  doctorName: 'dr. A',
  context,
  complaintId,
  createdAt: `2026-12-${day}T05:00:00Z`,
});

describe('buildTimeline', () => {
  const entries = buildTimeline(
    [complaint('k1', 20), complaint('k2', 23)],
    [
      reply('b2', 24, 'COMPLAINT', 'k1'),
      reply('b1', 21, 'COMPLAINT', 'k1'),
      reply('mingguan', 22, 'WEEKLY_REPORT'),
      reply('lama', 19, null),
      reply('yatim', 18, 'COMPLAINT', 'tidak-ada'),
    ],
    7,
  );

  it('mengurutkan sesi dan catatan dari yang terbaru, dengan nomor sesi dari total keluhan', () => {
    expect(entries.map((e) => e.id)).toEqual(['k2', 'mingguan', 'k1', 'lama', 'yatim']);
    expect(entries.flatMap((e) => (e.kind === 'complaint' ? [e.number] : []))).toEqual([7, 6]);
  });

  it('menaruh balasan di sesi keluhannya, urut waktu, tanpa menebak respon tanpa tautan', () => {
    expect(entries.flatMap((e) => (e.kind === 'complaint' ? [e.replies.map((r) => r.id)] : []))).toEqual([[], ['b1', 'b2']]);
    expect(entries.flatMap((e) => (e.kind === 'note' ? [e.label] : []))).toEqual([
      'Laporan mingguan',
      'Catatan dokter',
      'Balasan keluhan lama',
    ]);
  });

  it('tidak menyebut "menunggu" bila mungkin sudah dijawab respon tanpa keterangan', () => {
    const statuses = (replies: DoctorReply[]) =>
      buildTimeline([complaint('k1', 20), complaint('k2', 23)], replies).flatMap((e) => (e.kind === 'complaint' ? [e.status] : []));
    expect(statuses([reply('lama', 21, null)])).toEqual(['waiting', null]);
    expect(statuses([reply('b', 24, 'COMPLAINT', 'k2')])).toEqual(['answered', 'waiting']);
  });

  it('menyaring keluhan dan pemantauan', () => {
    expect(filterTimeline(entries, 'complaint').map((e) => e.id)).toEqual(['k2', 'k1']);
    expect(filterTimeline(entries, 'monitoring').map((e) => e.id)).toEqual(['mingguan']);
  });
});
