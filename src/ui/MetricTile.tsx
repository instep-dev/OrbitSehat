import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import type { IconName } from './metrics';
import { SCORE_COLORS } from './scores';
import type { Tone } from './theme';
import type { TileContent } from './tiles';
import { bigNumber, inter, ios } from './typography';

/**
 * Kartu parameter bujursangkar (`size` x `size`): judul kiri atas, ikon kanan
 * atas sebagai latar pucat berukuran besar, angka besar bergaya iOS dengan satuan kecil (kurang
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
  // Ikon jadi latar: besar, pucat, dan terpotong tepi kartu di pojok kanan atas.
  const bgIconSize = Math.round(props.size * 0.78);
  // Font sistem lebih lebar daripada Barlow Condensed, jadi angkanya sedikit lebih kecil.
  const numberSize = Math.round(props.size * 0.23);
  const unitSize = Math.round(numberSize * 0.45);
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${props.title}, ${props.content.parts.map((p) => p.text).join('')}, ${props.content.score?.label ?? props.content.note}`}
      style={({ pressed }) => [
        styles.tile,
        { width: props.size, height: props.size, backgroundImage: props.tone.gradient },
        pressed && styles.pressed,
      ]}
    >
      {/* Lapisan klip terpisah dari kartu supaya bayangan kartu tidak ikut terpotong. */}
      <View pointerEvents="none" style={styles.bgClip}>
        <View style={[styles.bgIcon, { top: -Math.round(props.size * 0.1), right: -Math.round(props.size * 0.1) }]}>
          <Icon name={props.icon} size={bgIconSize} color={props.tone.accent} />
        </View>
      </View>

      <View style={styles.top}>
        <Text style={[styles.title, { color: props.tone.ink }]} numberOfLines={2}>
          {props.title}
        </Text>
      </View>

      <View style={styles.middle}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={[bigNumber(numberSize), { color: props.tone.ink }]}
        >
          {props.content.parts.map((part, index) => (
            <Text
              key={index}
              style={part.small ? { fontFamily: inter.semibold, fontSize: unitSize, letterSpacing: 0, color: props.tone.ink } : undefined}
            >
              {part.text}
            </Text>
          ))}
        </Text>
        {props.content.score ? (
          <Text
            style={[styles.score, props.content.score.small && styles.scoreSmall, { color: SCORE_COLORS[props.content.score.tone] }]}
            numberOfLines={1}
          >
            {props.content.score.label}
          </Text>
        ) : (
          // Tanpa score, keterangan langsung di bawah angka.
          <Text style={[styles.note, styles.noteUnderValue]} numberOfLines={3}>
            {props.content.note}
          </Text>
        )}
      </View>

      {/* Selalu ada satu elemen di dasar, supaya angka tidak terdorong ke bawah. */}
      <Text style={styles.note} numberOfLines={2}>
        {props.content.score ? props.content.note : props.content.footer}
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
  title: { ...ios.caption1, fontFamily: inter.semibold, flex: 1, lineHeight: 15, paddingRight: 6 },
  bgClip: { ...StyleSheet.absoluteFill, borderRadius: 20, overflow: 'hidden' },
  bgIcon: { position: 'absolute', opacity: 0.2 },
  middle: {},
  score: { ...ios.footnote, fontFamily: inter.bold, marginTop: 2 },
  scoreSmall: { ...ios.caption1, fontFamily: inter.bold },
  note: { ...ios.caption2, color: '#5b6b82' },
  noteUnderValue: { marginTop: 4 },
});
