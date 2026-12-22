import type { ReportParameter } from '../../api/medical';

export const RISK_LABEL: Record<string, string> = {
  OPTIMAL: 'Optimal',
  BORDERLINE: 'Perlu perhatian',
  HIGH: 'Tinggi',
  CRITICAL: 'Kritis',
};

const STATUS_LABEL: Record<string, string> = { NORMAL: 'Normal', BORDERLINE: 'Batas', HIGH: 'Tinggi', CRITICAL: 'Kritis' };

const TREND_LABEL: Record<string, string> = { UP: 'naik', DOWN: 'turun', STABLE: 'stabil' };

// Sama dengan label di Portal Pasien.
const PARAMETER_LABEL: Record<string, string> = {
  GLUCOSE_FASTING: 'Gula Darah Puasa',
  GLUCOSE_POSTPRANDIAL: 'Gula Darah Setelah Makan',
  GLUCOSE_2H_PP: 'Gula Darah 2 Jam PP',
  GLUCOSE_RANDOM: 'Gula Darah Sewaktu',
  HBA1C: 'HbA1c',
  CHOLESTEROL_TOTAL: 'Kolesterol Total',
  CHOLESTEROL_LDL: 'Kolesterol LDL',
  CHOLESTEROL_HDL: 'Kolesterol HDL',
  TRIGLYCERIDES: 'Trigliserida',
  BLOOD_PRESSURE: 'Tekanan Darah',
  WEIGHT: 'Berat Badan',
  URIC_ACID: 'Asam Urat',
};

export const RESPONSE_TYPE_LABEL: Record<string, string> = {
  COMMENT: 'Komentar',
  SUGGESTION: 'Saran',
  WARNING: 'Peringatan',
  ACTION: 'Tindakan',
};

export function formatValue(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (typeof v.systolic === 'number' && typeof v.diastolic === 'number') return `${v.systolic}/${v.diastolic}`;
    return Object.values(v).join(' / ');
  }
  return '-';
}

export function parameterRows(parameters: Record<string, ReportParameter> | undefined) {
  return Object.entries(parameters ?? {}).map(([code, item]) => ({
    code,
    label: PARAMETER_LABEL[code] ?? code.replace(/_/g, ' ').toLowerCase(),
    value: `${formatValue(item.lastValue)} ${item.unit ?? ''}`.trim(),
    status: STATUS_LABEL[item.status] ?? item.status,
    attention: item.status !== 'NORMAL',
    trend: TREND_LABEL[item.trend] ?? null,
    recordedAt: item.recordedAt,
  }));
}

/** Server memakai penanda tebal gaya WhatsApp (*teks*); di aplikasi ditampilkan polos. */
export const plainReply = (text: string) => text.replace(/\*([^*\n]+)\*/g, '$1');

export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
