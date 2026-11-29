import type { BandAdapter, BandSession } from '../types';
import { fetchVeepooDay } from './sync';
import { VeepooTransport } from './transport';
import { NAME_PREFIXES } from './uuids';

/** AirFit Pro (app "G Band", protokol Veepoo) - lihat ./uuids.ts. */
export const veepooAdapter: BandAdapter = {
  type: 'veepoo',

  matches(name) {
    const lower = name.toLowerCase();
    return NAME_PREFIXES.some((prefix) => lower.startsWith(prefix));
  },

  async connect(deviceId, onDisconnected): Promise<BandSession> {
    const transport = await VeepooTransport.connect(deviceId, onDisconnected);
    return {
      type: 'veepoo',
      deviceId,
      raw: transport,
      fetchDay: (dayOffset) => fetchVeepooDay(transport, dayOffset),
      close: () => transport.close(),
    };
  },
};
