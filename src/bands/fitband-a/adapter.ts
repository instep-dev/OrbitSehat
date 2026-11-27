import type { BandAdapter, BandSession } from '../types';
import { fetchFitBandADay } from './sync';
import { FitBandATransport } from './transport';
import { NAME_PREFIXES } from './uuids';

/** Fit Band Type-A (Moreinwear Fitband1, protokol CRREPA) - lihat ./uuids.ts. */
export const fitbandAAdapter: BandAdapter = {
  type: 'fitband-a',

  matches(name) {
    return NAME_PREFIXES.some((prefix) => name.startsWith(prefix));
  },

  async connect(deviceId, onDisconnected): Promise<BandSession> {
    const transport = await FitBandATransport.connect(deviceId, onDisconnected);
    return {
      type: 'fitband-a',
      deviceId,
      raw: transport,
      fetchDay: (dayOffset) => fetchFitBandADay(transport, dayOffset),
      close: () => transport.close(),
    };
  },
};
