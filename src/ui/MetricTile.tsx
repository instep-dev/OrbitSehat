import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import type { IconName } from './metrics';
import { SCORE_COLORS } from './scores';
import type { Tone } from './theme';
import type { TileContent } from './tiles';

const NUMBER_FONT = 'BarlowCondensed_700Bold';
const UNIT_FONT = 'BarlowCondensed_600SemiBold';

/**
 * Kartu parameter bujursangkar (`size` x `size`): judul kiri atas, ikon kanan
 * atas (~20% sisi kartu), angka tinggi dan condense dengan satuan kecil (kurang
 * dari setengah tinggi angka), score berwarna, lalu keterangan kecil di bawah.
 */
export function MetricTile(props: {
  title: string;
  icon: IconName;
  tone: Tone;
  content: TileContent;
  size: number;
  onPress: () => void;
}) {
  const iconBox = Math.round(props.size * 0.2);
  const numberSize = Math.round(props.size * 0.27);
  const unitSize = Math.round(numberSize * 0.42);
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${props.title}, ${props.content.parts.map((p) => p.text).join('')}, ${props.content.score.label}`}
      style={({ pressed }) => [
        styles.tile,
        { width: props.size, height: props.size, backgroundImage: props.tone.gradient },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.top}>
        <Text style={[styles.title, { color: props.tone.ink }]} numberOfLines={2}>
          {props.title}
        </Text>
        <View style={[styles.iconBox, { width: iconBox, height: iconBox, borderRadius: iconBox / 2 }]}>
          <Icon name={props.icon} size={Math.round(iconBox * 0.58)} color={props.tone.accent} />
        </View>
      </View>

      <View style={styles.middle}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={{ fontFamily: NUMBER_FONT, fontSize: numberSize, lineHeight: Math.round(numberSize * 1.08), color: props.tone.ink }}
        >
          {props.content.parts.map((part, index) => (
            <Text
              key={index}
              style={part.small ? { fontFamily: UNIT_FONT, fontSize: unitSize, color: props.tone.ink } : undefined}
            >
              {part.text}
            </Text>
          ))}
        </Text>
        <Text style={[styles.score, { color: SCORE_COLORS[props.content.score.tone] }]} numberOfLines={1}>
          {props.content.score.label}
        </Text>
      </View>

      <Text style={styles.note} numberOfLines={2}>
        {props.content.note}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 20,
    padding: 12,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#e1e7f0',
    boxShadow: '0px 6px 16px rgba(16, 36, 62, 0.07)',
  },
  pressed: { opacity: 0.75 },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { flex: 1, fontSize: 12, fontWeight: '700', lineHeight: 15, paddingRight: 6 },
  iconBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffffb3' },
  middle: {},
  score: { fontSize: 13, fontWeight: '800', marginTop: 2 },
  note: { fontSize: 10.5, lineHeight: 13, color: '#5b6b82' },
});
