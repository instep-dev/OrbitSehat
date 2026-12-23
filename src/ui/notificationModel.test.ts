import { describe, expect, it } from 'vitest';

import type { AppNotification } from '../api/client';
import { badgeText, compareSequence, formatNotificationTime, itemsForTab, markLocallyRead, mergeNotifications, notificationKind } from './notificationModel';

const item = (id: string, sequence: string, readAt: string | null = null): AppNotification => ({
  id,
  sequence,
  type: 'CLINIC_MESSAGE',
  refId: null,
  text: id,
  createdAt: '2026-12-22T01:00:00.000Z',
  readAt,
});

describe('compareSequence', () => {
  it('membandingkan bilangan besar sebagai angka, bukan teks', () => {
    expect(compareSequence('9', '10')).toBeLessThan(0);
    expect(compareSequence('9007199254740993', '9007199254740992')).toBeGreaterThan(0);
    expect(compareSequence('5', '5')).toBe(0);
  });
});

describe('mergeNotifications', () => {
  it('menggabung tanpa duplikat, terbaru di atas, dan data baru menang', () => {
    const merged = mergeNotifications([item('a', '3'), item('b', '2')], [item('b', '2', 'x'), item('c', '10')]);
    expect(merged.map((i) => i.id)).toEqual(['c', 'a', 'b']);
    expect(merged.find((i) => i.id === 'b')?.readAt).toBe('x');
  });
});

describe('markLocallyRead', () => {
  it('menandai hanya id yang diberikan, atau semua bila tanpa id', () => {
    const list = [item('a', '2'), item('b', '1')];
    expect(markLocallyRead(list, ['a'], 'T').map((i) => i.readAt)).toEqual(['T', null]);
    expect(markLocallyRead(list, undefined, 'T').map((i) => i.readAt)).toEqual(['T', 'T']);
  });
  it('tidak menimpa waktu baca yang sudah ada', () => {
    expect(markLocallyRead([item('a', '1', 'old')], undefined, 'T')[0].readAt).toBe('old');
  });
});

describe('itemsForTab', () => {
  const list = [item('a', '3'), item('b', '2', 'x'), item('c', '1', 'y')];
  const ids = (items: AppNotification[]) => items.map((i) => i.id);
  it('memisahkan yang belum dan sudah dibaca', () => {
    expect(ids(itemsForTab(list, 'unread', new Set()))).toEqual(['a']);
    expect(ids(itemsForTab(list, 'read', new Set()))).toEqual(['b', 'c']);
  });
  it('pesan yang baru dibaca tetap di tab belum dibaca', () => {
    expect(ids(itemsForTab(list, 'unread', new Set(['b'])))).toEqual(['a', 'b']);
  });
});

describe('badgeText', () => {
  it('menampilkan 99+ untuk jumlah besar', () => {
    expect(badgeText(3)).toBe('3');
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
  });
});

describe('notificationKind', () => {
  it('jenis tak dikenal memakai label umum', () => {
    expect(notificationKind('CAMPAIGN').label).toBe('Informasi');
    expect(notificationKind('BARU').label).toBe('Pesan');
  });
});

describe('formatNotificationTime', () => {
  const now = new Date(2026, 11, 22, 12, 0, 0);
  it('relatif untuk satu jam terakhir', () => {
    expect(formatNotificationTime(new Date(2026, 11, 22, 11, 59, 40).toISOString(), now)).toBe('Baru saja');
    expect(formatNotificationTime(new Date(2026, 11, 22, 11, 45, 0).toISOString(), now)).toBe('15 menit lalu');
  });
  it('hari ini, kemarin, dan tanggal', () => {
    expect(formatNotificationTime(new Date(2026, 11, 22, 8, 5, 0).toISOString(), now)).toBe('Hari ini 08:05');
    expect(formatNotificationTime(new Date(2026, 11, 21, 23, 30, 0).toISOString(), now)).toBe('Kemarin 23:30');
    expect(formatNotificationTime(new Date(2026, 11, 3, 9, 0, 0).toISOString(), now)).toBe('3 Des 09:00');
    expect(formatNotificationTime(new Date(2025, 11, 3, 9, 0, 0).toISOString(), now)).toBe('3 Des 2025');
  });
  it('tanggal rusak menghasilkan teks kosong', () => {
    expect(formatNotificationTime('bukan-tanggal', now)).toBe('');
  });
});
