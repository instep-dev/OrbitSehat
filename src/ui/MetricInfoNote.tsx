import { StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import type { InfoBlock } from './metricInfo';
import { colors } from './theme';
import { inter } from './typography';

/** Kartu info tambahan bergaris putus-putus (tampilan dan warna teks sama dengan PlaceholderNote) berisi penjelasan parameter. */
export function MetricInfoNote(props: { blocks: InfoBlock[] }) {
  return (
    <View style={styles.wrap}>
      <Icon name="information-outline" size={18} color={colors.faint} />
      <View style={styles.body}>
        {props.blocks.map((block, index) => {
          switch (block.kind) {
            case 'heading':
              return (
                <Text key={index} style={[styles.heading, index > 0 && styles.headingGap]}>
                  {block.text}
                </Text>
              );
            case 'bullet':
              return (
                <View key={index} style={styles.bulletRow}>
                  <Text style={styles.bulletMark}>•</Text>
                  <Text style={[styles.text, styles.bulletText]}>
                    {block.label ? <Text style={styles.bulletLabel}>{block.label} </Text> : null}
                    {block.text}
                  </Text>
                </View>
              );
            case 'range':
              return (
                <View key={index} style={styles.rangeRow}>
                  <View style={[styles.dot, { backgroundColor: block.color }]} />
                  <Text style={styles.text}>{block.text}</Text>
                </View>
              );
            default:
              return (
                <Text key={index} style={[styles.text, index > 0 && styles.paragraphGap]}>
                  {block.text}
                </Text>
              );
          }
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginTop: 14,
  },
  body: { flex: 1, marginLeft: 8 },
  heading: { fontFamily: inter.bold, fontSize: 13, letterSpacing: -0.08, color: colors.muted },
  headingGap: { marginTop: 14 },
  text: { fontFamily: inter.regular, fontSize: 12.5, lineHeight: 19, color: colors.faint },
  paragraphGap: { marginTop: 8 },
  bulletRow: { flexDirection: 'row', marginTop: 8 },
  bulletMark: { fontFamily: inter.regular, fontSize: 12.5, lineHeight: 19, color: colors.faint, width: 14 },
  bulletText: { flex: 1 },
  bulletLabel: { fontFamily: inter.semibold, color: colors.muted },
  rangeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
});
