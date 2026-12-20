import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';
import type { StatusBadgeModel } from './syncBadge';
import { inter } from './typography';

const PALETTE = {
  busy: { background: '#fff4c2', text: '#7a5b00' },
  done: { background: '#d9f5e3', text: '#14532d' },
  offline: { background: '#e4ebf5', text: colors.ink },
} as const;

/**
 * Badge di bagian paling atas halaman Sehat, melayang di atas hero: kuning
 * saat menyinkronkan/menyambungkan, hijau sesaat setelah tersinkron, abu-abu
 * (dengan aksi) saat perangkat tidak terhubung. Isinya ditentukan statusBadgeModel().
 */
export function StatusBadge(props: { model: StatusBadgeModel | null; onAction: (type: 'reconnect' | 'pair') => void }) {
  if (!props.model) return null;
  const palette = PALETTE[props.model.tone];
  const { action } = props.model;
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View style={[styles.badge, { backgroundColor: palette.background }]} accessibilityRole="alert">
        {props.model.tone === 'busy' ? <ActivityIndicator size="small" color={palette.text} style={styles.spinner} /> : null}
        <Text style={[styles.text, { color: palette.text }]}>{props.model.text}</Text>
        {action ? (
          <Pressable onPress={() => props.onAction(action.type)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.action}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 23, left: 16, right: 16, zIndex: 5 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    boxShadow: '0px 4px 12px rgba(16, 36, 62, 0.12)',
  },
  spinner: { marginRight: 8 },
  text: { flex: 1, fontSize: 12.5, letterSpacing: -0.04, fontFamily: inter.semibold },
  action: { fontSize: 12.5, letterSpacing: -0.04, fontFamily: inter.bold, color: '#1c6dd0', marginLeft: 10 },
});
