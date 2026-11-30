import notifee from '@notifee/react-native';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { FORGOT_PASSWORD_URL, type Session, type SyncStatus } from '../api/client';
import type { Battery } from '../domain/Battery';
import { AppVersionInfo } from './AppVersionInfo';
import { AutoMeasureCard, type AutoMeasureCardProps } from './AutoMeasureCard';
import { Button, Card, Footer, Icon, Subtitle } from './components';
import { pad } from './metrics';
import { brand, colors, tones } from './theme';

const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

function Header(props: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={props.onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kembali">
        <Icon name="arrow-left" size={26} color={colors.ink} />
      </Pressable>
      <Text style={styles.headerTitle}>{props.title}</Text>
    </View>
  );
}

/** Login Portal Pasien EpicSehat: nomor telepon dan password. */
export function LoginScreen(props: {
  busy: boolean;
  error: string | null;
  onSubmit: (phone: string, password: string) => void;
  onBack: () => void;
}) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const ready = phone.trim().length >= 8 && password.length > 0 && !props.busy;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Header title="Masuk ke EpicSehat" onBack={props.onBack} />
      <Text style={styles.lead}>
        Gunakan nomor telepon dan password Portal Pasien EpicSehat Anda. Setelah masuk, data dari perangkat dapat
        dikirim ke klinik Anda.
      </Text>

      <Text style={styles.label}>Nomor telepon</Text>
      <TextInput
        style={styles.input}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="08xxxxxxxxxx"
        placeholderTextColor={colors.faint}
        editable={!props.busy}
      />

      <Text style={styles.label}>Password</Text>
      <View style={styles.passwordRow}>
        <TextInput
          style={[styles.input, styles.passwordInput]}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="password"
          placeholder="Password Portal Pasien"
          placeholderTextColor={colors.faint}
          editable={!props.busy}
          onSubmitEditing={() => ready && props.onSubmit(phone.trim(), password)}
        />
        <Pressable
          onPress={() => setShowPassword((shown) => !shown)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
          style={styles.eye}
        >
          <Icon name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
        </Pressable>
      </View>

      {props.error ? <Text style={styles.error}>{props.error}</Text> : null}

      <View style={styles.action}>
        <Button
          label={props.busy ? 'Memeriksa...' : 'Masuk'}
          onPress={() => props.onSubmit(phone.trim(), password)}
          disabled={!ready}
        />
      </View>

      <Pressable
        onPress={() => void Linking.openURL(FORGOT_PASSWORD_URL)}
        hitSlop={10}
        accessibilityRole="link"
        style={styles.linkWrap}
      >
        <Text style={styles.link}>Lupa password?</Text>
      </Pressable>
      <Text style={styles.small}>
        Belum punya password? Minta link pembuatan password ke klinik EpicSehat tempat Anda terdaftar.
      </Text>
    </ScrollView>
  );
}

const SHARED_DATA = [
  'Langkah, jarak, dan kalori',
  'Detak jantung',
  'Oksigen darah (SpO2)',
  'Variabilitas detak jantung (HRV)',
  'Tidur dan tahap tidur',
  'Skor stres (referensi non-klinis)',
  'Perkiraan tekanan darah (referensi non-diagnosis)',
];

/** Persetujuan pasien sebelum data pertama kali dikirim ke EpicSehat. */
export function ConsentScreen(props: {
  busy: boolean;
  error: string | null;
  onAgree: () => void;
  onBack: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Header title="Persetujuan berbagi data" onBack={props.onBack} />
      <Text style={styles.lead}>
        Dengan menyetujui, OrbitSehat mengirim data berikut dari perangkat Anda ke EpicSehat, untuk dilihat dokter dan
        staf medis di klinik Anda:
      </Text>
      {SHARED_DATA.map((item) => (
        <View key={item} style={styles.bullet}>
          <Icon name="check-circle-outline" size={18} color={tones.activity.accent} />
          <Text style={styles.bulletText}>{item}</Text>
        </View>
      ))}
      <Text style={styles.paragraph}>
        Skor stres dan perkiraan tekanan darah adalah perkiraan dari perangkat. Keduanya hanya ditampilkan sebagai
        referensi dan tidak dipakai untuk diagnosis maupun perhitungan risiko kesehatan Anda.
      </Text>
      <Text style={styles.paragraph}>
        Anda dapat berhenti mengirim data kapan saja dengan keluar dari akun EpicSehat di aplikasi ini.
      </Text>

      {props.error ? <Text style={styles.error}>{props.error}</Text> : null}

      <View style={styles.action}>
        <Button label={props.busy ? 'Menyimpan...' : 'Saya setuju'} onPress={props.onAgree} disabled={props.busy} />
      </View>
      <View style={styles.secondary}>
        <Button label="Nanti saja" onPress={props.onBack} tone={tones.neutral} variant="outline" disabled={props.busy} />
      </View>
    </ScrollView>
  );
}

/**
 * Ajakan menonaktifkan optimisasi baterai untuk OrbitSehat, supaya layanan
 * sinkron latar belakang tidak dihentikan paksa sistem (umum terjadi di
 * Android buatan Xiaomi/Oppo/Vivo/Samsung dkk.). Hanya tampil di Android dan
 * hanya ketika optimisasi memang masih aktif untuk aplikasi ini.
 */
export function BatteryOptimizationNotice() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cancelled = false;
    void notifee
      .isBatteryOptimizationEnabled()
      .then((value) => {
        if (!cancelled) setEnabled(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!enabled) return null;
  return (
    <View style={styles.batteryNotice}>
      <Icon name="battery-alert-variant-outline" size={20} color={tones.stress.ink} />
      <View style={styles.batteryText}>
        <Text style={styles.batteryTitle}>Sinkron latar belakang bisa jadi jarang</Text>
        <Text style={styles.batteryBody}>
          Nonaktifkan optimisasi baterai untuk OrbitSehat agar sistem Android lebih sering mengizinkan pengiriman
          data ke EpicSehat saat aplikasi tidak dibuka.
        </Text>
        <Pressable onPress={() => void notifee.openBatteryOptimizationSettings()} hitSlop={8}>
          <Text style={styles.batteryAction}>Buka pengaturan baterai</Text>
        </Pressable>
      </View>
    </View>
  );
}

export interface AccountCardProps {
  /** false selama sesi tersimpan masih dibaca saat aplikasi baru dibuka. */
  ready: boolean;
  session: Session | null;
  status: SyncStatus | null;
  uploading: boolean;
  lastUploadedAt: Date | null;
  error: string | null;
  onLogin: () => void;
  onConsent: () => void;
  onRetry: () => void;
  onUpload: () => void;
  onLogout: () => void;
}

/** Kartu beranda: keadaan sambungan ke EpicSehat dan aksi berikutnya. */
export function AccountCard(props: AccountCardProps) {
  if (!props.ready) return null;
  const tone = tones.spo2;

  if (!props.session) {
    return (
      <Card
        tone={tone}
        title="EpicSehat" flat
        icon="cloud-upload-outline"
        footer={
          <Button
            label="Masuk ke EpicSehat"
            icon="login"
            onPress={props.onLogin}
            tone={{ ...tone, accent: brand.mint }}
            textColor={brand.navy}
          />
        }
      >
        <Subtitle>Masuk dengan akun Portal Pasien agar data Anda dapat dipantau tim medis.</Subtitle>
      </Card>
    );
  }

  const logout = (
    <Pressable onPress={props.onLogout} hitSlop={10} accessibilityRole="button" style={styles.logout}>
      <Text style={styles.logoutText}>Keluar dari akun</Text>
    </Pressable>
  );
  const signedIn = <Text style={styles.signedIn}>Masuk sebagai {props.session.patientName}</Text>;
  const error = props.error ? <Text style={styles.cardError}>{props.error}</Text> : null;

  if (!props.status) {
    return (
      <Card
        tone={tone}
        title="EpicSehat" flat
        icon="cloud-upload-outline"
        footer={
          <>
            <Button label="Coba lagi" onPress={props.onRetry} tone={tone} variant="outline" />
            {logout}
          </>
        }
      >
        {signedIn}
        {error ?? <Subtitle>Memeriksa status akun...</Subtitle>}
      </Card>
    );
  }

  if (!props.status.consentGranted) {
    return (
      <Card
        tone={tone}
        title="EpicSehat" flat
        icon="cloud-upload-outline"
        footer={
          <>
            <Button label="Beri persetujuan" onPress={props.onConsent} tone={tone} />
            {logout}
          </>
        }
      >
        {signedIn}
        <Subtitle>Data belum dikirim. Persetujuan Anda diperlukan sebelum data dibagikan ke klinik.</Subtitle>
        {error}
      </Card>
    );
  }

  if (!props.status.syncEnabled) {
    return (
      <Card tone={tone} title="EpicSehat" flat icon="cloud-upload-outline" footer={logout}>
        {signedIn}
        <Subtitle>Pengiriman data untuk akun ini sedang dinonaktifkan. Hubungi klinik Anda.</Subtitle>
        {error}
      </Card>
    );
  }

  return (
    <Card
      tone={tone}
      title="EpicSehat" flat
      icon="cloud-check-outline"
      footer={
        <>
          <Button
            label={props.uploading ? 'Mengirim...' : 'Kirim sekarang'}
            icon="cloud-upload-outline"
            onPress={props.onUpload}
            tone={tone}
            variant="outline"
            disabled={props.uploading}
          />
          {logout}
        </>
      }
    >
      {signedIn}
      <Text style={styles.uploadStatus}>
        {props.lastUploadedAt ? `Terkirim terakhir ${timeOf(props.lastUploadedAt)}` : 'Belum ada data terkirim'}
      </Text>
      <Subtitle>
        Dikirim otomatis selagi aplikasi terbuka, dan sesekali oleh sistem Android walau aplikasi tidak dibuka
        (jadwalnya mengikuti baterai ponsel, kira-kira tiap {props.status.syncIntervals.fastMinutes} menit untuk
        detak jantung & langkah, lebih jarang untuk data lain).
      </Subtitle>
      {error}
    </Card>
  );
}

export interface AccountScreenProps extends AccountCardProps {
  deviceName: string;
  battery: Battery | null;
  /** Dipindahkan dari hero card Beranda, lihat Dashboard.tsx. */
  syncing: boolean;
  lastSyncedAt: Date | null;
  /** Ajakan menonaktifkan optimisasi baterai, lihat BatteryOptimizationNotice. */
  batteryNotice?: ReactNode;
  /** Saklar pengukuran otomatis di perangkat - hanya untuk band yang mendukungnya (AirFit Pro); tanpa ini kartunya tidak tampil. */
  autoMeasure?: AutoMeasureCardProps;
  onDisconnect: () => void;
}

/** Tab "Akun": perangkat tersambung (mode, baterai, status sinkron) dan status EpicSehat. */
export function AccountScreen(props: AccountScreenProps) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.screenTitle}>Akun & Perangkat</Text>

      <View style={styles.deviceCard}>
        <Text style={styles.label}>Perangkat tersambung</Text>
        <View style={styles.deviceNameRow}>
          <View style={styles.onlineDot} />
          <Text style={styles.deviceName}>{props.deviceName}</Text>
        </View>
        <Text style={styles.deviceBattery}>
          Baterai {props.battery ? `${props.battery.percent}%${props.battery.charging ? ' (mengisi)' : ''}` : '...'}
        </Text>
        <Text style={styles.syncStatus}>
          {props.syncing
            ? 'Menyinkronkan data dari perangkat...'
            : props.lastSyncedAt
              ? `Sinkron terakhir ${timeOf(props.lastSyncedAt)}`
              : 'Belum disinkronkan'}
        </Text>
        <Button label="Putuskan perangkat" onPress={props.onDisconnect} tone={tones.neutral} variant="outline" />
      </View>

      {props.batteryNotice}
      {props.autoMeasure ? <AutoMeasureCard {...props.autoMeasure} /> : null}
      <AccountCard {...props} />
      <Footer />
      <AppVersionInfo />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  screenTitle: { fontSize: 22, fontWeight: '800', color: colors.ink, marginBottom: 14 },
  deviceCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 18,
    marginTop: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  deviceNameRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#1f9d55', marginRight: 6 },
  deviceName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  deviceBattery: { fontSize: 13, color: colors.muted, marginTop: 2 },
  syncStatus: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 6 },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, marginLeft: 12 },
  lead: { fontSize: 14, color: colors.muted, lineHeight: 20, marginTop: 12, marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
  },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 48 },
  eye: { position: 'absolute', right: 14 },
  error: {
    backgroundColor: colors.dangerSurface,
    color: colors.danger,
    padding: 12,
    borderRadius: 12,
    marginTop: 14,
    fontSize: 13,
  },
  action: { marginTop: 20 },
  secondary: { marginTop: 10 },
  linkWrap: { alignSelf: 'center', marginTop: 16, paddingVertical: 4 },
  link: { fontSize: 14, fontWeight: '700', color: '#1c6dd0' },
  small: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 10, lineHeight: 17 },
  bullet: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  bulletText: { fontSize: 14, color: colors.ink, marginLeft: 8, flex: 1 },
  paragraph: { fontSize: 13, color: colors.muted, lineHeight: 19, marginTop: 14 },
  signedIn: { fontSize: 15, fontWeight: '700', color: colors.ink },
  uploadStatus: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 6 },
  cardError: { fontSize: 12, color: colors.danger, marginTop: 6, lineHeight: 17 },
  logout: { alignSelf: 'center', marginTop: 10, paddingVertical: 4 },
  logoutText: { fontSize: 12, color: colors.muted, textDecorationLine: 'underline' },
  batteryNotice: {
    flexDirection: 'row',
    backgroundColor: tones.stress.track,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  batteryText: { flex: 1, marginLeft: 10 },
  batteryTitle: { fontSize: 13, fontWeight: '700', color: tones.stress.ink },
  batteryBody: { fontSize: 12, color: tones.stress.ink, lineHeight: 17, marginTop: 2 },
  batteryAction: { fontSize: 13, fontWeight: '700', color: '#1c6dd0', marginTop: 8 },
});
