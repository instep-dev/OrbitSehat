// Jalur form EpicSehat (api/v1/app/*) untuk Check-in Medis dan Lifestyle.
import * as Application from 'expo-application';

import { request } from './client';

/** Analisis foto/teks oleh AI di server jauh lebih lama dari panggilan biasa. */
const AI_TIMEOUT_MS = 90_000;

export interface MetricParameter {
  code: string;
  label: string;
  unit: string | null;
}

export interface PendingParameter {
  code: string;
  label: string;
  dataType: string;
  prompt: string | null;
}

export interface PendingCheckin {
  id: string;
  parameters: PendingParameter[];
}

export interface MetricEntry {
  code: string;
  value?: number;
  systolic?: number;
  diastolic?: number;
}

export interface MetricResult {
  savedCount: number;
  saved: string[];
  clarificationMessage: string | null;
  criticalAlert: string | null;
  rejected: { code: string; reason: string }[];
}

export interface CheckinAnswerResult {
  status: 'SAVED' | 'RETRY' | 'NEEDS_ACTIVITY_DURATION';
  replyText?: string;
}

export interface Photo {
  base64: string;
  mimeType: 'image/jpeg';
}

export interface MealAnalysis {
  status: 'ANALYZED' | 'NOT_FOOD' | 'UNAVAILABLE';
  analysisId?: string;
  dishName?: string | null;
  analysis?: Record<string, unknown>;
}

export interface ActivityResult {
  status: 'SAVED' | 'NEEDS_DURATION' | 'NOT_ACTIVITY' | 'UNAVAILABLE';
  replyText?: string;
  activity?: { activityType: string | null; estimatedIntensity: string | null };
}

function call<T>(token: string, method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs?: number): Promise<T> {
  return request<T>(
    `api/v1/app/${path}`,
    { method, token, body, timeoutMs, headers: { 'X-App-Id': Application.applicationId ?? '' } },
    fetch,
  );
}

export const getMetricParameters = async (token: string) =>
  (await call<{ parameters: MetricParameter[] }>(token, 'GET', 'metrics/parameters')).parameters;

export const getPendingCheckin = async (token: string) =>
  (await call<{ checkin: PendingCheckin | null }>(token, 'GET', 'checkins/pending')).checkin;

export const recordMetrics = (token: string, entries: MetricEntry[]) =>
  call<MetricResult>(token, 'POST', 'metrics', { entries });

export const answerCheckin = (token: string, checkinId: string, parameterCode: string, text: string) =>
  call<CheckinAnswerResult>(token, 'POST', `checkins/${encodeURIComponent(checkinId)}/answers`, { parameterCode, text }, AI_TIMEOUT_MS);

export const analyzeMeal = (token: string, input: { image: Photo } | { description: string }) =>
  call<MealAnalysis>(token, 'POST', 'meals', input, AI_TIMEOUT_MS);

export const confirmMeal = (token: string, analysisId: string) =>
  call<{ replyText: string }>(token, 'POST', `meals/${encodeURIComponent(analysisId)}/confirm`);

export const discardMeal = (token: string) => call<null>(token, 'POST', 'meals/discard');

export const logActivity = (token: string, input: ({ image: Photo } | { description: string }) & { durationMinutes?: number }) =>
  call<ActivityResult>(token, 'POST', 'activities', input, AI_TIMEOUT_MS);

export const submitActivityDuration = (token: string, durationMinutes: number) =>
  call<{ replyText: string }>(token, 'POST', 'activities/duration', { durationMinutes }, AI_TIMEOUT_MS);
