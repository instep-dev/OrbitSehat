import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ActivityLevel } from './activityLevel';
import { Icon } from './components';
import { brand, colors, tones } from './theme';

/**
 * Raport aktivitas umum: kartu pipih dengan rasio tinggi:lebar 1:4. Ikon di
 * paling kiri; di sebelahnya label status, dan di bawahnya jumlah langkah
 * (kiri) serta target level berikutnya (kanan).
 */
export function ActivityReportCard(props: { steps: number; level: ActivityLevel; onPress: () => void }) {
  const { level } = props;
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${level.label}, ${props.steps} langkah, buka detail aktivitas`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.iconBox}>
        <Icon name="shoe-print" size={26} color={tones.activity.ink} />
      </View>
      <View style={styles.body}>
        <Text style={styles.status} numberOfLines={1}>
          {level.label}
        </Text>
        <View style={styles.row}>
          <Text style={styles.steps} numberOfLines={1}>
            {props.steps.toLocaleString('id-ID')} langkah
          </Text>
          <Text style={styles.target} numberOfLines={1}>
            {level.nextTarget === null ? 'Level tertinggi tercapai' : `Target ${level.nextTarget.toLocaleString('id-ID')}`}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    // Rasio lebar:tinggi = 4:1 (tinggi 25% lebih besar dari versi 1:5).
    aspectRatio: 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 12,
    marginTop: 18,
    marginBottom: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0px 6px 16px rgba(16, 36, 62, 0.07)',
  },
  pressed: { opacity: 0.75 },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.mint,
    marginRight: 12,
  },
  body: { flex: 1, justifyContent: 'center' },
  status: { fontSize: 16, fontWeight: '800', color: brand.navy },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 3 },
  steps: { fontSize: 15, fontWeight: '800', color: tones.activity.accent },
  target: { fontSize: 12, color: colors.muted, marginLeft: 8, flexShrink: 1 },
});
