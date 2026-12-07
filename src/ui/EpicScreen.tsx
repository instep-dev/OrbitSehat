import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AccountCard, type AccountCardProps } from './Account';
import { Button, Footer } from './components';
import { MenuRow, SettingCard } from './settingParts';
import { brand, colors } from './theme';

/**
 * Tab Epic. Belum masuk: tombol masuk dan ajakan "ingin dipantau". Sudah masuk:
 * kartu akun (status persetujuan/pengiriman), Raport singkat, fungsi lain, dan
 * Sign Out. Raport dan fungsi lain masih placeholder sampai API EpicSehat ada.
 */
export function EpicScreen(props: AccountCardProps & { onSignOut: () => void }) {
  const confirmSignOut = () =>
    Alert.alert(
      'Sign Out dari EpicSehat?',
      'Pengiriman data ke EpicSehat berhenti di ponsel ini. Data yang sudah terkirim tetap ada di EpicSehat, dan data di ponsel tidak dihapus.',
      [
        { text: 'Batal', style: 'cancel' },
        { text: 'Sign Out', style: 'destructive', onPress: props.onSignOut },
      ],
    );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Epic</Text>
      <AccountCard {...props} />

      {props.session ? (
        <>
          <SettingCard title="Raport singkat">
            <Text style={styles.placeholder}>
              Ringkasan raport kesehatan dari EpicSehat akan tampil di sini. Segera hadir.
            </Text>
          </SettingCard>
          <SettingCard title="Fungsi lain">
            <MenuRow first icon="calendar-check-outline" title="Janji temu" value="Segera hadir" disabled />
            <MenuRow icon="file-document-outline" title="Hasil pemeriksaan" value="Segera hadir" disabled />
            <MenuRow icon="chat-outline" title="Pesan dari klinik" value="Segera hadir" disabled />
          </SettingCard>
          <View style={styles.signOut}>
            <Button label="Sign Out" icon="logout" onPress={confirmSignOut} variant="outline" />
          </View>
        </>
      ) : (
        <Footer />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  title: { fontSize: 22, fontWeight: '800', color: brand.navy, marginBottom: 14 },
  placeholder: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  signOut: { marginTop: 8 },
});
