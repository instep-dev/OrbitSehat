import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MetricDetail, type MetricDetailProps } from './MetricDetail';
import type { MetricKey } from './metrics';
import { brand, colors } from './theme';

// Tekanan darah tidak punya riwayat harian di perangkat (lihat dailyLabel di metrics.ts),
// jadi tidak masuk pilihan di tab Jurnal - tetap bisa diukur & dilihat dari kartu Sehat.
const HISTORY_METRICS: { key: MetricKey; label: string }[] = [
  { key: 'activity', label: 'Aktif Level' },
  { key: 'heart', label: 'Detak Jantung' },
  { key: 'hrv', label: 'HRV' },
  { key: 'spo2', label: 'SpO2' },
  { key: 'stress', label: 'Stres Level' },
  { key: 'sleep', label: 'Pola Tidur' },
];
const COLUMNS = 3;

/** Tab "Jurnal": pilih parameter lewat matriks tombol 2 baris x 3 kolom, lalu telusuri hari/minggu lewat MetricDetail. */
export function HistoryScreen(props: Omit<MetricDetailProps, 'metric' | 'onBack'>) {
  const [metric, setMetric] = useState<MetricKey>(HISTORY_METRICS[0].key);
  const rows = [HISTORY_METRICS.slice(0, COLUMNS), HISTORY_METRICS.slice(COLUMNS)];

  return (
    <View style={styles.wrap}>
      <View style={styles.picker}>
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((option) => {
              const active = option.key === metric;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setMetric(option.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.button, active && styles.buttonActive]}
                >
                  <Text style={[styles.buttonText, active && styles.buttonTextActive]} numberOfLines={1} adjustsFontSizeToFit>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <MetricDetail key={metric} {...props} metric={metric} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  picker: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  // flex:1 pada tiga tombol membuat lebarnya sama.
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  buttonActive: { backgroundColor: brand.mint, borderColor: brand.navy },
  buttonText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  buttonTextActive: { color: brand.navy },
});
