// UUID yang terlihat di band Citijungle AirFit Helio (keluarga QWatch Pro / QC Wireless).

export const UART_SERVICE = '6e40fff0-b5a3-f393-e0a9-e50e24dcca9e';
export const UART_WRITE = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const UART_NOTIFY = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export const BC_SERVICE = 'de5bf728-d711-4e47-af26-65e3012a5dc7';
export const BC_NOTIFY = 'de5bf729-d711-4e47-af26-65e3012a5dc7';
export const BC_WRITE = 'de5bf72a-d711-4e47-af26-65e3012a5dc7';

/**
 * Awalan nama iklan BLE yang dipakai band keluarga ini. "Air Fit" (dengan
 * spasi) ditambahkan karena nama asli perangkat nyata adalah "Air Fit_EF04" -
 * "AirFit" (tanpa spasi) tidak pernah cocok dengannya, itu sebabnya badge
 * "Kompatibel" tidak muncul saat memindai meski connect() tetap berhasil
 * (connect() tidak bergantung pada deteksi ini - lihat App.tsx).
 */
export const NAME_PREFIXES = ['O_', 'Q_', 'R3L', 'QC', 'Wa', 'H59', 'AirFit', 'Air Fit', 'Citi'];
