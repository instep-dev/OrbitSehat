// Penghubung "notifikasi diketuk" -> UI. Ketukan bisa tiba sebelum React siap
// (aplikasi dibuka dari keadaan tertutup), jadi permintaannya disimpan sampai
// ada yang mendengarkan.

let pending = false;
const listeners = new Set<() => void>();

export function requestOpenMessages(): void {
  if (listeners.size === 0) {
    pending = true;
    return;
  }
  listeners.forEach((listener) => listener());
}

/** Berlangganan permintaan membuka layar pesan; yang tertunda langsung disampaikan. Mengembalikan fungsi berhenti. */
export function onOpenMessagesRequest(listener: () => void): () => void {
  listeners.add(listener);
  if (pending) {
    pending = false;
    listener();
  }
  return () => {
    listeners.delete(listener);
  };
}
