import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from './components';
import type { IconName } from './metrics';
import { brand, colors } from './theme';

export type TabKey = 'sehat' | 'jurnal' | 'epic' | 'setting';

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: 'sehat', label: 'Sehat', icon: 'heart-pulse' },
  { key: 'jurnal', label: 'Jurnal', icon: 'notebook-outline' },
  { key: 'epic', label: 'Epic', icon: 'hospital-box-outline' },
  { key: 'setting', label: 'Setting', icon: 'cog-outline' },
];

/**
 * Navigasi bawah 4 tab (Sehat/Jurnal/Epic/Setting) - lihat renderConnected() di App.tsx.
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
          const color = brand.navy;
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
  // Lebih lebar dari versi 3 tab (margin 20 -> 12) supaya 4 label muat tanpa terpotong.
  wrap: { position: 'absolute', left: 12, right: 12 },
  bar: {
    flexDirection: 'row',
    // Gradasi putih tipis (bukan warna rata) buat kesan kaca - opacity sengaja tidak
    // terlalu tinggi supaya tidak terlihat seperti warna solid.
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    backgroundImage: 'linear-gradient(160deg, rgba(255, 255, 255, 0.82) 0%, rgba(255, 255, 255, 0.6) 100%)',
    borderRadius: 32,
    borderWidth: 1,
    borderColor: '#ffffffb3',
    // Sama persis dengan paddingHorizontal supaya margin tombol pertama/terakhir ke
    // pinggir capsule sama dengan margin atas-bawah.
    paddingVertical: 5,
    paddingHorizontal: 5,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  // flex:1 pada 4 item yang sama membagi lebar bar jadi persis 1/4 tiap tombol.
  item: { flex: 1, justifyContent: 'center' },
  itemInner: {
    // width 100% (bukan hug-content) supaya pill tombol aktif selalu selebar
    // 1/4 bar, sama seperti tombol non-aktif - bukan cuma selebar teks/ikonnya.
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    // paddingVertical dinaikkan dari versi sebelumnya supaya tinggi capsule
    // bertambah ~20% secara keseluruhan.
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 999,
    // Tanpa ini, Android kadang "lupa" membulatkan sudut begitu backgroundColor
    // berubah (mis. pindah tab) dan baliknya jadi kotak - lihat laporan bug.
    overflow: 'hidden',
  },
  itemInnerActive: { backgroundColor: brand.mint },
  label: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  labelActive: { fontWeight: '800' },
});
