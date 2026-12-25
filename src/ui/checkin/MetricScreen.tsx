import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Text, View } from 'react-native';

import {
  answerCheckin,
  getMetricParameters,
  getPendingCheckin,
  recordMetrics,
  type MetricParameter,
  type PendingCheckin,
} from '../../api/checkin';
import { loadProfile, type UserProfile } from '../../storage/profile';
import { Button } from '../components';
import { brand } from '../theme';
import { answerText, BLOOD_PRESSURE, buildEntries, METRIC_PAGES, profileBodyText, splitByCheckin, type FieldValue } from './checkinModel';
import { errorText, Field, Notice, Page, styles } from './parts';

type Message = { tone: 'ok' | 'alert' | 'info'; text: string };

/** Form angka (gula darah, profil lemak, tensi, HbA1c, asam urat, berat badan). Kolom yang tidak diisi dilewati. */
export function MetricScreen(props: { title: string; token: string; onBack: () => void }) {
  const [parameters, setParameters] = useState<MetricParameter[] | null>(null);
  const [checkin, setCheckin] = useState<PendingCheckin | null>(null);
  const [fields, setFields] = useState<Record<string, FieldValue | undefined>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [all, pending] = await Promise.all([getMetricParameters(props.token), getPendingCheckin(props.token)]);
      const belongs = METRIC_PAGES[props.title];
      setParameters(all.filter((p) => belongs(p.code)));
      setCheckin(pending);
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, [props.title, props.token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadProfile().then(setProfile);
  }, []);

  const set = (code: string, patch: Partial<FieldValue>) =>
    setFields((current) => ({ ...current, [code]: { value: '', ...current[code], ...patch } }));

  const submit = async () => {
    const built = buildEntries(parameters ?? [], fields);
    if ('error' in built) return setMessages([{ tone: 'alert', text: built.error }]);
    Keyboard.dismiss();
    setBusy(true);
    setMessages([]);
    const results: Message[] = [];
    const done: string[] = [];
    try {
      const { answers, manual } = splitByCheckin(built.entries, checkin);
      for (const entry of answers) {
        const result = await answerCheckin(props.token, checkin!.id, entry.code, answerText(entry));
        const saved = result.status === 'SAVED';
        if (saved) done.push(entry.code);
        results.push({ tone: saved ? 'ok' : 'alert', text: result.replyText ?? 'Jawaban belum tersimpan.' });
      }
      if (manual.length) {
        const result = await recordMetrics(props.token, manual);
        if (result.saved.length) results.push({ tone: 'ok', text: `Tersimpan:\n${result.saved.join('\n')}` });
        if (result.criticalAlert) results.push({ tone: 'alert', text: result.criticalAlert });
        if (result.clarificationMessage) results.push({ tone: 'alert', text: result.clarificationMessage });
        for (const r of result.rejected) results.push({ tone: 'alert', text: r.reason });
        // Semua lolos: kosongkan supaya tidak terkirim dua kali.
        if (result.savedCount === manual.length) done.push(...manual.map((e) => e.code));
      }
    } catch (e) {
      results.push({ tone: 'alert', text: errorText(e) });
    }
    setFields((current) => Object.fromEntries(Object.entries(current).filter(([code]) => !done.includes(code))));
    setCheckin((current) =>
      current ? { ...current, parameters: current.parameters.filter((p) => !done.includes(p.code)) } : null,
    );
    setMessages(results);
    setBusy(false);
  };

  // Berat di profil bisa berasal dari nilai awal onboarding atau sudah lama, jadi tidak pernah
  // dikirim otomatis: pasien memilih memakainya, memeriksa angkanya, lalu mengirim.
  const bodyText = profile && profileBodyText(profile.weightKg, profile.heightCm);
  const showProfileWeight = !!bodyText && !!parameters?.some((p) => p.code === 'WEIGHT');

  return (
    <Page title={props.title} onBack={props.onBack}>
      {loadError ? (
        <>
          <Notice tone="alert" text={loadError} />
          <Button label="Coba lagi" icon="refresh" variant="outline" onPress={() => void load()} />
        </>
      ) : !parameters ? (
        <ActivityIndicator color={brand.navy} />
      ) : parameters.length === 0 ? (
        <Notice tone="info" text="Klinik belum membuka pencatatan untuk menu ini." />
      ) : (
        <>
          <Text style={styles.hint}>Isi hasil pengukuran terbaru. Kolom yang kosong tidak dikirim.</Text>
          {parameters.map((p) =>
            p.code === BLOOD_PRESSURE ? (
              <View key={p.code} style={styles.field}>
                <Field label="Sistolik (atas)" unit={p.unit} keyboardType="number-pad" value={fields[p.code]?.value ?? ''} onChangeText={(value) => set(p.code, { value })} />
                <Field label="Diastolik (bawah)" unit={p.unit} keyboardType="number-pad" value={fields[p.code]?.diastolic ?? ''} onChangeText={(diastolic) => set(p.code, { diastolic })} />
              </View>
            ) : (
              <Field key={p.code} label={p.label} unit={p.unit} keyboardType="decimal-pad" value={fields[p.code]?.value ?? ''} onChangeText={(value) => set(p.code, { value })} />
            ),
          )}
          {showProfileWeight ? (
            <>
              <Text style={styles.hint}>{bodyText}</Text>
              <Button label="Pakai berat dari profil" icon="account-outline" variant="outline" disabled={busy} onPress={() => set('WEIGHT', { value: String(profile!.weightKg) })} />
            </>
          ) : null}
          <Button label={busy ? 'Mengirim…' : 'Kirim ke klinik'} icon="send" disabled={busy} onPress={() => void submit()} />
        </>
      )}
      {messages.map((m, index) => (
        <Notice key={index} tone={m.tone} text={m.text} />
      ))}
    </Page>
  );
}
