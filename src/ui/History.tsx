import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Dropdown, type DropdownOption } from './components';
import { MetricDetail, type MetricDetailProps } from './MetricDetail';
import { HOME_ORDER, METRICS, type MetricKey } from './metrics';

// Tekanan darah tidak punya riwayat harian di perangkat (lihat dailyLabel di metrics.ts),
// jadi tidak masuk pilihan di tab Riwayat - tetap bisa diukur & dilihat dari kartu Beranda.
const HISTORY_METRICS: MetricKey[] = HOME_ORDER.filter((key) => METRICS[key].dailyLabel !== null);
const HISTORY_OPTIONS: DropdownOption[] = HISTORY_METRICS.map((key) => ({ key, label: METRICS[key].title }));

/** Tab "Riwayat": pilih metrik lewat dropdown, lalu telusuri hari/minggu lewat MetricDetail yang sama dipakai dari kartu Beranda. */
export function HistoryScreen(props: Omit<MetricDetailProps, 'metric' | 'onBack'>) {
  const [metric, setMetric] = useState<MetricKey>(HISTORY_METRICS[0]);

  return (
    <View style={styles.wrap}>
      <View style={styles.picker}>
        <Dropdown options={HISTORY_OPTIONS} value={metric} onChange={(key) => setMetric(key as MetricKey)} />
      </View>
      <MetricDetail key={metric} {...props} metric={metric} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  picker: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
});
