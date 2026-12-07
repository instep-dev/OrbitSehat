import { useState, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { BandType } from '../bands/types';
import type { RemoteConfig } from '../config/remoteConfig';
import type { Battery } from '../domain/Battery';
import { DEFAULT_GOALS, type Goals } from '../domain/goalsRules';
import { defaultStepLengthCm, type Gender, type UserProfile } from '../domain/profileRules';
import type { PermissionState, PermissionStatuses } from '../permissions';
import { Button, Icon } from './components';
import { ChoiceDialog, NumberFieldsDialog } from './SettingEditors';
import { MenuRow, SettingCard } from './settingParts';
import {
  DEFAULT_STEP_LEVEL_TEXTS,
  batteryIconName,
  formatProfileValue,
  formatSleepGoal,
  formatStepLevels,
  parseProfileField,
  parseSleepHours,
  parseStepLevels,
  type ProfileFieldKey,
} from './settingsModel';
import { SCORE_COLORS } from './scores';
import { brand, colors, tones } from './theme';

type Editing = null | 'gender' | ProfileFieldKey | 'stepLevels' | 'sleep';

const PROFILE_FIELDS: { key: ProfileFieldKey; title: string; label: string; icon: Parameters<typeof MenuRow>[0]['icon'] }[] = [
  { key: 'birthYear', title: 'Ubah tahun lahir', label: 'Tahun lahir', icon: 'cake-variant-outline' },
  { key: 'weightKg', title: 'Ubah berat badan', label: 'Berat badan (kg)', icon: 'scale-bathroom' },
  { key: 'heightCm', title: 'Ubah tinggi badan', label: 'Tinggi badan (cm)', icon: 'human-male-height' },
  { key: 'stepLengthCm', title: 'Ubah estimasi panjang langkah', label: 'Panjang langkah (cm)', icon: 'shoe-print' },
];

const mintTone = { ...tones.neutral, accent: brand.mint };
const timeOf = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const toText = (value: number | null) => (value === null ? '' : String(value).replace('.', ','));

function permissionText(state: PermissionState): { value: string; color?: string } {
  if (state === 'granted') return { value: 'Diizinkan', color: SCORE_COLORS.good };
  if (state === 'denied') return { value: 'Ditolak', color: SCORE_COLORS.attention };
  return { value: 'Buka pengaturan' };
}

export interface SettingScreenProps {
  // Perangkat
  connected: boolean;
  deviceName: string;
  /** Alamat perangkat: MAC di Android, ID acak di iOS. */
  deviceId: string | null;
  bandType: BandType | null;
  battery: Battery | null;
  syncing: boolean;
  lastSyncedAt: Date | null;
  onReconnect: () => void;
  onPair: () => void;
  onDisconnect: () => void;
  // Profil dan target
  profile: UserProfile;
  goals: Goals;
  onUpdateProfile: (changes: Partial<UserProfile>) => void;
  onUpdateGoals: (changes: Partial<Goals>) => void;
  // Health Monitor
  /** Keterangan di baris Pengukuran Otomatis, mis. "Tidak didukung perangkat ini". */
  healthMonitorNote?: string;
  onOpenHealthMonitor: () => void;
  // Sistem
  permissions: PermissionStatuses;
  onClearCache: () => void;
  remote: RemoteConfig;
  onOpenHelp: () => void;
  onSendFeedback: () => void;
  onOpenAbout: () => void;
  /** Ajakan menonaktifkan optimisasi baterai, lihat BatteryOptimizationNotice. */
  batteryNotice?: ReactNode;
}

/** Tab "Setting": kartu Device, Profil, Goals, Health Monitor, System, dan Info & Catatan. */
export function SettingScreen(props: SettingScreenProps) {
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);
  const { profile, goals } = props;
  const notifications = permissionText(props.permissions.notifications);
  const nearby = permissionText(props.permissions.nearby);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.screenTitle}>Setting</Text>

      <DeviceCard {...props} />
      {props.batteryNotice}

      <SettingCard title="Profil">
        <MenuRow
          first
          icon="gender-male-female"
          title="Ubah jenis kelamin"
          value={formatProfileValue(profile, 'gender')}
          onPress={() => setEditing('gender')}
        />
        {PROFILE_FIELDS.map((field) => (
          <MenuRow
            key={field.key}
            icon={field.icon}
            title={field.title}
            value={formatProfileValue(profile, field.key)}
            onPress={() => setEditing(field.key)}
          />
        ))}
      </SettingCard>

      <SettingCard title="Goals">
        <MenuRow
          first
          icon="flag-checkered"
          title="Target langkah harian"
          value={formatStepLevels(goals)}
          onPress={() => setEditing('stepLevels')}
        />
        <MenuRow icon="sleep" title="Target tidur" value={formatSleepGoal(goals)} onPress={() => setEditing('sleep')} />
      </SettingCard>

      <SettingCard title="Health Monitor">
        <MenuRow
          first
          icon="timer-cog-outline"
          title="Pengukuran Otomatis"
          value={props.healthMonitorNote}
          onPress={props.onOpenHealthMonitor}
        />
      </SettingCard>

      <SettingCard title="System">
        <MenuRow first icon="delete-outline" title="Hapus cache" onPress={props.onClearCache} />
        <MenuRow
          icon="bell-outline"
          title="Izin Notifikasi"
          value={notifications.value}
          valueColor={notifications.color}
          onPress={() => void Linking.openSettings()}
        />
        <MenuRow
          icon="bluetooth"
          title="Izin Perangkat di sekitar"
          value={nearby.value}
          valueColor={nearby.color}
          onPress={() => void Linking.openSettings()}
        />
        <MenuRow
          icon="help-circle-outline"
          title="Bantuan"
          value={props.remote.helpUrl ? undefined : 'Belum tersedia'}
          disabled={!props.remote.helpUrl}
          onPress={props.onOpenHelp}
        />
        <MenuRow
          icon="email-outline"
          title="Ulasan"
          value={props.remote.feedbackEmail ? undefined : 'Belum tersedia'}
          disabled={!props.remote.feedbackEmail}
          onPress={props.onSendFeedback}
        />
        <MenuRow icon="information-outline" title="Tentang Orbita" onPress={props.onOpenAbout} />
      </SettingCard>

      <SettingCard title="Info & Catatan">
        {props.remote.notes.length === 0 ? (
          <Text style={styles.notePlaceholder}>Belum ada info atau catatan.</Text>
        ) : (
          props.remote.notes.map((note, index) => (
            <Text key={index} style={styles.note}>
              {note}
            </Text>
          ))
        )}
        <View style={styles.noteSpacer} />
      </SettingCard>

      {editing === 'gender' ? (
        <ChoiceDialog<Gender>
          title="Jenis kelamin"
          options={[
            { value: 'male', label: 'Pria' },
            { value: 'female', label: 'Wanita' },
          ]}
          selected={profile.gender}
          onSelect={(gender) => {
            props.onUpdateProfile({ gender });
            close();
          }}
          onCancel={close}
        />
      ) : null}

      {editing !== null && editing !== 'gender' && editing !== 'stepLevels' && editing !== 'sleep' ? (
        <NumberFieldsDialog
          key={editing}
          title={PROFILE_FIELDS.find((field) => field.key === editing)?.title ?? ''}
          fields={[
            {
              key: 'value',
              label: PROFILE_FIELDS.find((field) => field.key === editing)?.label ?? '',
              initial: toText(profile[editing]),
            },
          ]}
          validate={(texts) => {
            const result = parseProfileField(editing, texts.value);
            return result.ok ? null : result.error;
          }}
          onSave={(texts) => {
            const result = parseProfileField(editing, texts.value);
            if (result.ok) props.onUpdateProfile({ [editing]: result.value });
            close();
          }}
          onCancel={close}
          shortcut={
            editing === 'stepLengthCm' && profile.heightCm !== null
              ? {
                  label: 'Perkirakan dari tinggi badan',
                  compute: () => ({ value: String(defaultStepLengthCm(profile.heightCm as number, profile.gender)) }),
                }
              : undefined
          }
        />
      ) : null}

      {editing === 'stepLevels' ? (
        <NumberFieldsDialog
          title="Target langkah harian"
          lead="Tiga level target. Level berikutnya menjadi target setelah level sebelumnya tercapai."
          fields={goals.stepLevels.map((level, index) => ({
            key: String(index),
            label: `Level ${index + 1} (langkah)`,
            initial: String(level),
          }))}
          validate={(texts) => {
            const result = parseStepLevels([texts['0'], texts['1'], texts['2']]);
            return result.ok ? null : result.error;
          }}
          onSave={(texts) => {
            const result = parseStepLevels([texts['0'], texts['1'], texts['2']]);
            if (result.ok) props.onUpdateGoals({ stepLevels: result.value });
            close();
          }}
          onCancel={close}
          shortcut={{
            label: `Kembalikan bawaan (${formatStepLevels(DEFAULT_GOALS)})`,
            compute: () => Object.fromEntries(DEFAULT_STEP_LEVEL_TEXTS.map((text, index) => [String(index), text])),
          }}
        />
      ) : null}

      {editing === 'sleep' ? (
        <NumberFieldsDialog
          title="Target tidur"
          lead="Jam tidur per malam, kelipatan 0,5 jam."
          fields={[{ key: 'value', label: 'Jam tidur per malam', initial: toText(goals.sleepHours) }]}
          validate={(texts) => {
            const result = parseSleepHours(texts.value);
            return result.ok ? null : result.error;
          }}
          onSave={(texts) => {
            const result = parseSleepHours(texts.value);
            if (result.ok) props.onUpdateGoals({ sleepHours: result.value });
            close();
          }}
          onCancel={close}
        />
      ) : null}
    </ScrollView>
  );
}

/** Kartu Device: ilustrasi (sementara ikon), nama dan alamat, baterai, serta tombol sambung/putuskan. */
function DeviceCard(props: SettingScreenProps) {
  const hasDevice = props.deviceName !== '';
  const addressLabel = Platform.OS === 'android' ? 'MAC' : 'ID';
  return (
    <View style={styles.deviceCard}>
      <Text style={styles.cardTitle}>Device</Text>
      <View style={styles.deviceRow}>
        <View style={[styles.illustration, !props.connected && styles.illustrationOff]}>
          {/* Ilustrasi sementara; diganti gambar ring/band/watch saat aset siap. */}
          <Icon
            name={hasDevice ? (props.bandType === 'ycbt' ? 'ring' : 'watch-variant') : 'bluetooth-off'}
            size={34}
            color={brand.navy}
          />
        </View>
        <View style={styles.deviceInfo}>
          <Text style={styles.deviceName} numberOfLines={1}>
            {props.deviceName || 'Belum ada perangkat'}
          </Text>
          {props.deviceId ? (
            <Text style={styles.deviceAddress} numberOfLines={1} selectable>
              {addressLabel}: {props.deviceId}
            </Text>
          ) : null}
          <Text style={styles.deviceStatus}>
            {props.connected
              ? props.syncing
                ? 'Menyinkronkan...'
                : props.lastSyncedAt
                  ? `Sinkron terakhir ${timeOf(props.lastSyncedAt)}`
                  : 'Tersambung'
              : 'Tidak terhubung'}
          </Text>
        </View>
        {props.connected ? (
          <View style={styles.battery}>
            <Icon
              name={props.battery ? batteryIconName(props.battery.percent, props.battery.charging) : 'battery-outline'}
              size={26}
              color={brand.navy}
            />
            <Text style={styles.batteryText}>{props.battery ? `${props.battery.percent}%` : '...'}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.deviceActions}>
        {props.connected ? (
          <Button label="Putuskan perangkat" onPress={props.onDisconnect} tone={tones.neutral} variant="outline" />
        ) : hasDevice ? (
          <>
            <Button label="Sambungkan" icon="bluetooth-connect" onPress={props.onReconnect} tone={mintTone} textColor={brand.navy} />
            <View style={styles.actionGap} />
            <Button label="Lupakan perangkat" onPress={props.onDisconnect} tone={tones.neutral} variant="outline" />
          </>
        ) : (
          <Button label="Pasangkan perangkat" icon="bluetooth-connect" onPress={props.onPair} tone={mintTone} textColor={brand.navy} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  screenTitle: { fontSize: 22, fontWeight: '800', color: colors.ink, marginBottom: 14 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: brand.navy, marginBottom: 10 },
  deviceCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0px 6px 16px rgba(16, 36, 62, 0.07)',
  },
  deviceRow: { flexDirection: 'row', alignItems: 'center' },
  illustration: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.mint,
    marginRight: 14,
  },
  illustrationOff: { backgroundColor: '#e4ebf5' },
  deviceInfo: { flex: 1 },
  deviceName: { fontSize: 16, fontWeight: '800', color: colors.ink },
  deviceAddress: { fontSize: 12, color: colors.muted, marginTop: 2 },
  deviceStatus: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 4 },
  battery: { alignItems: 'center', marginLeft: 8 },
  batteryText: { fontSize: 12, fontWeight: '800', color: brand.navy },
  deviceActions: { marginTop: 14 },
  actionGap: { height: 8 },
  notePlaceholder: { fontSize: 13, color: colors.muted, paddingVertical: 8 },
  note: { fontSize: 13, color: colors.ink, lineHeight: 19, paddingVertical: 6 },
  noteSpacer: { height: 8 },
});
