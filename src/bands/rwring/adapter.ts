import type { BandAdapter, BandSession } from '../types';
import { fetchRwRingDay } from './sync';
import { RwRingTransport } from './transport';
import { looksLikeRwRing } from './uuids';

/** Ring Tasbih R1 (app RWFit, protokol RW/SMA frame AB) - lihat ./uuids.ts dan ./history.ts. */
export const rwringAdapter: BandAdapter = {
  type: 'rwring',

  matches(name, serviceUUIDs) {
    return looksLikeRwRing(name, serviceUUIDs);
  },

  async connect(deviceId, onDisconnected): Promise<BandSession> {
    const transport = await RwRingTransport.connect(deviceId, onDisconnected);
    return {
      type: 'rwring',
      deviceId,
      raw: transport,
      fetchDay: (dayOffset) => fetchRwRingDay(transport, dayOffset),
      close: () => transport.close(),
    };
  },
};
