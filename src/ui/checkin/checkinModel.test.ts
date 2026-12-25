import { describe, expect, it } from 'vitest';

import { answerText, buildEntries, METRIC_PAGES, nutritionRows, parseMinutes, parseNumber, profileBodyText, splitByCheckin } from './checkinModel';

const glucose = { code: 'GLUCOSE_FASTING', label: 'Gula Darah Puasa', unit: 'mg/dL' };
const pressure = { code: 'BLOOD_PRESSURE', label: 'Tekanan Darah', unit: 'mmHg' };

describe('parseNumber / parseMinutes', () => {
  it('menerima koma desimal, menolak selain angka positif', () => {
    expect(parseNumber(' 6,5 ')).toBe(6.5);
    expect(parseNumber('0')).toBeNull();
    expect(parseNumber('12a')).toBeNull();
    expect(parseMinutes('30')).toBe(30);
    expect(parseMinutes('1,5')).toBeNull();
    expect(parseMinutes('2000')).toBeNull();
  });
});

describe('profileBodyText', () => {
  it('merangkum berat, tinggi, dan IMT; null tanpa berat', () => {
    expect(profileBodyText(70, 170)).toBe('Profil Anda: 70 kg · 170 cm · IMT 24,2');
    expect(profileBodyText(70.5, null)).toBe('Profil Anda: 70,5 kg');
    expect(profileBodyText(null, 170)).toBeNull();
  });
});

describe('buildEntries', () => {
  it('melewati kolom kosong dan menyusun tekanan darah', () => {
    expect(buildEntries([glucose, pressure], { BLOOD_PRESSURE: { value: '120', diastolic: '80' } })).toEqual({
      entries: [{ code: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80 }],
    });
  });
  it('menolak isian kosong, tidak lengkap, atau bukan angka', () => {
    expect(buildEntries([glucose], {})).toHaveProperty('error');
    expect(buildEntries([pressure], { BLOOD_PRESSURE: { value: '120' } })).toHaveProperty('error');
    expect(buildEntries([glucose], { GLUCOSE_FASTING: { value: 'tinggi' } })).toHaveProperty('error');
  });
});

describe('splitByCheckin', () => {
  it('mengarahkan parameter yang ditunggu check-in ke jawaban check-in', () => {
    const entries = [{ code: 'GLUCOSE_FASTING', value: 110 }, { code: 'URIC_ACID', value: 5 }];
    const checkin = { id: '1', parameters: [{ code: 'GLUCOSE_FASTING', label: '', dataType: 'NUMERIC', prompt: null }] };
    expect(splitByCheckin(entries, checkin).answers).toEqual([entries[0]]);
    expect(splitByCheckin(entries, checkin).manual).toEqual([entries[1]]);
    expect(splitByCheckin(entries, null).manual).toEqual(entries);
  });
  it('menulis jawaban seperti di chat', () => {
    expect(answerText({ code: 'BLOOD_PRESSURE', systolic: 120, diastolic: 80 })).toBe('120/80');
    expect(answerText({ code: 'HBA1C', value: 6.5 })).toBe('6.5');
  });
});

describe('halaman dan gizi', () => {
  it('mengelompokkan kode parameter per submenu', () => {
    expect(METRIC_PAGES['Profil Lemak']('TRIGLYCERIDES')).toBe(true);
    expect(METRIC_PAGES['Gula Darah']('GLUCOSE_2H_PP')).toBe(true);
    expect(METRIC_PAGES['Gula Darah']('HBA1C')).toBe(false);
  });
  it('hanya menampilkan nilai gizi yang ada', () => {
    expect(nutritionRows({ estimatedCalories: 350.4, estimatedFatGrams: null })).toEqual([{ label: 'Kalori', value: '350 kkal' }]);
  });
});
