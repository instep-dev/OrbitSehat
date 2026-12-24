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

// Ketukan pada notifikasi pengingat target; id-nya disimpan sampai UI siap.
let pendingReminder: string | null = null;
const reminderListeners = new Set<(id: string) => void>();

export function requestOpenReminder(id: string): void {
  if (reminderListeners.size === 0) {
    pendingReminder = id;
    return;
  }
  reminderListeners.forEach((listener) => listener(id));
}

export function onOpenReminderRequest(listener: (id: string) => void): () => void {
  reminderListeners.add(listener);
  if (pendingReminder !== null) {
    const id = pendingReminder;
    pendingReminder = null;
    listener(id);
  }
  return () => {
    reminderListeners.delete(listener);
  };
}
