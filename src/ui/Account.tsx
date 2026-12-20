import notifee from '@notifee/react-native';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { FORGOT_PASSWORD_URL, type Session, type SyncStatus } from '../api/client';
import { APP_NAME } from '../branding';
import { Button, Card, Icon, Subtitle } from './components';
import { initialsOf } from './initials';
import { pad } from './metrics';
import { brand, colors, tones } from './theme';
import { inter } from './typography';

/** Identitas akun yang terhubung: label, avatar berinisial, lalu nama pasien. */
function AccountIdentity(props: { name: string }) {
  return (
    <View style={styles.identity}>
      <Text style={styles.identityLabel}>Terhubung Akun EpicSehat</Text>
      <View style={styles.avatar} accessibilityElementsHidden>
        <Text style={styles.avatarText}>{initialsOf(props.name)}</Text>
      </View>
      <Text style={styles.identityName} numberOfLines={2}>
        {props.name}
      </Text>
    </View>
  );
}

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

/** Persetujuan pasien sebelum data pertama kali disinkronkan ke EpicSehat. */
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
        Dengan menyetujui, {APP_NAME} sinkronisasi data berikut dari perangkat Anda ke EpicSehat, untuk dilihat dokter dan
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
        Anda dapat berhenti sinkronisasi data kapan saja dengan keluar dari akun EpicSehat di aplikasi ini.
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
 * Ajakan menonaktifkan optimisasi baterai untuk Orbita, supaya layanan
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
          Nonaktifkan optimisasi baterai untuk {APP_NAME} agar sistem Android lebih sering mengizinkan pengiriman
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
}

/** Penjelasan jadwal sinkronisasi otomatis; null bila sinkronisasi belum aktif (belum setuju atau dinonaktifkan klinik). */
export function autoSyncNote(status: SyncStatus | null): string | null {
  if (!status || !status.consentGranted || !status.syncEnabled) return null;
  return `Sinkronisasi data dilakukan otomatis saat aplikasi terbuka, dan sesekali oleh sistem ponsel walau aplikasi tidak dibuka (jadwalnya mengikuti baterai ponsel, kira-kira tiap ${status.syncIntervals.fastMinutes} menit untuk detak jantung & langkah, lebih jarang untuk data lain).`;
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

  const signedIn = <AccountIdentity name={props.session.patientName} />;
  const error = props.error ? <Text style={styles.cardError}>{props.error}</Text> : null;

  if (!props.status) {
    return (
      <Card
        tone={tone}
        flat
        footer={
          <>
            <Button label="Coba lagi" onPress={props.onRetry} tone={tone} variant="outline" />

          </>
        }
      >
        {signedIn}
        {error ?? <Subtitle center>Memeriksa status akun...</Subtitle>}
      </Card>
    );
  }

  if (!props.status.consentGranted) {
    return (
      <Card
        tone={tone}
        flat
        footer={
          <>
            <Button label="Beri persetujuan" onPress={props.onConsent} tone={tone} />

          </>
        }
      >
        {signedIn}
        <Subtitle center>Data belum disinkronkan. Persetujuan Anda diperlukan sebelum data dibagikan ke klinik.</Subtitle>
        {error}
      </Card>
    );
  }

  if (!props.status.syncEnabled) {
    return (
      <Card tone={tone} flat>
        {signedIn}
        <Subtitle center>Sinkronisasi data untuk akun ini sedang dinonaktifkan. Hubungi klinik Anda.</Subtitle>
        {error}
      </Card>
    );
  }

  return (
    <Card
      tone={tone}
      flat
      footer={
        <>
          <Button
            label={props.uploading ? 'Proses sinkronisasi...' : 'Sinkronisasi sekarang'}
            icon="cloud-upload-outline"
            onPress={props.onUpload}
            tone={tone}
            variant="outline"
            disabled={props.uploading}
          />

        </>
      }
    >
      {signedIn}
      <Text style={[styles.uploadStatus, !props.lastUploadedAt && styles.uploadStatusEmpty]}>
        {props.lastUploadedAt ? `Sinkronisasi terakhir ${timeOf(props.lastUploadedAt)}` : 'Belum ada data tersinkronisasi'}
      </Text>
      {error}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  screenTitle: { fontSize: 22, letterSpacing: 0.35, fontFamily: inter.bold, color: colors.ink, marginBottom: 14 },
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
  offlineDot: { backgroundColor: colors.faint },
  deviceActions: { marginTop: 10 },
  cacheNote: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, lineHeight: 19 },
  deviceName: { fontSize: 16, letterSpacing: -0.32, fontFamily: inter.bold, color: colors.ink },
  deviceBattery: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, marginTop: 2 },
  syncStatus: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: colors.ink, marginTop: 6 },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerTitle: { fontSize: 20, letterSpacing: 0.38, fontFamily: inter.bold, color: colors.ink, marginLeft: 12 },
  lead: { fontFamily: inter.regular, fontSize: 14, letterSpacing: -0.16, color: colors.muted, lineHeight: 20, marginTop: 12, marginBottom: 8 },
  label: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: colors.ink, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: inter.regular, fontSize: 16, letterSpacing: -0.32,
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
    fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08,
  },
  action: { marginTop: 20 },
  secondary: { marginTop: 10 },
  linkWrap: { alignSelf: 'center', marginTop: 16, paddingVertical: 4 },
  link: { fontSize: 14, letterSpacing: -0.16, fontFamily: inter.bold, color: '#1c6dd0' },
  small: { fontFamily: inter.regular, fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 10, lineHeight: 17 },
  bullet: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  bulletText: { fontFamily: inter.regular, fontSize: 14, letterSpacing: -0.16, color: colors.ink, marginLeft: 8, flex: 1 },
  paragraph: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, lineHeight: 19, marginTop: 14 },
  identity: { alignItems: 'center', marginBottom: 4 },
  identityLabel: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.semibold, color: colors.muted, marginBottom: 26, textAlign: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.mint },
  avatarText: { fontSize: 20, letterSpacing: 0.38, fontFamily: inter.bold, color: brand.navy },
  identityName: { fontSize: 16, letterSpacing: -0.32, fontFamily: inter.bold, color: colors.ink, marginTop: 8, textAlign: 'center' },
  uploadStatus: { textAlign: 'center', fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: colors.ink, marginTop: 6 },
  uploadStatusEmpty: { color: colors.muted, fontFamily: inter.regular },
  cardError: { textAlign: 'center', fontFamily: inter.regular, fontSize: 12, color: colors.danger, marginTop: 6, lineHeight: 17 },
  batteryNotice: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  batteryText: { flex: 1, marginLeft: 10 },
  batteryTitle: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: tones.stress.ink },
  batteryBody: { fontFamily: inter.regular, fontSize: 12, color: tones.stress.ink, lineHeight: 17, marginTop: 2 },
  batteryAction: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: '#1c6dd0', marginTop: 8 },
});
