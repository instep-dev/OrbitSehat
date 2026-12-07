import { useCallback, useEffect, useRef, useState } from 'react';

import { resolveTtl, type ToastLevel, type ToastState } from '../ui/toastModel';

export interface ToastApi {
  toast: ToastState | null;
  /** Tampilkan toast; menggantikan yang sedang tampil. `ttlMs` 0 = tetap tampil sampai clear(). */
  show: (text: string, level?: ToastLevel, ttlMs?: number) => void;
  clear: () => void;
}

/** Satu toast pada satu waktu (pesan terbaru menggantikan yang lama), hilang sendiri menurut tingkatnya. */
export function useToast(): ToastApi {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast(null);
  }, []);

  const show = useCallback((text: string, level: ToastLevel = 'error', ttlMs?: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast({ text, level });
    const ttl = resolveTtl(level, ttlMs);
    if (ttl !== null) {
      timer.current = setTimeout(() => {
        timer.current = null;
        setToast(null);
      }, ttl);
    }
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { toast, show, clear };
}
