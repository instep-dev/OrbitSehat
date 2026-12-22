import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';

import { errorText, Notice } from '../checkin/parts';
import { Button } from '../components';
import { brand } from '../theme';

/** Muat data saat layar dibuka atau `load` berganti; jawaban yang sudah basi dibuang. */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setState((s) => ({ ...s, error: undefined, loading: true }));
    try {
      const data = await load();
      if (id === latest.current) setState({ data, loading: false });
    } catch (e) {
      if (id === latest.current) setState({ error: errorText(e), loading: false });
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...state, reload };
}

/** Pemintal atau galat dengan tombol coba lagi; `children` tampil setelah data ada. */
export function Loaded<T>(props: { state: ReturnType<typeof useLoad<T>>; children: (data: T) => ReactNode }) {
  const { data, error, loading, reload } = props.state;
  if (error) {
    return (
      <>
        <Notice tone="alert" text={error} />
        <Button label="Coba lagi" icon="refresh" variant="outline" onPress={() => void reload()} />
      </>
    );
  }
  if (loading || data === undefined) return <ActivityIndicator color={brand.navy} />;
  return <>{props.children(data)}</>;
}
