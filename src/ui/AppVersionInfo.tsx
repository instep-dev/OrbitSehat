import * as Updates from 'expo-updates';
import { StyleSheet, Text, View } from 'react-native';

import { describeAppVersion } from './appVersion';
import { colors } from './theme';
import { inter } from './typography';

/** Versi aplikasi dan kode yang sedang berjalan (APK bawaan atau update OTA) - lihat appVersion.ts. */
export function AppVersionInfo() {
  const { headline, detail } = describeAppVersion(Updates.runtimeVersion, {
    updateId: Updates.updateId,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    createdAt: Updates.createdAt,
    channel: Updates.channel,
  });
  return (
    <View style={styles.wrap}>
      <Text selectable style={styles.headline}>
        {headline}
      </Text>
      {detail ? (
        <Text selectable style={styles.detail}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16 },
  headline: { fontSize: 12, fontFamily: inter.semibold, color: colors.muted, textAlign: 'center' },
  detail: { fontFamily: inter.regular, fontSize: 11, letterSpacing: 0.07, color: colors.faint, marginTop: 2, textAlign: 'center', lineHeight: 15 },
});
