import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { ActivityLevel } from './activityLevel';
import { Icon } from './components';
import { brand, colors, tones } from './theme';
import { inter, ios } from './typography';

/** Rasio lebar:tinggi kartu (2.9 dipendekkan ~20%); dipakai Dashboard untuk menghitung tingginya. */
export const ACTIVITY_CARD_RATIO = 3.6;

/** Label target menurut level yang sudah dicapai (0, 1, 2); level 3 tidak punya target lagi. */
const TARGET_LABELS = ['Target awal', 'Target harian', 'Target Max'] as const;

/**
 * Raport aktivitas umum: kartu pipih (lihat ACTIVITY_CARD_RATIO). Ikon di
 * paling kiri; di sebelahnya jumlah langkah, dan di bawahnya target level
 * berikutnya (lihat TARGET_LABELS).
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
      accessibilityLabel={`${props.steps} langkah, ${
        level.nextTarget === null ? 'level tertinggi tercapai' : `${TARGET_LABELS[level.level as 0 | 1 | 2]} ${level.nextTarget}`
      }, buka detail aktivitas`}
      style={({ pressed }) => [styles.card, props.style, pressed && styles.pressed]}
    >
      <View style={styles.iconBox}>
        <Icon name="shoe-print" size={30} color={tones.activity.ink} />
      </View>
      <View style={styles.body}>
        <Text style={styles.steps} numberOfLines={1}>
          {props.steps.toLocaleString('id-ID')} langkah
        </Text>
        <Text style={styles.target} numberOfLines={1}>
          {level.nextTarget === null ? (
            'Level tertinggi tercapai'
          ) : (
            <>
              {TARGET_LABELS[level.level as 0 | 1 | 2]}: <Text style={styles.targetValue}>{level.nextTarget.toLocaleString('id-ID')}</Text>
            </>
          )}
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
  steps: { ...ios.title3, fontFamily: inter.bold, fontVariant: ['tabular-nums'], color: tones.activity.accent },
  target: { ...ios.footnote, color: colors.muted, marginTop: 4 },
  targetValue: { fontFamily: inter.bold, color: colors.ink },
});
