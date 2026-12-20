import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { ActivityLevel } from './activityLevel';
import { Icon } from './components';
import { brand, colors, tones } from './theme';
import { inter, ios } from './typography';

/** Rasio lebar:tinggi kartu (2.9 dipendekkan ~20%); dipakai Dashboard untuk menghitung tingginya. */
export const ACTIVITY_CARD_RATIO = 3.6;

/**
 * Raport aktivitas umum: kartu pipih (lihat ACTIVITY_CARD_RATIO). Ikon di
 * paling kiri; di sebelahnya label status, dan di bawahnya jumlah langkah
 * (kiri) serta target level berikutnya (kanan).
 */
export function ActivityReportCard(props: {
  steps: number;
  level: ActivityLevel;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { level } = props;
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${level.label}, ${props.steps} langkah, buka detail aktivitas`}
      style={({ pressed }) => [styles.card, props.style, pressed && styles.pressed]}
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
    // Selebar kartu Achievement/Leaderboard. width eksplisit WAJIB: Yoga tidak meregangkan
    // (alignSelf stretch) elemen yang punya aspectRatio, sehingga kartu jadi selebar isinya.
    width: '100%',
    aspectRatio: ACTIVITY_CARD_RATIO,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    marginTop: 18,
    marginBottom: 18,
    // Pola gradasi sama dengan kartu parameter lain (putih ke warna tone).
    backgroundImage: tones.activity.gradient,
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
  status: { ...ios.footnote, fontFamily: inter.semibold, color: colors.muted, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  steps: { ...ios.title3, fontFamily: inter.bold, fontVariant: ['tabular-nums'], color: tones.activity.accent },
  target: { ...ios.caption2, color: colors.muted, marginLeft: 8, flexShrink: 1 },
});
