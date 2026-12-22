import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Text } from 'react-native';

import { getPendingFollowUp, submitComplaint } from '../../api/medical';
import { errorText, Field, Notice, styles } from '../checkin/parts';
import { Button } from '../components';
import { brand } from '../theme';
import { clockText, plainReply } from './medicalModel';
import { MAX_SECONDS, useVoiceRecorder } from './useVoiceRecorder';

/** Kirim keluhan lewat tulisan atau pesan suara; server boleh bertanya balik sebelum mencatatnya. */
export function ComplaintForm(props: { token: string; onSent: () => void }) {
  const voice = useVoiceRecorder();
  const [text, setText] = useState('');
  const [question, setQuestion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'alert'; text: string } | null>(null);

  // Pertanyaan lanjutan yang belum dijawab (bisa berasal dari chat WhatsApp).
  useEffect(() => {
    let current = true;
    getPendingFollowUp(props.token)
      .then((followUp) => current && followUp && setQuestion(followUp.question))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [props.token]);

  const guard = async (task: () => Promise<void>) => {
    setMessage(null);
    try {
      await task();
    } catch (e) {
      setMessage({ tone: 'alert', text: errorText(e) });
    }
  };

  const send = () =>
    guard(async () => {
      Keyboard.dismiss();
      setBusy(true);
      try {
        const reply = await submitComplaint(props.token, voice.recording ? { audio: voice.recording } : { text: text.trim() });
        const replyText = plainReply(reply.replyText);
        // Rekaman ditolak (tidak jelas/terlalu panjang): tidak ada yang tercatat.
        if (reply.status === 'REJECTED') {
          voice.discard();
          setMessage({ tone: 'alert', text: replyText });
          return;
        }
        voice.discard();
        setText('');
        const waiting = reply.status === 'NEEDS_ANSWER';
        setQuestion(waiting ? replyText : null);
        if (!waiting) setMessage({ tone: 'ok', text: replyText });
        props.onSent();
      } finally {
        setBusy(false);
      }
    });

  return (
    <>
      <Text style={styles.heading}>{question ? 'Jawab pertanyaan berikut' : 'Sampaikan keluhan'}</Text>
      {question ? <Notice tone="info" text={plainReply(question)} /> : null}

      {voice.active ? (
        <>
          <Notice tone="alert" text={`Merekam… ${clockText(voice.seconds)} / ${clockText(MAX_SECONDS)}`} />
          <Button label="Selesai merekam" icon="stop" onPress={() => void guard(voice.stop)} />
        </>
      ) : voice.recording ? (
        <>
          <Notice tone="ok" text={`Pesan suara siap dikirim (${clockText(voice.recording.durationSeconds)}).`} />
          <Button label="Kirim pesan suara" icon="send" disabled={busy} onPress={() => void send()} />
          <Button label="Hapus rekaman" icon="close" variant="outline" disabled={busy} onPress={voice.discard} />
        </>
      ) : (
        <>
          <Field
            label={question ? 'Jawaban' : 'Keluhan'}
            placeholder="Contoh: sejak pagi pusing dan mual"
            multiline
            maxLength={2000}
            editable={!busy}
            value={text}
            onChangeText={setText}
          />
          <Button label="Kirim" icon="send" disabled={busy || !text.trim()} onPress={() => void send()} />
          <Button label="Rekam pesan suara" icon="microphone" variant="outline" disabled={busy} onPress={() => void guard(voice.start)} />
        </>
      )}

      {busy ? <ActivityIndicator color={brand.navy} /> : null}
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
      <Text style={styles.hint}>Dalam keadaan darurat, segera hubungi klinik atau datang ke IGD terdekat.</Text>
    </>
  );
}
