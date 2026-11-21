import { refreshSessionToken } from './sessionStore';
import type { SyncPayload } from '../sync/payload';

/** Header tempat EpicSehat mengembalikan token sesi yang diperpanjang - lihat PortalJwtGuard di EpicSehat. */
const PORTAL_TOKEN_REFRESH_HEADER = 'X-Portal-Token';

/**
 * Alamat backend EpicSehat. Bisa diganti saat build lewat EXPO_PUBLIC_API_URL
 * (mis. untuk menunjuk ke staging).
 */
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://api.epicsehat.com').replace(/\/$/, '');

export const FORGOT_PASSWORD_URL = 'https://epicsehat.com/portal/forgot-password';

const TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    /** Kode HTTP; 0 bila server tidak terjangkau. */
    public readonly status: number,
  ) {
    super(message);
  }

  /** Sesi Portal Pasien tidak lagi diterima; pasien harus masuk kembali. */
  get sessionExpired(): boolean {
    return this.status === 401;
  }
}

export interface Session {
  accessToken: string;
  patientName: string;
}

/** Jarak antar pengiriman otomatis per tier metrik, diatur Super Admin EpicSehat. */
export interface SyncIntervals {
  /** HEART_RATE, STEPS. */
  fastMinutes: number;
  /** SPO2, HRV, STRESS_SCORE, BP_ESTIMATE. */
  standardMinutes: number;
  /** SLEEP_STAGE. */
  dailyMinutes: number;
}

export interface SyncStatus {
  consentGranted: boolean;
  syncIntervals: SyncIntervals;
  syncEnabled: boolean;
  lastSyncedAt: string | null;
}

export interface SyncResult {
  date: string;
  samplesSaved: number;
  dailySummaries: string[];
}

type Fetch = typeof fetch;

async function request<T>(
  path: string,
  options: { method: 'GET' | 'POST'; token?: string; body?: unknown },
  fetchImpl: Fetch,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(`${API_BASE_URL}/${path}`, {
      method: options.method,
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError('Tidak dapat menghubungi EpicSehat. Periksa koneksi internet.', 0);
  } finally {
    clearTimeout(timer);
  }

  // Setiap request terautentikasi yang lolos guard EpicSehat membawa token
  // sesi baru (sliding expiration), terlepas dari apakah request ini sendiri
  // sukses - lihat refreshSessionToken().
  const refreshedToken = response.headers.get(PORTAL_TOKEN_REFRESH_HEADER);
  if (refreshedToken) void refreshSessionToken(refreshedToken);

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data as { message?: unknown } | null)?.message;
    const message = Array.isArray(raw) ? raw.join(', ') : typeof raw === 'string' ? raw : '';
    throw new ApiError(message || `Terjadi kesalahan (${response.status}).`, response.status);
  }
  return data as T;
}

/** Login Portal Pasien dengan nomor telepon dan password. */
export async function login(phone: string, password: string, fetchImpl: Fetch = fetch): Promise<Session> {
  const data = await request<{ accessToken: string; patient: { name: string } }>(
    'api/v1/portal/auth/login',
    { method: 'POST', body: { phone, password } },
    fetchImpl,
  );
  return { accessToken: data.accessToken, patientName: data.patient.name };
}

export function getStatus(token: string, fetchImpl: Fetch = fetch): Promise<SyncStatus> {
  return request<SyncStatus>('api/v1/wearable/orbitsehat/status', { method: 'GET', token }, fetchImpl);
}

export async function grantConsent(token: string, fetchImpl: Fetch = fetch): Promise<void> {
  await request('api/v1/wearable/orbitsehat/consent', { method: 'POST', token }, fetchImpl);
}

export function uploadDay(token: string, payload: SyncPayload, fetchImpl: Fetch = fetch): Promise<SyncResult> {
  return request<SyncResult>('api/v1/wearable/orbitsehat/sync', { method: 'POST', token, body: payload }, fetchImpl);
}
