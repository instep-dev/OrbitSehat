import { describe, expect, it } from 'vitest';

import { canReply, canSubmit, categoryLabel, statusLabel } from './supportModel';

describe('supportModel', () => {
  it('memberi label yang aman untuk nilai tak dikenal', () => {
    expect(categoryLabel('BUG')).toBe('Masalah teknis');
    expect(categoryLabel('BARU')).toBe('Lainnya');
    expect(statusLabel('WAITING_USER')).toBe('Menunggu balasan Anda');
    expect(statusLabel('BARU')).toBe('BARU');
  });

  it('menutup balasan hanya pada laporan yang ditutup', () => {
    expect(canReply('RESOLVED')).toBe(true);
    expect(canReply('CLOSED')).toBe(false);
  });

  it('meminta judul dan isi', () => {
    expect(canSubmit('  ab ', 'isi')).toBe(false);
    expect(canSubmit('Gelang', '   ')).toBe(false);
    expect(canSubmit('Gelang', 'Tidak tersambung')).toBe(true);
  });
});
