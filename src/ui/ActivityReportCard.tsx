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
        <Icon name="shoe-print" size={30} color={tones.activity.ink} />
      </View>
      <View style={styles.body}>
        <View style={styles.row}>
          <Text style={styles.steps} numberOfLines={1}>
            {props.steps.toLocaleString('id-ID')} langkah
          </Text>
          <Text style={styles.target} numberOfLines={1}>
            {level.nextTarget === null ? 'Level tertinggi tercapai' : `Target ${level.nextTarget.toLocaleString('id-ID')}`}
          </Text>
        </View>
        <Text style={styles.status} numberOfLines={1}>
          {level.label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    // Lebar dan bentuk sama dengan kartu lain (Achievement/Leaderboard); tingginya tetap ~112.
    alignSelf: 'stretch',
    aspectRatio: 2.9,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingVertical: 16,
    marginTop: 18,
    marginBottom: 18,
    // Gradasi hijau - putih - hijau.
    backgroundImage: `linear-gradient(135deg, ${tones.activity.track} 0%, #ffffff 50%, ${tones.activity.track} 100%)`,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0px 6px 16px rgba(16, 36, 62, 0.07)',
  },
  pressed: { opacity: 0.75 },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.mint,
    marginRight: 16,
  },
  body: { flex: 1, justifyContent: 'center' },
  status: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  steps: { fontSize: 20, fontWeight: '800', color: tones.activity.accent },
  target: { fontSize: 13, color: colors.muted, marginLeft: 8, flexShrink: 1 },
});
