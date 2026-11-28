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

// Brand OrbitSehat: mint untuk aksen, navy untuk teks di atas mint.
const MINT = '#91FAD3';
const NAVY = '#1F3A5F';

/**
 * Navigasi bawah 3 tab (Beranda/Riwayat/Akun) - lihat renderConnected() di App.tsx.
 * Melayang (capsule) di atas konten, bukan menempel penuh di tepi layar, jadi
 * posisinya absolute dan kontennya di bawahnya butuh paddingBottom ekstra supaya
 * tidak tertutup - lihat styles.content di Dashboard/Account/MetricDetail.
 */
export function TabBar(props: { active: TabKey; onChange: (tab: TabKey) => void }) {
  // Jarak dari tombol/gesture bar sistem Android (dan home indicator iOS), supaya
  // capsule tidak tertumpuk navigasi sistem - lihat juga SafeAreaProvider di App.tsx.
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { bottom: insets.bottom + 14 }]} pointerEvents="box-none">
      <View style={styles.bar}>
        {TABS.map((tab) => {
          const active = tab.key === props.active;
          const color = active ? NAVY : MINT;
          return (
            <Pressable
              key={tab.key}
              onPress={() => props.onChange(tab.key)}
              accessibilityRole="button"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: active }}
              style={styles.item}
            >
              <View style={[styles.itemInner, active && styles.itemInnerActive]}>
                <Icon name={tab.icon} size={22} color={color} />
                <Text style={[styles.label, { color }, active && styles.labelActive]}>{tab.label}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 20, right: 20 },
  bar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderRadius: 32,
    borderWidth: 1,
    borderColor: '#ffffffb3',
    paddingVertical: 8,
    paddingHorizontal: 6,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderRadius: 999,
  },
  itemInnerActive: { backgroundColor: MINT },
  label: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  labelActive: { fontWeight: '800' },
});
