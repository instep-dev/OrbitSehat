import { describe, expect, it, vi } from 'vitest';

vi.mock('./sessionStore', () => ({ refreshSessionToken: vi.fn() }));

import { registerAppDevice, revokeAppDevice } from './client';

const jsonResponse = (status: number, body: unknown) =>
  ({ ok: status < 400, status, headers: new Headers(), json: async () => body }) as unknown as Response;

describe('registerAppDevice', () => {
  it('mengirim token FCM dengan header X-App-Id dan mengembalikan id perangkat', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { id: 'dev-1' }));
    const id = await registerAppDevice(
      'jwt',
      'com.orbitsehat.app',
      { pushToken: 'fcm-token-1234567890', platform: 'ANDROID', appVersion: '1.1.0' },
      fetchImpl,
    );
    expect(id).toBe('dev-1');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/app\/devices$/);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer jwt', 'X-App-Id': 'com.orbitsehat.app' });
    expect(JSON.parse(init.body)).toEqual({ pushToken: 'fcm-token-1234567890', platform: 'ANDROID', appVersion: '1.1.0' });
  });
});

describe('revokeAppDevice', () => {
  it('memanggil DELETE untuk perangkat itu; respons 204 tanpa isi tidak dianggap galat', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 204, headers: new Headers(), json: async () => { throw new Error('no body'); } });
    await expect(revokeAppDevice('jwt', 'com.orbitsehat.app', 'dev-1', fetchImpl)).resolves.toBeUndefined();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/app\/devices\/dev-1$/);
    expect(init.method).toBe('DELETE');
    expect(init.headers).toMatchObject({ 'X-App-Id': 'com.orbitsehat.app' });
  });
});
