import { describe, expect, it } from 'vitest';

import { endSyncBadge, statusBadgeModel, type SyncBadgeState } from './syncBadge';

const hidden: SyncBadgeState = { kind: 'hidden' };
const base = { sync: hidden, phase: 'connected' as const, deviceName: 'Cincin R99', hasStoredDevice: true, lastSyncedMs: null };
const at = new Date(2026, 11, 6, 9, 5).getTime();

describe('endSyncBadge', () => {
  it('hijau bila waktu sinkron terakhir berubah', () => {
    expect(endSyncBadge(null, at)).toEqual({ kind: 'done', atMs: at });
    expect(endSyncBadge(at - 60_000, at)).toEqual({ kind: 'done', atMs: at });
  });

  it('hilang bila tidak berubah (hari lain atau gagal)', () => {
    expect(endSyncBadge(at, at)).toEqual(hidden);
    expect(endSyncBadge(null, null)).toEqual(hidden);
  });
});

describe('statusBadgeModel', () => {
  it('menyinkronkan: kuning', () => {
    expect(statusBadgeModel({ ...base, sync: { kind: 'syncing' } })).toMatchObject({ tone: 'busy', action: null });
  });

  it('selesai: hijau dengan jam sinkron', () => {
    expect(statusBadgeModel({ ...base, sync: { kind: 'done', atMs: at } })).toEqual({
      tone: 'done',
      text: 'Tersinkron 09:05',
      action: null,
    });
  });

  it('menyambungkan dan mencari: kuning, menyebut nama perangkat bila ada', () => {
    expect(statusBadgeModel({ ...base, phase: 'connecting' })?.text).toBe('Menyambungkan ke Cincin R99...');
    expect(statusBadgeModel({ ...base, phase: 'connecting', deviceName: '' })?.text).toBe('Menyambungkan...');
    expect(statusBadgeModel({ ...base, phase: 'scanning' })?.text).toBe('Mencari perangkat...');
  });

  it('tersambung dan diam: tanpa badge', () => {
    expect(statusBadgeModel(base)).toBeNull();
  });

  it('tidak terhubung dengan perangkat tersimpan: badge dengan aksi sambungkan dan data terakhir', () => {
    expect(statusBadgeModel({ ...base, phase: 'idle', lastSyncedMs: at })).toEqual({
      tone: 'offline',
      text: 'Perangkat tidak terhubung · data terakhir 09:05',
      action: { label: 'Sambungkan', type: 'reconnect' },
    });
    expect(statusBadgeModel({ ...base, phase: 'idle' })?.text).toBe('Perangkat tidak terhubung.');
  });

  it('belum ada perangkat: aksi pasangkan', () => {
    expect(statusBadgeModel({ ...base, phase: 'idle', hasStoredDevice: false })?.action).toEqual({
      label: 'Pasangkan',
      type: 'pair',
    });
  });

  it('menyinkronkan menang atas status koneksi', () => {
    expect(statusBadgeModel({ ...base, phase: 'idle', sync: { kind: 'syncing' } })?.tone).toBe('busy');
  });
});
