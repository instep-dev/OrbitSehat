import type { BandAdapter, BandSession } from '../types';
import { fetchYcbtDay } from './sync';
import { YcbtTransport } from './transport';
import { NAME_PREFIXES } from './uuids';

/** Smart Ring R99 (app "SmartHealth", protokol YCBT) - lihat ./uuids.ts. */
export const ycbtAdapter: BandAdapter = {
  type: 'ycbt',

  matches(name) {
    const lower = name.toLowerCase();
    return NAME_PREFIXES.some((prefix) => lower.startsWith(prefix));
  },

  async connect(deviceId, onDisconnected): Promise<BandSession> {
    const transport = await YcbtTransport.connect(deviceId, onDisconnected);
    return {
      type: 'ycbt',
      deviceId,
      raw: transport,
      fetchDay: (dayOffset) => fetchYcbtDay(transport, dayOffset),
      close: () => transport.close(),
    };
  },
};
