// Pantauan EpicSehat: raport portal dan riwayat keluhan pasien.
import * as Application from 'expo-application';

import { ApiError, request } from './client';

export interface ReportParameter {
  lastValue: unknown;
  unit: string;
  recordedAt: string;
  status: string;
  trend: string;
}

export interface DoctorResponse {
  id: string;
  type: string;
  content: string;
  /** Sudah diformat oleh server. */
  date: string;
  doctorName: string;
}

export interface PortalReport {
  patient: { name: string; clinicName: string; doctorName: string | null; baselineConditions: string[] };
  overallRisk: string | null;
  /** Dokter sudah meninjau risiko HIGH/CRITICAL; server lama tidak mengirimnya. */
  underDoctorMonitoring?: boolean;
  hasActiveRedFlag: boolean;
  adherenceScore: number | null;
  latestSummary: { parameters?: Record<string, ReportParameter> } | null;
  doctorResponses: DoctorResponse[];
  disclaimer: string;
}

export interface Complaint {
  id: string;
  text: string | null;
  channel: string;
  createdAt: string;
}

export const getReport = (token: string) =>
  request<PortalReport>('api/v1/portal/report', { method: 'GET', token }, fetch);

export interface DoctorReply {
  id: string;
  type: string;
  content: string;
  doctorName: string;
  /** Apa yang dijawab; null = ditulis sebelum hal ini dicatat. */
  context: 'COMPLAINT' | 'WEEKLY_REPORT' | 'PERIODIC_REPORT' | null;
  complaintId: string | null;
  createdAt: string | null;
  /** Hanya dari server lama: tanggal yang sudah diformat, tanpa jam. */
  dateLabel?: string;
}

export interface Interactions {
  total: number;
  complaints: Complaint[];
  replies: DoctorReply[];
}

/** Server lama belum mengirim respon bersama keluhan: ambil dari raport, tanpa tautan sesi. */
const repliesFromReport = async (token: string): Promise<DoctorReply[]> =>
  (await getReport(token)).doctorResponses.map(({ date, ...r }) => ({
    ...r,
    context: null,
    complaintId: null,
    createdAt: null,
    dateLabel: date,
  }));

export const getInteractions = async (token: string): Promise<Interactions> => {
  let data: { total?: number; complaints: Complaint[]; responses?: DoctorReply[] };
  try {
    data = await request<typeof data>(
      'api/v1/app/complaints',
      { method: 'GET', token, headers: { 'X-App-Id': Application.applicationId ?? '' } },
      fetch,
    );
  } catch (e) {
    // Server yang lebih lama lagi belum punya endpoint keluhan sama sekali.
    if (!(e instanceof ApiError && e.status === 404)) throw e;
    data = { complaints: [] };
  }
  return {
    total: data.total ?? data.complaints.length,
    complaints: data.complaints,
    replies: data.responses ?? (await repliesFromReport(token)),
  };
};

export interface ComplaintReply {
  /** REJECTED: rekaman tidak bisa dipakai, tidak ada yang tercatat. */
  status: 'RECORDED' | 'NEEDS_ANSWER' | 'REJECTED';
  replyText: string;
  transcript?: string | null;
}

export interface VoiceRecording {
  base64: string;
  durationSeconds: number;
}

/** Keluhan baru, atau jawaban atas pertanyaan lanjutan bila ada yang menunggu (ditentukan server). */
export const submitComplaint = (token: string, input: { text: string } | { audio: VoiceRecording }) =>
  request<ComplaintReply>(
    'api/v1/app/complaints',
    // Transkripsi dan penilaian AI bisa lama.
    { method: 'POST', token, body: input, timeoutMs: 90_000, headers: { 'X-App-Id': Application.applicationId ?? '' } },
    fetch,
  );

export const getPendingFollowUp = async (token: string) =>
  (
    await request<{ followUp: { question: string } | null }>(
      'api/v1/app/complaints/pending',
      { method: 'GET', token, headers: { 'X-App-Id': Application.applicationId ?? '' } },
      fetch,
    )
  ).followUp;
