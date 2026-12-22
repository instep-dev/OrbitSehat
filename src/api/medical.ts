// Pantauan EpicSehat: raport portal dan riwayat keluhan pasien.
import * as Application from 'expo-application';

import { request } from './client';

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

export const getComplaints = async (token: string) =>
  (
    await request<{ complaints: Complaint[] }>(
      'api/v1/app/complaints',
      { method: 'GET', token, headers: { 'X-App-Id': Application.applicationId ?? '' } },
      fetch,
    )
  ).complaints;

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
