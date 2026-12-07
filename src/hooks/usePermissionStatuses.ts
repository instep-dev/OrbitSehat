import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { readPermissionStatuses, type PermissionStatuses } from '../permissions';

/** Status izin, dibaca saat dibuka dan setiap kali app kembali ke layar (pengguna mungkin baru mengubahnya di Pengaturan sistem). */
export function usePermissionStatuses(): PermissionStatuses {
  const [statuses, setStatuses] = useState<PermissionStatuses>({ notifications: 'unknown', nearby: 'unknown' });

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void readPermissionStatuses().then((next) => {
        if (alive) setStatuses(next);
      });
    };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  return statuses;
}
