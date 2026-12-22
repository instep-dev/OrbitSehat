import { useState } from 'react';
import { ActivityIndicator, Keyboard, Text, View } from 'react-native';

import { analyzeMeal, confirmMeal, discardMeal, type MealAnalysis } from '../../api/checkin';
import { Button } from '../components';
import { brand } from '../theme';
import { nutritionRows } from './checkinModel';
import { errorText, Notice, Page, styles } from './parts';
import type { PickedPhoto } from './photo';
import { PhotoInput } from './PhotoInput';

/** Foto Makanan: dianalisis dulu, baru tersimpan setelah pasien menekan "Simpan". */
export function MealScreen(props: { title: string; token: string; onBack: () => void }) {
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<MealAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'alert'; text: string } | null>(null);

  const run = async (task: () => Promise<void>) => {
    Keyboard.dismiss();
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (e) {
      setMessage({ tone: 'alert', text: errorText(e) });
    }
    setBusy(false);
  };

  const reset = () => {
    setPhoto(null);
    setDescription('');
    setResult(null);
  };

  const analyze = () =>
    run(async () => {
      const outcome = await analyzeMeal(
        props.token,
        photo ? { image: { base64: photo.base64, mimeType: photo.mimeType } } : { description: description.trim() },
      );
      if (outcome.status === 'ANALYZED') return setResult(outcome);
      setMessage({
        tone: 'alert',
        text:
          outcome.status === 'NOT_FOOD'
            ? 'Makanan tidak dikenali. Gunakan foto yang lebih jelas atau tulis jenis dan porsinya.'
            : 'Analisis makanan sedang tidak tersedia.',
      });
    });

  const save = () =>
    run(async () => {
      const { replyText } = await confirmMeal(props.token, result!.analysisId!);
      reset();
      setMessage({ tone: 'ok', text: replyText });
    });

  const cancel = () =>
    run(async () => {
      await discardMeal(props.token);
      setResult(null);
    });

  return (
    <Page title={props.title} onBack={props.onBack}>
      {result ? (
        <>
          <Text style={styles.heading}>{result.dishName ?? 'Makanan'}</Text>
          <View style={styles.notice}>
            {nutritionRows(result.analysis ?? {}).map((row) => (
              <View key={row.label} style={styles.row}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.rowValue}>{row.value}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.hint}>Angka di atas perkiraan. Belum tersimpan sampai Anda menekan Simpan.</Text>
          <Button label="Simpan" icon="check" disabled={busy} onPress={() => void save()} />
          <Button label="Batal" icon="close" variant="outline" disabled={busy} onPress={() => void cancel()} />
        </>
      ) : (
        <>
          <PhotoInput
            photo={photo}
            description={description}
            descriptionLabel="Atau tulis makanannya"
            placeholder="Contoh: nasi goreng 1 porsi dengan telur"
            disabled={busy}
            onPhoto={setPhoto}
            onDescription={setDescription}
          />
          <Button label="Analisis" icon="magnify" disabled={busy || (!photo && !description.trim())} onPress={() => void analyze()} />
        </>
      )}
      {busy ? <ActivityIndicator color={brand.navy} /> : null}
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
    </Page>
  );
}
