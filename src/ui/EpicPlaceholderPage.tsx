import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import type { IconName } from './metrics';
import { ScreenHeader } from './settingParts';
import { brand, colors } from './theme';
import { inter } from './typography';

/** Halaman sementara untuk submenu Epic yang fiturnya belum tersedia. */
export function EpicPlaceholderPage(props: { title: string; icon: IconName; onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ScreenHeader title={props.title} onBack={props.onBack} />
      <View style={styles.body}>
        <View style={styles.iconWrap}>
          <Icon name={props.icon} size={34} color={brand.navy} />
        </View>
        <Text style={styles.title}>{props.title}</Text>
        <Text style={styles.text}>Fitur ini segera hadir dan akan terhubung dengan EpicSehat.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  body: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 24 },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e7fdf5',
    marginBottom: 16,
  },
  title: { fontFamily: inter.bold, fontSize: 20, letterSpacing: -0.4, color: colors.ink, marginBottom: 8, textAlign: 'center' },
  text: { fontFamily: inter.regular, fontSize: 14, lineHeight: 21, letterSpacing: -0.16, color: colors.faint, textAlign: 'center' },
});
