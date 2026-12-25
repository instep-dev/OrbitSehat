import { sameAccount } from './sameAccount';
import { loadSession, refreshSessionToken } from './sessionStore';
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

/**
 * Token yang dipegang pemanggil bisa sudah usang: server memperpanjang sesi di
 * tiap permintaan dan token barunya hanya disimpan di SecureStore, sedangkan
 * layar, tugas latar, dan antrean unggah memegang salinan lama di memori. Jadi
 * yang dipakai selalu token tersimpan, selama masih milik akun yang sama.
 */
async function latestToken(held: string): Promise<string> {
  const stored = (await loadSession())?.accessToken;
  return stored && sameAccount(stored, held) ? stored : held;
}

export async function request<T>(
  path: string,
  options: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; token?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number },
  fetchImpl: Fetch,
): Promise<T> {
  try {
    return await send<T>(path, options, fetchImpl);
  } catch (error) {
    // Sekali lagi sebelum pemanggil mengeluarkan pasien: token bisa baru saja
    // diperbarui permintaan lain. Aman untuk POST/DELETE, karena 401 berarti
    // server menolak sebelum menjalankan apa pun.
    if (options.token && error instanceof ApiError && error.sessionExpired) return send<T>(path, options, fetchImpl);
    throw error;
  }
}

async function send<T>(
  path: string,
  options: Parameters<typeof request>[1],
  fetchImpl: Fetch,
): Promise<T> {
  const token = options.token ? await latestToken(options.token) : undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(`${API_BASE_URL}/${path}`, {
      method: options.method,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  // Ditunggu supaya permintaan berikutnya sudah memakai token ini; gagal menyimpan
  // tidak boleh menggagalkan permintaan yang sudah berhasil.
  if (refreshedToken) await Promise.resolve(refreshSessionToken(refreshedToken)).catch(() => undefined);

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

/** Header yang menandai aplikasi mana yang memanggil api/v1/app/* (harus terdaftar di KNOWN_MOBILE_APPS EpicSehat). */
const APP_ID_HEADER = 'X-App-Id';

/**
 * Daftarkan (atau segarkan) token FCM perangkat ini. Idempoten: aman dipanggil
 * tiap aplikasi dibuka dan tiap token berganti. Mengembalikan id perangkat untuk logout.
 */
export async function registerAppDevice(
  token: string,
  appId: string,
  device: { pushToken: string; platform: 'ANDROID' | 'IOS'; appVersion?: string },
  fetchImpl: Fetch = fetch,
): Promise<string> {
  const data = await request<{ id: string }>(
    'api/v1/app/devices',
    { method: 'POST', token, body: device, headers: { [APP_ID_HEADER]: appId } },
    fetchImpl,
  );
  return data.id;
}

/** Logout: perangkat ini berhenti menerima push. */
export async function revokeAppDevice(token: string, appId: string, deviceId: string, fetchImpl: Fetch = fetch): Promise<void> {
  await request(`api/v1/app/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE', token, headers: { [APP_ID_HEADER]: appId } }, fetchImpl);
}

/** Satu pesan di feed "Pesan dari klinik" (GET api/v1/app/notifications). */
export interface AppNotification {
  id: string;
  /** Kursor halaman; string karena bilangan bulat 64-bit. Makin besar makin baru. */
  sequence: string;
  /** CHECKIN_REMINDER | RECOMMENDATION | CLINIC_MESSAGE | CAMPAIGN | OTHER (string bebas agar jenis baru tidak merusak aplikasi). */
  type: string;
  refId: string | null;
  text: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPage {
  /** Terbaru dulu. */
  items: AppNotification[];
  hasMore: boolean;
  /** Kirim sebagai `before` untuk halaman yang lebih lama. */
  nextBefore: string | null;
  unreadCount: number;
}

export function getNotifications(
  token: string,
  appId: string,
  options: { before?: string; limit?: number } = {},
  fetchImpl: Fetch = fetch,
): Promise<NotificationPage> {
  const query = new URLSearchParams();
  if (options.before) query.set('before', options.before);
  if (options.limit) query.set('limit', String(options.limit));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<NotificationPage>(
    `api/v1/app/notifications${suffix}`,
    { method: 'GET', token, headers: { [APP_ID_HEADER]: appId } },
    fetchImpl,
  );
}

export async function getUnreadNotificationCount(token: string, appId: string, fetchImpl: Fetch = fetch): Promise<number> {
  const data = await request<{ unreadCount: number }>(
    'api/v1/app/notifications/unread-count',
    { method: 'GET', token, headers: { [APP_ID_HEADER]: appId } },
    fetchImpl,
  );
  return data.unreadCount;
}

/** Tandai pesan terbaca (maks. 100 id); tanpa `ids` = semua. Mengembalikan sisa yang belum dibaca. */
export async function markNotificationsRead(
  token: string,
  appId: string,
  ids?: string[],
  fetchImpl: Fetch = fetch,
): Promise<number> {
  const data = await request<{ unreadCount: number }>(
    'api/v1/app/notifications/read',
    { method: 'POST', token, body: ids ? { ids } : {}, headers: { [APP_ID_HEADER]: appId } },
    fetchImpl,
  );
  return data.unreadCount;
}

/** Hapus pesan dari feed pasien (catatan di klinik tetap ada). Mengembalikan jumlah belum dibaca. */
export async function deleteNotifications(token: string, appId: string, ids: string[], fetchImpl: Fetch = fetch): Promise<number> {
  const data = await request<{ unreadCount: number }>(
    'api/v1/app/notifications/delete',
    { method: 'POST', token, body: { ids }, headers: { [APP_ID_HEADER]: appId } },
    fetchImpl,
  );
  return data.unreadCount;
}
