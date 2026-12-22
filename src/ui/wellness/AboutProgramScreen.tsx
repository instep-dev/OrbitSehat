import { useCallback, useState } from 'react';
import { Alert, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';

import { getProgram, joinProgram, leaveProgram, saveNickname, type Participation } from '../../api/wellness';
import { errorText, Field, Notice, Page, styles } from '../checkin/parts';
import { Button, Icon } from '../components';
import { brand } from '../theme';
import { Loaded, useLoad } from './useLoad';
import { formatDay, STATUS_LABEL } from './wellnessModel';

/** Tentang Program: info program, persetujuan untuk ikut, nickname, dan keluar. */
export function AboutProgramScreen(props: { token: string; onBack: () => void }) {
  const state = useLoad(useCallback(() => getProgram(props.token), [props.token]));
  return (
    <Page title="Tentang Program" onBack={props.onBack}>
      <Loaded state={state}>
        {(participation) =>
          participation ? (
            <Program token={props.token} participation={participation} reload={state.reload} />
          ) : (
            <Notice tone="info" text="Anda belum diundang ke program wellness. Undangan dikirim oleh klinik." />
          )
        }
      </Loaded>
    </Page>
  );
}

function Program(props: { token: string; participation: Participation; reload: () => Promise<void> }) {
  const { participation: p, token } = props;
  const [agreed, setAgreed] = useState(false);
  const [nickname, setNickname] = useState(p.nickname ?? '');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, success: string) => {
    Keyboard.dismiss();
    setBusy(true);
    setFailure(null);
    try {
      await action();
      Alert.alert(success);
      await props.reload();
    } catch (e) {
      setFailure(errorText(e));
    }
    setBusy(false);
  };

  const confirmLeave = () =>
    Alert.alert('Keluar dari program?', 'Anda tidak akan tampil di leaderboard dan tidak bisa bergabung kembali.', [
      { text: 'Batal', style: 'cancel' },
      { text: 'Keluar', style: 'destructive', onPress: () => void run(() => leaveProgram(token), 'Anda telah keluar dari program.') },
    ]);

  const rows = [
    ['Penyelenggara', p.program.sponsorName],
    ['Periode', `${formatDay(p.program.startDate)} - ${formatDay(p.program.endDate)}`],
    ['Status', STATUS_LABEL[p.program.status] ?? p.program.status],
    ['Tim', p.teamName],
  ];

  return (
    <>
      <Text style={styles.heading}>{p.program.name}</Text>
      <View style={styles.notice}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
      </View>

      {p.status === 'WITHDRAWN' ? <Notice tone="info" text="Anda sudah keluar dari program ini." /> : null}
      {p.status === 'DISQUALIFIED' ? (
        <Notice tone="alert" text="Keikutsertaan Anda dibatalkan. Hubungi klinik untuk penjelasan." />
      ) : null}

      {p.status === 'INVITED' ? (
        <>
          <Text style={styles.heading}>Persetujuan ({p.consent.version})</Text>
          {p.consent.points.map((point) => (
            <Text key={point} style={styles.noticeText}>
              • {point}
            </Text>
          ))}
          <Text style={styles.hint}>Ikut program bersifat sukarela dan bisa ditarik kapan saja. Layanan kesehatan Anda tetap berjalan.</Text>
          <Pressable
            onPress={() => setAgreed(!agreed)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            style={local.checkRow}
          >
            <Icon name={agreed ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={brand.navy} />
            <Text style={local.checkText}>Saya membaca dan menyetujui poin di atas.</Text>
          </Pressable>
          <Button
            label="Ikut Program"
            icon="check"
            disabled={!agreed || busy}
            onPress={() => void run(() => joinProgram(token), 'Selamat, Anda resmi ikut program!')}
          />
        </>
      ) : null}

      {p.status === 'INVITED' || p.status === 'ACTIVE' ? (
        <>
          <Field label="Nickname" placeholder="3-20 karakter" maxLength={20} value={nickname} onChangeText={setNickname} />
          <Text style={styles.hint}>
            Nama yang tampil di leaderboard, saat ini {p.displayName}. Jangan memakai nama asli bila tidak ingin dikenali.
            Kosongkan untuk memakai alias otomatis.
          </Text>
          <Button
            label="Simpan nickname"
            variant="outline"
            disabled={busy}
            onPress={() => void run(() => saveNickname(token, nickname), 'Nickname disimpan.')}
          />
        </>
      ) : null}

      {failure ? <Notice tone="alert" text={failure} /> : null}

      {p.status === 'ACTIVE' ? (
        <Button label="Keluar dari program" icon="logout" variant="outline" disabled={busy} onPress={confirmLeave} />
      ) : null}
    </>
  );
}

const local = StyleSheet.create({
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  checkText: { ...styles.noticeText, flex: 1 },
});
