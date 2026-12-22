import { useState } from 'react';
import { ActivityIndicator, Keyboard, Text } from 'react-native';

import { logActivity, submitActivityDuration } from '../../api/checkin';
import { Button } from '../components';
import { brand } from '../theme';
import { parseMinutes } from './checkinModel';
import { errorText, Field, Notice, Page, styles } from './parts';
import type { PickedPhoto } from './photo';
import { PhotoInput } from './PhotoInput';

/** Foto Aktifitas: langsung tersimpan bila durasinya diketahui; durasi tidak pernah ditebak. */
export function ActivityScreen(props: { title: string; token: string; onBack: () => void }) {
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState('');
  /** Aktivitas yang sudah dikenali dan menunggu durasi. */
  const [waiting, setWaiting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'alert'; text: string } | null>(null);

  const saved = (text: string) => {
    setPhoto(null);
    setDescription('');
    setDuration('');
    setWaiting(null);
    setMessage({ tone: 'ok', text });
  };

  const submit = async () => {
    const minutes = parseMinutes(duration);
    if ((duration.trim() || waiting) && minutes === null) {
      return setMessage({ tone: 'alert', text: 'Durasi diisi dalam menit bulat, 1 sampai 1440.' });
    }
    Keyboard.dismiss();
    setBusy(true);
    setMessage(null);
    try {
      if (waiting) {
        saved((await submitActivityDuration(props.token, minutes!)).replyText);
      } else {
        const input = photo ? { image: { base64: photo.base64, mimeType: photo.mimeType } } : { description: description.trim() };
        const outcome = await logActivity(props.token, { ...input, ...(minutes !== null && { durationMinutes: minutes }) });
        if (outcome.status === 'SAVED') saved(outcome.replyText ?? 'Aktivitas tersimpan.');
        else if (outcome.status === 'NEEDS_DURATION') setWaiting(outcome.activity?.activityType ?? 'Aktivitas');
        else {
          setMessage({
            tone: 'alert',
            text:
              outcome.status === 'NOT_ACTIVITY'
                ? 'Aktivitas tidak dikenali. Gunakan foto yang lebih jelas atau tulis kegiatannya.'
                : 'Analisis aktivitas sedang tidak tersedia.',
          });
        }
      }
    } catch (e) {
      setMessage({ tone: 'alert', text: errorText(e) });
    }
    setBusy(false);
  };

  return (
    <Page title={props.title} onBack={props.onBack}>
      {waiting ? (
        <Text style={styles.heading}>{waiting}: berapa menit?</Text>
      ) : (
        <PhotoInput
          photo={photo}
          description={description}
          descriptionLabel="Atau tulis kegiatannya"
          placeholder="Contoh: jalan kaki 30 menit"
          disabled={busy}
          onPhoto={setPhoto}
          onDescription={setDescription}
        />
      )}
      <Field label={waiting ? 'Durasi' : 'Durasi (boleh dikosongkan)'} unit="menit" keyboardType="number-pad" value={duration} onChangeText={setDuration} />
      <Button
        label={waiting ? 'Simpan' : 'Kirim'}
        icon="send"
        disabled={busy || (!waiting && !photo && !description.trim())}
        onPress={() => void submit()}
      />
      {busy ? <ActivityIndicator color={brand.navy} /> : null}
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
    </Page>
  );
}
