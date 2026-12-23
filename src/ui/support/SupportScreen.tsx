import * as Application from 'expo-application';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../api/client';
import {
  createSupportTicket,
  getSupportTicket,
  getSupportTickets,
  replySupportTicket,
  type SupportCategory,
} from '../../api/support';
import { errorText, Field, Notice, Page, styles as shared } from '../checkin/parts';
import { Button } from '../components';
import { formatNotificationTime } from '../notificationModel';
import { brand, colors } from '../theme';
import { inter } from '../typography';
import { Loaded, useLoad } from '../wellness/useLoad';
import { canReply, canSubmit, CATEGORY_OPTIONS, categoryLabel, statusLabel } from './supportModel';

type SupportView = { name: 'list' } | { name: 'new' } | { name: 'thread'; id: string };

// Server EpicSehat yang belum diperbarui belum punya endpoint ini.
const orUnavailable = async <T,>(task: Promise<T>): Promise<T> => {
  try {
    return await task;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new Error('Bantuan Teknis belum tersedia di server klinik.');
    throw e;
  }
};

const deviceInfo = () => {
  const model = Platform.OS === 'android' ? (Platform.constants as { Model?: string }).Model : undefined;
  return [`${Platform.OS === 'android' ? 'Android' : 'iOS'} ${Platform.Version}`, model].filter(Boolean).join(' · ').slice(0, 120);
};

/** "Bantuan Teknis": daftar laporan pasien, form laporan baru, dan utas balasan klinik. */
export function SupportScreen(props: { token: string; onBack: () => void }) {
  const [view, setView] = useState<SupportView>({ name: 'list' });
  const toList = useCallback(() => setView({ name: 'list' }), []);

  // Tombol kembali Android: dari form/utas kembali ke daftar, baru keluar dari menu.
  useEffect(() => {
    if (view.name === 'list') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      toList();
      return true;
    });
    return () => subscription.remove();
  }, [view.name, toList]);

  if (view.name === 'new') {
    return <NewTicket token={props.token} onBack={toList} onCreated={(id) => setView({ name: 'thread', id })} />;
  }
  if (view.name === 'thread') return <Thread token={props.token} id={view.id} onBack={toList} />;
  return <TicketList token={props.token} onBack={props.onBack} onNew={() => setView({ name: 'new' })} onOpen={(id) => setView({ name: 'thread', id })} />;
}

function TicketList(props: { token: string; onBack: () => void; onNew: () => void; onOpen: (id: string) => void }) {
  const tickets = useLoad(useCallback(() => orUnavailable(getSupportTickets(props.token)), [props.token]));

  return (
    <Page title="Bantuan Teknis" onBack={props.onBack}>
      <Text style={shared.hint}>
        Laporkan kendala aplikasi atau smart band/ring, keluhan layanan, dan saran. Untuk keluhan kesehatan gunakan menu Interaksi Medis.
      </Text>
      <Button label="Buat laporan baru" icon="message-plus-outline" onPress={props.onNew} />
      <Text style={shared.heading}>Laporan Anda</Text>
      <Loaded state={tickets}>
        {(items) =>
          items.length === 0 ? (
            <Text style={shared.hint}>Belum ada laporan.</Text>
          ) : (
            items.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => props.onOpen(t.id)}
                accessibilityRole="button"
                style={({ pressed }) => [shared.notice, t.unread && shared.ok, pressed && styles.pressed]}
              >
                <Text style={shared.hint}>
                  #{t.number} · {categoryLabel(t.category)} · {formatNotificationTime(t.lastMessageAt)}
                </Text>
                <Text style={styles.subject}>{t.subject}</Text>
                <Text style={[shared.hint, styles.status]}>{t.unread ? 'Ada balasan baru' : statusLabel(t.status)}</Text>
              </Pressable>
            ))
          )
        }
      </Loaded>
    </Page>
  );
}

function NewTicket(props: { token: string; onBack: () => void; onCreated: (id: string) => void }) {
  const [category, setCategory] = useState<SupportCategory>('BUG');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const ticket = await orUnavailable(
        createSupportTicket(props.token, {
          category,
          subject: subject.trim(),
          message: message.trim(),
          appVersion: `${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`.slice(0, 32),
          deviceInfo: deviceInfo(),
        }),
      );
      props.onCreated(ticket.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Page title="Laporan baru" onBack={props.onBack}>
      <Text style={shared.label}>Jenis laporan</Text>
      <View style={styles.chips}>
        {CATEGORY_OPTIONS.map((c) => (
          <Pressable
            key={c.key}
            onPress={() => setCategory(c.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: category === c.key }}
            style={[styles.chip, category === c.key && styles.chipActive]}
          >
            <Text style={[styles.chipText, category === c.key && styles.chipTextActive]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
      <Field style={styles.input} label="Judul" placeholder="Contoh: gelang tidak tersambung" maxLength={120} editable={!busy} value={subject} onChangeText={setSubject} />
      <Field
        style={styles.input}
        label="Ceritakan masalahnya"
        placeholder="Apa yang terjadi dan kapan?"
        multiline
        maxLength={4000}
        editable={!busy}
        value={message}
        onChangeText={setMessage}
      />
      <Text style={[shared.hint, styles.meta]}>Versi aplikasi dan tipe ponsel ikut dikirim untuk membantu penelusuran.</Text>
      <Button label="Kirim laporan" icon="send" disabled={busy || !canSubmit(subject, message)} onPress={() => void send()} />
      {busy ? <ActivityIndicator color={brand.navy} /> : null}
      {error ? <Notice tone="alert" text={error} /> : null}
    </Page>
  );
}

function Thread(props: { token: string; id: string; onBack: () => void }) {
  const thread = useLoad(useCallback(() => getSupportTicket(props.token, props.id), [props.token, props.id]));
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      await replySupportTicket(props.token, props.id, reply.trim());
      setReply('');
      await thread.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Detail laporan" onBack={props.onBack}>
      <Loaded state={thread}>
        {(ticket) => (
          <>
            <Text style={shared.heading}>{ticket.subject}</Text>
            <Text style={shared.hint}>
              #{ticket.number} · {categoryLabel(ticket.category)} · {statusLabel(ticket.status)}
            </Text>
            {ticket.messages.map((m) => (
              <View key={m.id} style={[shared.notice, m.fromMe ? styles.mine : shared.ok]}>
                <Text style={shared.hint}>
                  {m.fromMe ? 'Anda' : 'Tim klinik'} · {formatNotificationTime(m.createdAt)}
                </Text>
                <Text style={shared.noticeText}>{m.body}</Text>
              </View>
            ))}
            {canReply(ticket.status) ? (
              <>
                <Field style={styles.input} label="Balasan" multiline maxLength={4000} editable={!busy} value={reply} onChangeText={setReply} />
                <Button label="Kirim balasan" icon="send" disabled={busy || !reply.trim()} onPress={() => void send()} />
              </>
            ) : (
              <Notice tone="info" text="Laporan ini sudah ditutup. Buat laporan baru bila masih ada kendala." />
            )}
          </>
        )}
      </Loaded>
      <Button label="Muat ulang" icon="refresh" variant="outline" disabled={thread.loading} onPress={() => void thread.reload()} />
      {error ? <Notice tone="alert" text={error} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  subject: { fontFamily: inter.semibold, fontSize: 15, color: colors.ink, marginVertical: 2 },
  mine: { marginLeft: 24 },
  input: { fontSize: 14 },
  meta: { fontSize: 11, lineHeight: 15 },
  status: { color: brand.navy, fontStyle: 'italic' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 4, backgroundColor: colors.surface },
  // Versi lebih muda dari brand.mint.
  chipActive: { backgroundColor: '#C8FCE9', borderColor: brand.mint },
  chipText: { fontFamily: inter.semibold, fontSize: 13, color: colors.ink },
  chipTextActive: { color: brand.navy },
});
