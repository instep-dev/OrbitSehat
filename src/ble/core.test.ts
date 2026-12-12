import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isBluetoothOn, requestBluetoothPermissions } from './core';

const ble = vi.hoisted(() => ({
  listener: null as ((state: string) => void) | null,
  removed: 0,
}));

vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, PermissionsAndroid: {} }));
vi.mock('react-native-ble-plx', () => ({
  State: { Unknown: 'Unknown', Resetting: 'Resetting', Unauthorized: 'Unauthorized', PoweredOff: 'PoweredOff', PoweredOn: 'PoweredOn' },
  BleManager: class {
    onStateChange(listener: (state: string) => void) {
      ble.listener = listener;
      return { remove: () => void ble.removed++ };
    }
  },
}));

describe('status Bluetooth di iOS', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    ble.listener = null;
    ble.removed = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('menunggu status Unknown berubah sebelum menyimpulkan', async () => {
    const result = isBluetoothOn();
    ble.listener?.('Unknown');
    ble.listener?.('PoweredOn');
    expect(await result).toBe(true);
    expect(ble.removed).toBe(1);
  });

  it('menganggap mati bila status tidak pernah pasti sampai batas waktu', async () => {
    const result = isBluetoothOn();
    ble.listener?.('Unknown');
    await vi.advanceTimersByTimeAsync(5000);
    expect(await result).toBe(false);
    expect(ble.removed).toBe(1);
  });

  it('melaporkan izin ditolak saat Unauthorized', async () => {
    const result = requestBluetoothPermissions();
    ble.listener?.('Unauthorized');
    expect(await result).toBe(false);
  });
});
