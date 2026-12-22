import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { answerCheckin, getPendingCheckin, type PendingCheckin } from '../../api/checkin';
import { Button } from '../components';
import { brand } from '../theme';
import { isMedicationParameter } from './checkinModel';
import { errorText, Notice, Page, styles } from './parts';

/**
 * Kepatuhan obat hanya bisa dijawab selagi klinik menanyakannya (check-in
 * terbuka): EpicSehat belum menerima laporan obat di luar itu.
 */
export function MedicationScreen(props: { title: string; token: string; onBack: () => void }) {
  const [checkin, setCheckin] = useState<PendingCheckin | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'alert'; text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setCheckin(await getPendingCheckin(props.token));
      setLoaded(true);
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, [props.token]);

  useEffect(() => {
    void load();
  }, [load]);

  const answer = async (code: string, text: string) => {
    if (!checkin) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await answerCheckin(props.token, checkin.id, code, text);
      const saved = result.status === 'SAVED';
      setMessage({ tone: saved ? 'ok' : 'alert', text: result.replyText ?? 'Jawaban belum tersimpan.' });
      if (saved) setCheckin({ ...checkin, parameters: checkin.parameters.filter((p) => p.code !== code) });
    } catch (e) {
      setMessage({ tone: 'alert', text: errorText(e) });
    }
    setBusy(false);
  };

  const questions = checkin?.parameters.filter(isMedicationParameter) ?? [];

  return (
    <Page title={props.title} onBack={props.onBack}>
      {loadError ? (
        <>
          <Notice tone="alert" text={loadError} />
          <Button label="Coba lagi" icon="refresh" variant="outline" onPress={() => void load()} />
        </>
      ) : !loaded ? (
        <ActivityIndicator color={brand.navy} />
      ) : questions.length === 0 ? (
        <Notice tone="info" text="Belum ada pertanyaan obat yang menunggu jawaban. Pertanyaan akan muncul di sini saat klinik mengirim check-in." />
      ) : (
        questions.map((q) => (
          <View key={q.code} style={styles.field}>
            <Text style={styles.heading}>{q.prompt ?? q.label}</Text>
            <Button label="Sudah" icon="check" disabled={busy} onPress={() => void answer(q.code, 'Sudah')} />
            <Button label="Belum" icon="close" variant="outline" disabled={busy} onPress={() => void answer(q.code, 'Belum')} />
          </View>
        ))
      )}
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
    </Page>
  );
}
