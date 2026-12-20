import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ABOUT_NAME, DEVELOPER_NAME } from '../branding';
import type { RemoteConfig } from '../config/remoteConfig';
import { AppVersionInfo } from './AppVersionInfo';
import { MenuRow, ScreenHeader, SettingCard } from './settingParts';
import { brand, colors } from './theme';
import { inter } from './typography';

/** Tentang Orbita: nama, versi dan build number, kode yang berjalan (APK/OTA), serta Privacy Policy dan Term of Use. */
export function AboutScreen(props: {
  version: string;
  buildNumber: string;
  remote: RemoteConfig;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onBack: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ScreenHeader title="Tentang Orbita" onBack={props.onBack} />

      <View style={styles.brandBlock}>
        <Text style={styles.brand}>{ABOUT_NAME}</Text>
        <Text style={styles.credit}>Dikembangkan oleh {DEVELOPER_NAME}.</Text>
      </View>

      <SettingCard title="Aplikasi">
        <MenuRow first icon="information-outline" title="Versi aplikasi" value={props.version} />
        <MenuRow icon="file-document-outline" title="Build number" value={props.buildNumber} />
      </SettingCard>
      <AppVersionInfo />

      <SettingCard title="Legal">
        <MenuRow
          first
          icon="shield-lock-outline"
          title="Privacy Policy"
          value={props.remote.privacyUrl ? undefined : 'Belum tersedia'}
          disabled={!props.remote.privacyUrl}
          onPress={props.onOpenPrivacy}
        />
        <MenuRow
          icon="file-document-outline"
          title="Term of Use"
          value={props.remote.termsUrl ? undefined : 'Belum tersedia'}
          disabled={!props.remote.termsUrl}
          onPress={props.onOpenTerms}
        />
      </SettingCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  brandBlock: { alignItems: 'center', paddingVertical: 28 },
  brand: { fontSize: 26, letterSpacing: 0.36, fontFamily: inter.bold, color: brand.navy },
  credit: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, marginTop: 6 },
});
