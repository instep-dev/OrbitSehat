import { ScrollView, StyleSheet, Text } from 'react-native';

import { AutoMeasureCard, type AutoMeasureCardProps } from './AutoMeasureCard';
import { ScreenHeader } from './settingParts';
import { colors } from './theme';
import { inter } from './typography';

/**
 * Subhalaman Health Monitor > Pengukuran Otomatis. Saklarnya hanya ada untuk
 * perangkat yang menyimpan pengaturan itu sendiri (saat ini AirFit Pro).
 */
export function HealthMonitorScreen(props: {
  /** Ada = perangkat yang mendukung tersambung. */
  autoMeasure?: AutoMeasureCardProps;
  connected: boolean;
  onBack: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ScreenHeader title="Pengukuran Otomatis" onBack={props.onBack} />
      {props.autoMeasure ? (
        <AutoMeasureCard {...props.autoMeasure} />
      ) : (
        <Text style={styles.empty}>
          {props.connected
            ? 'Pengaturan pengukuran otomatis tidak didukung perangkat ini.'
            : 'Sambungkan perangkat untuk mengatur pengukuran otomatis. Pengaturan ini tersimpan di perangkat dan hanya tersedia untuk perangkat yang mendukungnya.'}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  empty: { fontFamily: inter.regular, fontSize: 14, letterSpacing: -0.16, color: colors.muted, lineHeight: 21, marginTop: 16 },
});
