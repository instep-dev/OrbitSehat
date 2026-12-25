import type { MetricEntry, MetricParameter, PendingCheckin, PendingParameter } from '../../api/checkin';

export const BLOOD_PRESSURE = 'BLOOD_PRESSURE';

/** Submenu angka: parameter EpicSehat mana yang tampil di formnya (daftarnya sendiri datang dari server). */
export const METRIC_PAGES: Record<string, (code: string) => boolean> = {
  'Gula Darah': (code) => code.startsWith('GLUCOSE'),
  'Profil Lemak': (code) => code.startsWith('CHOLESTEROL') || code === 'TRIGLYCERIDES',
  'Tekanan Darah': (code) => code === BLOOD_PRESSURE,
  HbA1C: (code) => code === 'HBA1C',
  'Asam Urat': (code) => code === 'URIC_ACID',
  'Berat Badan': (code) => code === 'WEIGHT',
};

/** "Profil Anda: 70 kg · 170 cm · IMT 24,2"; null bila berat belum diisi. */
export function profileBodyText(weightKg: number | null, heightCm: number | null): string | null {
  if (!weightKg) return null;
  const decimal = (value: number) => String(value).replace('.', ',');
  const bmi = heightCm ? Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10 : null;
  return `Profil Anda: ${[`${decimal(weightKg)} kg`, heightCm ? `${decimal(heightCm)} cm` : null, bmi ? `IMT ${decimal(bmi)}` : null]
    .filter(Boolean)
    .join(' · ')}`;
}

export const isMedicationParameter = (p: PendingParameter) => p.code.startsWith('MEDICATION');

/** Angka yang diketik pasien; koma desimal diterima. null bila bukan angka positif. */
export function parseNumber(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 ? value : null;
}

/** Durasi dalam menit bulat 1-1440, atau null. */
export function parseMinutes(text: string): number | null {
  const value = parseNumber(text);
  return value !== null && Number.isInteger(value) && value <= 1440 ? value : null;
}

export interface FieldValue {
  value: string;
  /** Hanya tekanan darah. */
  diastolic?: string;
}

/**
 * Ubah isian form menjadi entri. Kolom kosong dilewati; kolom yang terisi tapi
 * salah menghasilkan pesan, dan tidak ada yang dikirim.
 */
export function buildEntries(
  parameters: MetricParameter[],
  fields: Record<string, FieldValue | undefined>,
): { entries: MetricEntry[] } | { error: string } {
  const entries: MetricEntry[] = [];
  for (const p of parameters) {
    const field = fields[p.code];
    const first = field?.value.trim() ?? '';
    const second = field?.diastolic?.trim() ?? '';
    if (!first && !second) continue;
    if (p.code === BLOOD_PRESSURE) {
      const systolic = parseNumber(first);
      const diastolic = parseNumber(second);
      if (systolic === null || diastolic === null) return { error: 'Isi sistolik dan diastolik dengan angka.' };
      entries.push({ code: p.code, systolic, diastolic });
      continue;
    }
    const value = parseNumber(first);
    if (value === null) return { error: `${p.label} harus berupa angka.` };
    entries.push({ code: p.code, value });
  }
  return entries.length ? { entries } : { error: 'Isi minimal satu nilai.' };
}

/** Pisahkan entri yang menjawab check-in terbuka (agar check-in-nya selesai) dari pencatatan biasa. */
export function splitByCheckin(entries: MetricEntry[], checkin: PendingCheckin | null) {
  const waiting = new Set(checkin?.parameters.map((p) => p.code));
  return {
    answers: entries.filter((e) => waiting.has(e.code)),
    manual: entries.filter((e) => !waiting.has(e.code)),
  };
}

/** Jawaban check-in berupa teks, persis seperti yang diketik di chat ("180", "120/80"). */
export const answerText = (entry: MetricEntry) =>
  entry.code === BLOOD_PRESSURE ? `${entry.systolic}/${entry.diastolic}` : String(entry.value);

const NUTRITION: { key: string; label: string; unit: string }[] = [
  { key: 'estimatedPortionGrams', label: 'Porsi', unit: 'g' },
  { key: 'estimatedCalories', label: 'Kalori', unit: 'kkal' },
  { key: 'estimatedCarbsGrams', label: 'Karbohidrat', unit: 'g' },
  { key: 'estimatedProteinGrams', label: 'Protein', unit: 'g' },
  { key: 'estimatedFatGrams', label: 'Lemak', unit: 'g' },
  { key: 'estimatedFiberGrams', label: 'Serat', unit: 'g' },
  { key: 'estimatedSodiumMg', label: 'Natrium', unit: 'mg' },
];

export function nutritionRows(analysis: Record<string, unknown>): { label: string; value: string }[] {
  return NUTRITION.flatMap(({ key, label, unit }) => {
    const value = analysis[key];
    return typeof value === 'number' ? [{ label, value: `${Math.round(value)} ${unit}` }] : [];
  });
}
