import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ loadSession: vi.fn(), refreshSessionToken: vi.fn() }));
vi.mock('./sessionStore', () => store);

import { getStatus, login } from './client';

const jwt = (sub: string, n: number) => `x.${Buffer.from(JSON.stringify({ sub, n })).toString('base64url')}.y`;
const response = (status: number, body: unknown = {}) =>
  ({ ok: status < 400, status, headers: new Headers(), json: async () => body }) as unknown as Response;
const sentTokens = (fetchImpl: ReturnType<typeof vi.fn>) => fetchImpl.mock.calls.map(([, init]) => init.headers.Authorization);
const stored = (token: string) => ({ accessToken: token, patientName: 'Uji' });

beforeEach(() => {
  store.loadSession.mockReset().mockResolvedValue(null);
  store.refreshSessionToken.mockReset();
});

describe('token sesi', () => {
  it('memakai token tersimpan, bukan salinan usang milik pemanggil', async () => {
    store.loadSession.mockResolvedValue(stored(jwt('a', 2)));
    const fetchImpl = vi.fn().mockResolvedValue(response(200));
    await getStatus(jwt('a', 1), fetchImpl);
    expect(sentTokens(fetchImpl)).toEqual([`Bearer ${jwt('a', 2)}`]);
  });

  it('tidak memakai token tersimpan milik akun lain', async () => {
    store.loadSession.mockResolvedValue(stored(jwt('b', 2)));
    const fetchImpl = vi.fn().mockResolvedValue(response(200));
    await getStatus(jwt('a', 1), fetchImpl);
    expect(sentTokens(fetchImpl)).toEqual([`Bearer ${jwt('a', 1)}`]);
  });

  it('mencoba ulang sekali dengan token terbaru setelah 401', async () => {
    store.loadSession.mockResolvedValueOnce(stored(jwt('a', 1))).mockResolvedValue(stored(jwt('a', 2)));
    const fetchImpl = vi.fn().mockResolvedValueOnce(response(401)).mockResolvedValue(response(200, { syncEnabled: true }));
    await expect(getStatus(jwt('a', 1), fetchImpl)).resolves.toEqual({ syncEnabled: true });
    expect(sentTokens(fetchImpl)).toEqual([`Bearer ${jwt('a', 1)}`, `Bearer ${jwt('a', 2)}`]);
  });

  it('menyerah setelah 401 kedua', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(401));
    await expect(getStatus(jwt('a', 1), fetchImpl)).rejects.toMatchObject({ status: 401 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('tidak mengulang login yang ditolak', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(401));
    await expect(login('0812', 'salah', fetchImpl)).rejects.toMatchObject({ status: 401 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
