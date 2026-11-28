import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from './components';
import { MetricDetail, type MetricDetailProps } from './MetricDetail';
import { HOME_ORDER, METRICS, type MetricKey } from './metrics';

// Tekanan darah tidak punya riwayat harian di perangkat (lihat dailyLabel di metrics.ts),
// jadi tidak masuk pilihan di tab Riwayat - tetap bisa diukur & dilihat dari kartu Beranda.
const HISTORY_METRICS: MetricKey[] = HOME_ORDER.filter((key) => METRICS[key].dailyLabel !== null);

/** Tab "Riwayat": pilih metrik, lalu telusuri hari/minggu lewat MetricDetail yang sama dipakai dari kartu Beranda. */
export function HistoryScreen(props: Omit<MetricDetailProps, 'metric' | 'onBack'>) {
  const [metric, setMetric] = useState<MetricKey>(HISTORY_METRICS[0]);

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
        {HISTORY_METRICS.map((key) => (
          <Chip key={key} label={METRICS[key].title} active={key === metric} onPress={() => setMetric(key)} />
        ))}
      </ScrollView>
      <MetricDetail key={metric} {...props} metric={metric} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  picker: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
});
