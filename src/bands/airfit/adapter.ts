import type { BandAdapter, BandSession } from '../types';
import { fetchAirfitDay } from './sync';
import { AirfitBandClient } from './transport';
import { NAME_PREFIXES, UART_SERVICE } from './uuids';

/** Band keluarga AirFit Helio / QWatch Pro / QC Wireless - lihat ./uuids.ts. */
export const airfitAdapter: BandAdapter = {
  type: 'airfit',

  matches(name, serviceUUIDs) {
    const advertisesUart = (serviceUUIDs ?? []).some((uuid) => uuid.toLowerCase() === UART_SERVICE);
    return advertisesUart || NAME_PREFIXES.some((prefix) => name.startsWith(prefix));
  },

  async connect(deviceId, onDisconnected): Promise<BandSession> {
    const transport = await AirfitBandClient.connect(deviceId, onDisconnected);
    return {
      type: 'airfit',
      deviceId,
      raw: transport,
      fetchDay: (dayOffset) => fetchAirfitDay(transport, dayOffset),
      close: () => transport.close(),
    };
  },
};
