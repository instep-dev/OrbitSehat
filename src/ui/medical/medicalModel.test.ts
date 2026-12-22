import { describe, expect, it } from 'vitest';

import { clockText, formatValue, parameterRows, plainReply } from './medicalModel';

describe('medicalModel', () => {
  it('menulis tekanan darah sebagai sistolik/diastolik', () => {
    expect(formatValue({ systolic: 120, diastolic: 80 })).toBe('120/80');
    expect(formatValue(null)).toBe('-');
  });
  it('membersihkan penanda tebal WhatsApp dan memformat durasi', () => {
    expect(plainReply('*Penting*: segera ke IGD. 2 * 3')).toBe('Penting: segera ke IGD. 2 * 3');
    expect(clockText(5)).toBe('0:05');
    expect(clockText(60)).toBe('1:00');
  });
  it('menyusun baris hasil terakhir', () => {
    const rows = parameterRows({ HBA1C: { lastValue: 7, unit: '%', recordedAt: 'x', status: 'HIGH', trend: 'UP' } });
    expect(rows).toEqual([
      { code: 'HBA1C', label: 'HbA1c', value: '7 %', status: 'Tinggi', attention: true, trend: 'naik', recordedAt: 'x' },
    ]);
    expect(parameterRows(undefined)).toEqual([]);
  });
});
