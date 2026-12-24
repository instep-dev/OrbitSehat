import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import { MetricDetail, type MetricDetailProps } from './MetricDetail';
import { METRICS, type MetricKey } from './metrics';
import { colors, type Tone } from './theme';
import { inter } from './typography';

// Tekanan darah SENGAJA tidak masuk Jurnal: nilainya perkiraan non-diagnosis (referensi), jangan sampai dipakai
// untuk keperluan medis. Fungsinya tetap ada di kartu Sehat (keputusan 2026-12-18).
const HISTORY_METRICS: { key: MetricKey; label: string }[] = [
  { key: 'activity', label: 'Aktif Level' },
  { key: 'heart', label: 'Detak Jantung' },
  { key: 'hrv', label: 'HRV' },
  { key: 'spo2', label: 'SpO2' },
  { key: 'stress', label: 'Stres Level' },
  { key: 'sleep', label: 'Pola Tidur' },
];
const COLUMNS = 3;

/** Campur warna hex #rrggbb dengan putih; amount 0 = warna asli, 1 = putih. */
const lighten = (hex: string, amount: number) => {
  const channel = (offset: number) => Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - amount) + 255 * amount);
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
};

/**
 * Gradasi tombol terpilih dari dua arah: warna aksen di kedua ujung, menerang ke tengah. Tengahnya hanya
 * sedikit lebih terang supaya teks putih tetap terbaca.
 */
const activeGradient = (tone: Tone) => `linear-gradient(90deg, ${tone.accent} 0%, ${lighten(tone.accent, 0.3)} 50%, ${tone.accent} 100%)`;

/**
 * Tab "Jurnal": pilih parameter lewat matriks tombol 2 baris x 3 kolom, lalu telusuri hari/minggu lewat MetricDetail.
 * Tiap tombol memakai gradasi tema parameternya (sama dengan kartu di Sehat); yang dipilih memakai gradasi
 * dua arah warna aksen, garis tepi aksen, dan teks putih.
 */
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
              const { tone, icon } = METRICS[option.key];
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setMetric(option.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.button, { backgroundImage: active ? activeGradient(tone) : tone.gradient, borderColor: active ? tone.accent : colors.border }]}
                >
                  <Icon name={icon} size={16} color={active ? '#ffffff' : tone.accent} />
                  <Text style={[styles.buttonText, { color: active ? '#ffffff' : colors.muted }]} numberOfLines={2}>
                    {/* Label dua kata dipecah jadi dua baris, supaya ukuran hurufnya bisa sama di semua tombol. */}
                    {option.label.replace(' ', '\n')}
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 46,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 2,
  },
  // flexShrink: label yang panjang menyusut, bukan mendorong ikon keluar tombol.
  buttonText: { flexShrink: 1, fontSize: 11.5, lineHeight: 15, letterSpacing: -0.08, fontFamily: inter.bold },
});
