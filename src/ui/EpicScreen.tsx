import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { AccountCard, autoSyncNote, type AccountCardProps } from './Account';
import { Button, Footer, PlaceholderNote } from './components';
import { EpicPlaceholderPage } from './EpicPlaceholderPage';
import type { IconName } from './metrics';
import { badgeText } from './notificationModel';
import { MenuRow, SettingCard } from './settingParts';
import { colors } from './theme';

/**
 * Tab Epic. Belum masuk: tombol masuk dan ajakan "ingin dipantau". Sudah masuk:
 * kartu akun (status persetujuan/sinkronisasi), Pantauan EpicSehat, Wellness & Health
 * Program, fungsi lain, dan Sign Out. Semua menu masih placeholder sampai API EpicSehat ada.
 */
type MenuItem = { title: string; icon: IconName };

/** Menu yang punya layar sungguhan (bukan placeholder). */
const MESSAGES_TITLE = 'Pesan dari klinik';

const MENU: { title: string; items: MenuItem[] }[] = [
  {
    title: 'Pantauan EpicSehat',
    items: [
      { title: 'Raport Singkat', icon: 'file-chart-outline' },
      { title: 'Interaksi Medis', icon: 'stethoscope' },
      { title: 'Janji Konsul', icon: 'calendar-check-outline' },
    ],
  },
  {
    title: 'Check-in Medis',
    items: [
      { title: 'Gula Darah', icon: 'water-outline' },
      { title: 'Profil Lemak', icon: 'flask-outline' },
      { title: 'Tekanan Darah', icon: 'heart-pulse' },
      { title: 'HbA1C', icon: 'test-tube' },
      { title: 'Asam Urat', icon: 'bone' },
      { title: 'Kepatuhan Obat', icon: 'pill' },
    ],
  },
  {
    title: 'Check-in Lifestyle',
    items: [
      { title: 'Foto Makanan', icon: 'food-apple-outline' },
      { title: 'Foto Aktifitas', icon: 'camera-outline' },
    ],
  },
  {
    title: 'Wellness & Health Program',
    items: [
      { title: 'Tentang Program', icon: 'information-outline' },
      { title: 'Score Personal', icon: 'medal-outline' },
      { title: 'Leaderboard', icon: 'trophy-outline' },
    ],
  },
  {
    title: 'Fungsi lain',
    items: [
      { title: MESSAGES_TITLE, icon: 'chat-outline' },
      { title: 'Bantuan Teknis', icon: 'lifebuoy' },
    ],
  },
];

export function EpicScreen(
  props: AccountCardProps & {
    onSignOut: () => void;
    /** Pesan dari klinik yang belum dibaca; tampil di baris menunya. */
    unreadMessages: number;
    onOpenMessages: () => void;
  },
) {
  const [page, setPage] = useState<MenuItem | null>(null);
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

  if (props.session && page) {
    return <EpicPlaceholderPage title={page.title} icon={page.icon} onBack={() => setPage(null)} />;
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <AccountCard {...props} />

      {props.session ? (
        <>
          {MENU.map((group) => (
            <SettingCard key={group.title} title={group.title}>
              {group.items.map((item, index) => (
                <MenuRow
                  key={item.title}
                  first={index === 0}
                  icon={item.icon}
                  title={item.title}
                  value={item.title === MESSAGES_TITLE && props.unreadMessages > 0 ? `${badgeText(props.unreadMessages)} baru` : undefined}
                  valueColor={colors.danger}
                  onPress={() => (item.title === MESSAGES_TITLE ? props.onOpenMessages() : setPage(item))}
                />
              ))}
            </SettingCard>
          ))}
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
