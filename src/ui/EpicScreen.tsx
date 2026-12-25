import { useEffect, useState } from 'react';
import { Alert, BackHandler, ScrollView, StyleSheet, View } from 'react-native';

import { AccountCard, autoSyncNote, type AccountCardProps } from './Account';
import { CheckinPage, isCheckinPage } from './checkin/CheckinPage';
import { Button, Footer, PlaceholderNote } from './components';
import { EpicPlaceholderPage } from './EpicPlaceholderPage';
import { isMedicalPage, MedicalPage } from './medical/MedicalPage';
import type { IconName } from './metrics';
import { badgeText } from './notificationModel';
import { isWellnessPage, WellnessPage } from './wellness/WellnessPage';
import { MenuRow, SettingCard } from './settingParts';
import { SupportScreen } from './support/SupportScreen';
import { colors, tones } from './theme';

/**
 * Tab Epic. Belum masuk: tombol masuk dan ajakan "ingin dipantau". Sudah masuk:
 * kartu akun (status persetujuan/sinkronisasi), Pantauan EpicSehat, Wellness & Health
 * Program, fungsi lain, dan Sign Out. Raport, Interaksi Medis, Check-in, Wellness, dan Bantuan Teknis sudah terhubung ke EpicSehat; sisanya masih placeholder.
 */
type MenuItem = { title: string; icon: IconName };

/** Menu yang punya layar sungguhan (bukan placeholder). */
const MESSAGES_TITLE = 'Pesan dari klinik';
const SUPPORT_TITLE = 'Bantuan Teknis';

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
      { title: 'Asam Urat', icon: 'molecule' },
      { title: 'Berat Badan', icon: 'scale-bathroom' },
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
      { title: SUPPORT_TITLE, icon: 'lifebuoy' },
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
  // Tombol kembali Android menutup submenu dulu, baru berpindah tab.
  useEffect(() => {
    if (!page) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage(null);
      return true;
    });
    return () => subscription.remove();
  }, [page]);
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

  if (props.session && page && isCheckinPage(page.title)) {
    return <CheckinPage title={page.title} token={props.session.accessToken} onBack={() => setPage(null)} />;
  }

  if (props.session && page && isWellnessPage(page.title)) {
    return <WellnessPage title={page.title} token={props.session.accessToken} onBack={() => setPage(null)} />;
  }

  if (props.session && page && isMedicalPage(page.title)) {
    return <MedicalPage title={page.title} token={props.session.accessToken} onBack={() => setPage(null)} />;
  }

  if (props.session && page?.title === SUPPORT_TITLE) {
    return <SupportScreen token={props.session.accessToken} onBack={() => setPage(null)} />;
  }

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
            <Button label="Sign Out" icon="logout" onPress={confirmSignOut} tone={{ ...tones.neutral, accent: colors.disconnect }} variant="outline" textColor={colors.disconnect} compact minWidth={220} />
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
