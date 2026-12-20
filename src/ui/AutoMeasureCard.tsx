import { StyleSheet, Switch, Text, View } from 'react-native';

import type { AutoMeasureItem, AutoMeasureStates } from '../bands/veepoo/settings';
import { Card, Note } from './components';
import { brand, colors, tones } from './theme';
import { inter } from './typography';

const ITEMS: { key: AutoMeasureItem; title: string; description: string }[] = [
  { key: 'hrv', title: 'HRV otomatis', description: 'Variabilitas detak jantung diukur berkala saat perangkat dipakai.' },
  { key: 'stress', title: 'Stres otomatis', description: 'Skor stres diukur berkala saat perangkat dipakai.' },
  { key: 'spo2', title: 'SpO2 saat tidur', description: 'Oksigen darah diukur otomatis malam hari (22.00–08.00).' },
];

export interface AutoMeasureCardProps {
  /** null = belum dibaca dari perangkat. */
  states: AutoMeasureStates | null;
  /** Sedang membaca/menulis pengaturan ke perangkat. */
  busy: boolean;
  /** Perangkat sedang sibuk (sinkronisasi atau pengukuran) - saklar dikunci sementara. */
  locked: boolean;
  onToggle: (item: AutoMeasureItem, enabled: boolean) => void;
}

/** Tab "Akun": saklar pengukuran otomatis di perangkat (khusus AirFit Pro - band yang menyimpan pengaturan ini sendiri). */
export function AutoMeasureCard(props: AutoMeasureCardProps) {
  return (
    <Card tone={tones.neutral} title="Pengukuran otomatis" flat>
      {ITEMS.map((item) => {
        const state = props.states?.[item.key] ?? 'unknown';
        const available = state === 'on' || state === 'off';
        const note =
          state === 'unsupported'
            ? 'Tidak didukung perangkat ini.'
            : state === 'unknown'
              ? props.busy
                ? 'Membaca dari perangkat...'
                : 'Belum terbaca dari perangkat.'
              : item.description;
        return (
          <View key={item.key} style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowNote}>{note}</Text>
            </View>
            <Switch
              value={state === 'on'}
              disabled={!available || props.busy || props.locked}
              onValueChange={(enabled) => props.onToggle(item.key, enabled)}
              trackColor={{ false: tones.neutral.track, true: brand.mint }}
              thumbColor={state === 'on' ? brand.navy : '#ffffff'}
              accessibilityLabel={item.title}
            />
          </View>
        );
      })}
      <Note>
        Pengukuran otomatis menambah pemakaian baterai perangkat. Data baru terkumpul sejak dinyalakan, dan perangkat
        hanya menyimpan sekitar 3 hari terakhir, jadi sinkronkan secara berkala.
      </Note>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowText: { flex: 1, paddingRight: 12 },
  rowTitle: { fontSize: 15, letterSpacing: -0.24, fontFamily: inter.bold, color: colors.ink },
  rowNote: { fontFamily: inter.regular, fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
});
