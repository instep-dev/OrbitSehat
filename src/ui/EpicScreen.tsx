import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { AccountCard, autoSyncNote, type AccountCardProps } from './Account';
import { Button, Footer, PlaceholderNote } from './components';
import { MenuRow, SettingCard } from './settingParts';

/**
 * Tab Epic. Belum masuk: tombol masuk dan ajakan "ingin dipantau". Sudah masuk:
 * kartu akun (status persetujuan/sinkronisasi), Pantauan EpicSehat, Wellness & Health
 * Program, fungsi lain, dan Sign Out. Semua menu masih placeholder sampai API EpicSehat ada.
 */
export function EpicScreen(props: AccountCardProps & { onSignOut: () => void }) {
  const confirmSignOut = () =>
    Alert.alert(
      'Sign Out dari EpicSehat?',
      'Sinkronisasi data ke EpicSehat berhenti di ponsel ini. Data yang sudah tersinkronisasi tetap ada di EpicSehat, dan data di ponsel tidak dihapus.',
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Sign Out', style: 'destructive', onPress: props.onSignOut },
      ],
    );

  const syncNote = autoSyncNote(props.status);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <AccountCard {...props} />

      {props.session ? (
        <>
          <SettingCard title="Pantauan EpicSehat">
            <MenuRow first icon="file-chart-outline" title="Raport Singkat" value="Segera hadir" disabled />
            <MenuRow icon="stethoscope" title="Interaksi Medis" value="Segera hadir" disabled />
            <MenuRow icon="calendar-check-outline" title="Janji temu" value="Segera hadir" disabled />
          </SettingCard>
          <SettingCard title="Wellness & Health Program">
            <MenuRow first icon="information-outline" title="Tentang Program" value="Segera hadir" disabled />
            <MenuRow icon="medal-outline" title="Score Personal" value="Segera hadir" disabled />
            <MenuRow icon="trophy-outline" title="Leaderboard" value="Segera hadir" disabled />
          </SettingCard>
          <SettingCard title="Fungsi lain">
            <MenuRow first icon="chat-outline" title="Pesan dari klinik" value="Segera hadir" disabled />
            <MenuRow icon="lifebuoy" title="Bantuan Teknis" value="Segera hadir" disabled />
          </SettingCard>
          <View style={styles.signOut}>
            <Button label="Sign Out" icon="logout" onPress={confirmSignOut} variant="outline" />
          </View>
          {syncNote ? <PlaceholderNote text={syncNote} /> : null}
        </>
      ) : (
        <Footer />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  signOut: { marginTop: 8 },
});
