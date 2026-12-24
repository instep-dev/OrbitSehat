import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ReminderContent } from '../domain/goalReminders';
import { Button, Icon } from './components';
import { brand, colors } from './theme';
import { inter } from './typography';

/** Kartu pop-up pengingat target; tetap di layar sampai ditutup. */
export function ReminderPopup(props: { content: ReminderContent; onDetail?: () => void; onClose: () => void }) {
  const { kind, title, body, ratio } = props.content;
  const percent = ratio === null ? null : Math.round(ratio * 100);

  return (
    <Modal transparent animationType="fade" onRequestClose={props.onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.iconCircle}>
            <Icon name={kind === 'steps' ? 'shoe-print' : 'sleep'} size={30} color={brand.navy} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
          {percent === null ? null : (
            <View style={styles.progressRow} accessibilityLabel={`Pencapaian ${percent} persen`}>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.min(percent, 100)}%` }]} />
              </View>
              <Text style={styles.percent}>{percent}%</Text>
            </View>
          )}
          <View style={styles.actions}>
            {props.onDetail ? <Button label="Lihat detail" onPress={props.onDetail} /> : null}
            <Pressable onPress={props.onClose} hitSlop={8} style={styles.close} accessibilityRole="button">
              <Text style={styles.closeText}>Tutup</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 28, backgroundColor: 'rgba(16, 36, 62, 0.55)' },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 22, alignItems: 'center' },
  iconCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: brand.mint, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: 14, fontSize: 18, letterSpacing: -0.32, fontFamily: inter.bold, color: brand.navy, textAlign: 'center' },
  body: { marginTop: 8, fontSize: 14, lineHeight: 20, fontFamily: inter.regular, color: colors.ink, textAlign: 'center' },
  progressRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginTop: 16 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: '#e4ebf5', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: brand.mint },
  percent: { marginLeft: 10, fontSize: 13, fontFamily: inter.bold, color: brand.navy },
  actions: { alignSelf: 'stretch', marginTop: 20 },
  close: { alignSelf: 'center', paddingVertical: 12 },
  closeText: { fontSize: 14, fontFamily: inter.semibold, color: colors.muted },
});
