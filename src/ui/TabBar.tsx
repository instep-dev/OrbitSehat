import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import type { IconName } from './metrics';
import { colors } from './theme';

export type TabKey = 'home' | 'history' | 'account';

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: 'home', label: 'Beranda', icon: 'home-variant' },
  { key: 'history', label: 'Riwayat', icon: 'chart-line' },
  { key: 'account', label: 'Akun', icon: 'account-circle-outline' },
];

const ACTIVE_COLOR = '#1c6dd0';

/** Navigasi bawah 3 tab (Beranda/Riwayat/Akun) - lihat renderConnected() di App.tsx. */
export function TabBar(props: { active: TabKey; onChange: (tab: TabKey) => void }) {
  return (
    <View style={styles.bar}>
      {TABS.map((tab) => {
        const active = tab.key === props.active;
        const color = active ? ACTIVE_COLOR : colors.faint;
        return (
          <Pressable
            key={tab.key}
            onPress={() => props.onChange(tab.key)}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            style={styles.item}
          >
            <Icon name={tab.icon} size={24} color={color} />
            <Text style={[styles.label, { color }, active && styles.labelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 24 : 10,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  labelActive: { fontWeight: '800' },
});
