import { describe, expect, it, vi } from 'vitest';

import { fromHex } from '../../ble/bytes';
import { parseFrame, type Frame } from './frame';
import { measureAirfitPressure } from './measure';
import type { AirfitBandClient } from './transport';

function fakeBand(replies: string[]) {
  let listener: (frame: Frame) => void = () => undefined;
  const send = vi.fn(async (request: Uint8Array) => {
    if (request[0] === 105) for (const hex of replies) listener(parseFrame(fromHex(hex))!);
  });
  const client = { send, onFrame: (next: typeof listener) => ((listener = next), () => undefined) };
  return { client: client as unknown as AirfitBandClient, send };
}

describe('measureAirfitPressure', () => {
  it('mengembalikan hasil pertama lalu mematikan sensor', async () => {
    const { client, send } = fakeBand([
      '69 02 00 00 00 00 b1 03 00 00 00 00 00 00 00 1f',
      '69 02 00 43 76 4b 7d 03 00 00 00 00 00 00 00 ef',
    ]);
    expect(await measureAirfitPressure(client)).toEqual({ systolic: 118, diastolic: 75 });
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ 0: 106 }));
  });

  it('null bila band tidak memberi hasil', async () => {
    vi.useFakeTimers();
    const { client, send } = fakeBand([]);
    const pending = measureAirfitPressure(client);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await pending).toBeNull();
    expect(send).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
