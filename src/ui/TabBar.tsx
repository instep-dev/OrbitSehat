import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  // Jarak dari tombol/gesture bar sistem Android (dan home indicator iOS), supaya
  // label tab tidak tertumpuk navigasi sistem - lihat juga SafeAreaProvider di App.tsx.
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + 10 }]}>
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
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  labelActive: { fontWeight: '800' },
});
