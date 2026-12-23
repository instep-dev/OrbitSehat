import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { IconName } from './metrics';
import { brand, colors, tones, type Tone } from './theme';
import { inter } from './typography';

export function Icon(props: { name: IconName; size: number; color: string }) {
  return <MaterialCommunityIcons name={props.name} size={props.size} color={props.color} />;
}

/** Kartu bergradasi. Dengan `icon`, ikon metrik tampil di sisi kanan; dengan `onPress`, kartu bisa ditekan. */
export function Card(props: {
  tone: Tone;
  /** Tanpa judul (dan tanpa badge), baris judul tidak ditampilkan. */
  title?: string;
  badge?: string;
  icon?: IconName;
  onPress?: () => void;
  /** Tampil selebar kartu di bawah isi, mis. tombol aksi. */
  footer?: ReactNode;
  children: ReactNode;
  /** true = latar polos (colors.surface), bukan gradasi warna tone - dipakai kartu EpicSehat di Akun. */
  flat?: boolean;
  /** Gradasi khusus yang menggantikan gradasi warna tone. */
  background?: string;
}) {
  const background = props.flat ? { backgroundColor: colors.surface } : { backgroundImage: props.background ?? props.tone.gradient };
  const body = (
    <>
    <View style={styles.cardRow}>
      <View style={styles.cardBody}>
        {props.title || props.badge ? (
          <View style={styles.cardHeader}>
            {props.title ? <Text style={[styles.cardTitle, { color: props.tone.ink }]}>{props.title}</Text> : null}
            {props.badge ? (
              <View style={[styles.badge, { backgroundColor: props.tone.track }]}>
                <Text style={[styles.badgeText, { color: props.tone.ink }]}>{props.badge}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {props.children}
      </View>
      {props.icon ? (
        <View style={[styles.iconWrap, { backgroundColor: '#ffffffb3' }]}>
          <Icon name={props.icon} size={34} color={props.tone.accent} />
        </View>
      ) : null}
    </View>
    {props.footer}
    </>
  );

  if (!props.onPress) return <View style={[styles.card, background]}>{body}</View>;
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${props.title ?? 'Kartu'}, buka detail`}
      style={({ pressed }) => [styles.card, background, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

/** Angka utama kartu dengan satuan kecil di sampingnya. */
export function BigValue(props: { value: string; unit?: string; tone: Tone }) {
  return (
    <View style={styles.bigRow}>
      <Text style={[styles.bigValue, { color: props.tone.ink }]}>{props.value}</Text>
      {props.unit ? <Text style={styles.bigUnit}>{props.unit}</Text> : null}
    </View>
  );
}

export function Subtitle(props: { children: ReactNode; center?: boolean }) {
  return <Text style={[styles.subtitle, props.center && styles.subtitleCenter]}>{props.children}</Text>;
}

export function Stats(props: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.stats}>
      {props.items.map((item) => (
        <View key={item.label} style={styles.stat}>
          <Text style={styles.statValue}>{item.value}</Text>
          <Text style={styles.statLabel}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Batang kemajuan menuju target; `value` antara 0 dan 1. */
export function ProgressBar(props: { value: number; tone: Tone; caption?: string }) {
  const ratio = Math.max(0, Math.min(1, props.value));
  return (
    <View style={styles.progressWrap}>
      <View style={[styles.progressTrack, { backgroundColor: props.tone.track }]}>
        <View style={[styles.progressFill, { width: `${ratio * 100}%`, backgroundColor: props.tone.accent }]} />
      </View>
      {props.caption ? <Text style={styles.caption}>{props.caption}</Text> : null}
    </View>
  );
}

const CHART_HEIGHT = 120;

/**
 * Grafik batang sepanjang hari. `values` berisi satu nilai per slot waktu
 * (null = tidak ada data); `floor` dan `ceiling` menentukan skala vertikal.
 */
export function DayBars(props: { values: (number | null)[]; tone: Tone; floor?: number; ceiling?: number }) {
  const present = props.values.filter((v): v is number => v !== null);
  if (present.length === 0) return <Text style={styles.empty}>Belum ada data untuk hari ini.</Text>;
  const floor = props.floor ?? Math.max(0, Math.min(...present) * 0.8);
  const ceiling = Math.max(props.ceiling ?? Math.max(...present), floor + 1);
  return (
    <View style={styles.chartWrap}>
      <View style={styles.chartScale}>
        <Text style={styles.axisLabel}>{Math.round(ceiling)}</Text>
        <Text style={styles.axisLabel}>{Math.round(floor)}</Text>
      </View>
      <View style={styles.chartArea}>
        <View style={styles.chart}>
          {props.values.map((value, index) => (
            <View key={index} style={styles.barSlot}>
              <View
                style={[
                  styles.bar,
                  value === null
                    ? { height: 2, backgroundColor: props.tone.track }
                    : {
                        height: Math.max(3, ((value - floor) / (ceiling - floor)) * CHART_HEIGHT),
                        backgroundColor: props.tone.accent,
                      },
                ]}
              />
            </View>
          ))}
        </View>
        <View style={styles.axis}>
          {['00', '06', '12', '18', '24'].map((label) => (
            <Text key={label} style={styles.axisLabel}>
              {label}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}

export interface CompareBar {
  label: string;
  value: number | null;
  highlight: boolean;
}

/** Diagram perbandingan antar hari: satu batang per hari, hari ini disorot. */
export function CompareBars(props: { bars: CompareBar[]; tone: Tone; floor?: number; decimals?: number }) {
  const present = props.bars.map((b) => b.value).filter((v): v is number => v !== null);
  const floor = props.floor ?? 0;
  const ceiling = Math.max(...present, floor + 1);
  const format = (value: number) =>
    value.toLocaleString('id-ID', { minimumFractionDigits: props.decimals ?? 0, maximumFractionDigits: props.decimals ?? 0 });
  return (
    <View style={styles.compare}>
      {props.bars.map((bar) => (
        <View key={bar.label} style={styles.compareSlot}>
          <Text style={[styles.compareValue, bar.highlight && { color: props.tone.ink, fontFamily: inter.bold }]}>
            {bar.value === null ? '–' : format(bar.value)}
          </Text>
          <View style={styles.compareTrack}>
            <View
              style={{
                width: '62%',
                borderRadius: 6,
                height: bar.value === null ? 2 : Math.max(4, ((bar.value - floor) / (ceiling - floor)) * CHART_HEIGHT),
                backgroundColor: bar.highlight ? props.tone.accent : props.tone.track,
              }}
            />
          </View>
          <Text style={[styles.compareLabel, bar.highlight && { color: props.tone.ink, fontFamily: inter.bold }]}>
            {bar.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export interface TimelineSegment {
  key: string;
  minutes: number;
  color: string;
}

/** Garis waktu satu malam: tiap ruas selebar lamanya, diwarnai menurut tahap tidur. */
export function StageTimeline(props: {
  segments: TimelineSegment[];
  startLabel: string;
  endLabel: string;
  legend: { label: string; color: string }[];
}) {
  return (
    <View style={styles.timelineWrap}>
      <View style={styles.timeline}>
        {props.segments.map((segment) => (
          <View key={segment.key} style={{ flex: segment.minutes, backgroundColor: segment.color }} />
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisLabel}>{props.startLabel}</Text>
        <Text style={styles.axisLabel}>{props.endLabel}</Text>
      </View>
      <View style={styles.legend}>
        {props.legend.map((item) => (
          <View key={item.label} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: item.color }]} />
            <Text style={styles.legendText}>{item.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Note(props: { children: ReactNode }) {
  return <Text style={styles.note}>{props.children}</Text>;
}

export function Button(props: {
  label: string;
  onPress: () => void;
  tone?: Tone;
  variant?: 'solid' | 'outline';
  icon?: IconName;
  disabled?: boolean;
  /** Override warna teks/ikon (default navy). */
  textColor?: string;
  /** Tombol kecil selebar isinya, di tengah. */
  compact?: boolean;
  /** Lebar minimum, untuk melebarkan tombol compact. */
  minWidth?: number;
}) {
  const solid = (props.variant ?? 'solid') === 'solid';
  // Standar: mint-button (solid) dan white-button (outline). Tone metrik non-biru tetap memakai warnanya sendiri.
  const accent = props.tone?.accent;
  const standard = !accent || accent === tones.spo2.accent || accent === tones.neutral.accent;
  const ink = props.textColor ?? (standard ? brand.navy : solid ? '#ffffff' : accent);
  const surface = solid
    ? { backgroundColor: standard ? brand.mint : accent }
    : { borderWidth: 1.5, borderColor: standard ? brand.mint : accent, backgroundColor: '#ffffff' };
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        props.compact && styles.buttonCompact,
        props.minWidth !== undefined && { minWidth: props.minWidth },
        surface,
        (props.disabled || pressed) && styles.dim,
      ]}
    >
      {props.icon ? <Icon name={props.icon} size={18} color={ink} /> : null}
      <Text style={[styles.buttonText, { color: ink }, props.icon ? { marginLeft: 8 } : null]}>{props.label}</Text>
    </Pressable>
  );
}

export interface SegmentOption {
  key: string;
  label: string;
}

/**
 * Pilihan rentang waktu bergaya slider: jalur abu-abu dengan penanda mint yang
 * bergeser ke pilihan aktif. Sengaja berbeda dari tombol parameter di atasnya.
 */
export function SegmentedSlider(props: {
  options: SegmentOption[];
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
  /** Warna parameter yang dipilih: penanda memakai accent, jalur memakai track. */
  tone?: Tone;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const index = Math.max(
    0,
    props.options.findIndex((option) => option.key === props.value),
  );
  const slot = trackWidth > 0 ? (trackWidth - SLIDER_PAD * 2) / props.options.length : 0;
  const offset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(offset, { toValue: index * slot, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
  }, [index, slot, offset]);

  return (
    <View
      style={[styles.sliderTrack, props.tone && { backgroundColor: props.tone.track }, props.disabled && styles.dim]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      {slot > 0 ? (
        <Animated.View
          style={[
            styles.sliderThumb,
            props.tone && { backgroundColor: props.tone.accent },
            { width: slot, transform: [{ translateX: offset }] },
          ]}
        />
      ) : null}
      {props.options.map((option) => {
        const active = option.key === props.value;
        return (
          <Pressable
            key={option.key}
            onPress={() => props.onChange(option.key)}
            disabled={props.disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={styles.sliderItem}
          >
            <Text
              style={[
                styles.sliderText,
                active && styles.sliderTextActive,
                active && props.tone && { color: '#ffffff' },
              ]}
            >{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const SLIDER_PAD = 4;

const EPICSEHAT_URL = 'https://epicsehat.com';

export function Footer() {
  return (
    <View style={styles.footer}>
      <Text style={styles.footerLead}>Ingin dipantau tim medis khusus?</Text>
      <Text style={styles.footerText}>
        Daftar ke EpicSehat untuk layanan pemantauan kesehatan oleh tim medis.
      </Text>
      <Pressable
        onPress={() => void Linking.openURL(EPICSEHAT_URL)}
        accessibilityRole="link"
        style={({ pressed }) => [styles.footerLink, pressed && styles.dim]}
      >
        <Text style={styles.footerLinkText}>Daftar di epicsehat.com</Text>
        <Icon name="open-in-new" size={15} color="#1c6dd0" />
      </Pressable>
    </View>
  );
}

/** Kartu placeholder bergaris putus-putus (Sehat, Jurnal, Setting): tempat info tambahan yang belum ada isinya. */
export function PlaceholderNote(props: { text?: string; lines?: string[] }) {
  const lines = props.lines?.filter((line) => line.trim() !== '') ?? [];
  return (
    <View style={styles.placeholder}>
      <Icon name="information-outline" size={18} color={colors.faint} />
      <View style={styles.placeholderBody}>
        {lines.length > 0 ? (
          lines.map((line, index) => (
            <Text key={index} style={styles.placeholderText}>
              {line}
            </Text>
          ))
        ) : (
          <Text style={styles.placeholderText}>{props.text ?? 'Info tambahan akan tampil di sini.'}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  subtitleCenter: { textAlign: 'center' },
  placeholder: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginTop: 14,
  },
  placeholderBody: { flex: 1, marginLeft: 8 },
  placeholderText: { fontFamily: inter.regular, fontSize: 12, color: colors.faint, lineHeight: 17 },
  card: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0px 6px 16px rgba(16, 36, 62, 0.07)',
  },
  pressed: { opacity: 0.75 },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  cardBody: { flex: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 },
  cardTitle: { fontSize: 15, letterSpacing: -0.24, fontFamily: inter.bold, marginRight: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 11, letterSpacing: 0.07, fontFamily: inter.semibold },
  iconWrap: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  bigRow: { flexDirection: 'row', alignItems: 'flex-end' },
  bigValue: { fontSize: 38, letterSpacing: 0.37, fontFamily: inter.bold, lineHeight: 44 },
  bigUnit: { fontFamily: inter.regular, fontSize: 15, letterSpacing: -0.24, color: colors.muted, marginLeft: 6, marginBottom: 6 },
  subtitle: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, marginTop: 2, lineHeight: 18 },
  stats: { flexDirection: 'row', marginTop: 14 },
  stat: { flex: 1 },
  statValue: { fontSize: 16, letterSpacing: -0.32, fontFamily: inter.bold, color: colors.ink },
  statLabel: { fontFamily: inter.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  progressWrap: { marginTop: 14 },
  progressTrack: { height: 12, borderRadius: 6, overflow: 'hidden' },
  progressFill: { height: 12, borderRadius: 6 },
  caption: { fontFamily: inter.regular, fontSize: 12, color: colors.muted, marginTop: 5 },
  chartWrap: { flexDirection: 'row', marginTop: 16 },
  chartScale: { height: CHART_HEIGHT, justifyContent: 'space-between', marginRight: 6, alignItems: 'flex-end' },
  chartArea: { flex: 1 },
  chart: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end' },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: CHART_HEIGHT },
  bar: { width: '70%', minWidth: 2, borderRadius: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  axisLabel: { fontFamily: inter.regular, fontSize: 10, letterSpacing: 0.07, color: colors.faint },
  compare: { flexDirection: 'row', marginTop: 16 },
  compareSlot: { flex: 1, alignItems: 'center' },
  compareValue: { fontFamily: inter.regular, fontSize: 10, letterSpacing: 0.07, color: colors.muted, marginBottom: 4 },
  compareTrack: { height: CHART_HEIGHT, justifyContent: 'flex-end', alignItems: 'center', alignSelf: 'stretch' },
  compareLabel: { fontFamily: inter.regular, fontSize: 10, letterSpacing: 0.07, color: colors.muted, marginTop: 6 },
  timelineWrap: { marginTop: 16 },
  timeline: { flexDirection: 'row', height: 28, borderRadius: 8, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginRight: 14, marginBottom: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 3, marginRight: 5 },
  legendText: { fontFamily: inter.regular, fontSize: 11, letterSpacing: 0.07, color: colors.muted },
  empty: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, marginTop: 14 },
  note: { fontFamily: inter.regular, fontSize: 12, color: colors.muted, marginTop: 10, lineHeight: 17 },
  button: {
    flexDirection: 'row',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  buttonCompact: { alignSelf: 'center', paddingVertical: 7, paddingHorizontal: 18, borderRadius: 12 },
  dim: { opacity: 0.5 },
  buttonText: { fontSize: 15, letterSpacing: -0.24, fontFamily: inter.bold },
  sliderTrack: {
    flexDirection: 'row',
    backgroundColor: '#e4e8ef',
    borderRadius: 999,
    padding: SLIDER_PAD,
    marginBottom: 12,
  },
  sliderThumb: {
    position: 'absolute',
    top: SLIDER_PAD,
    bottom: SLIDER_PAD,
    left: SLIDER_PAD,
    borderRadius: 999,
    backgroundColor: brand.mint,
    boxShadow: '0px 2px 6px rgba(16, 36, 62, 0.15)',
  },
  sliderItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 5 },
  sliderText: { fontSize: 12, fontFamily: inter.semibold, color: colors.muted },
  sliderTextActive: { color: brand.navy, fontFamily: inter.bold },
  footer: { marginTop: 18, paddingTop: 18, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'center' },
  footerLead: { fontSize: 15, letterSpacing: -0.24, fontFamily: inter.bold, color: colors.ink, textAlign: 'center' },
  footerText: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, textAlign: 'center', marginTop: 4, lineHeight: 19 },
  footerLink: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingVertical: 6 },
  footerLinkText: { fontSize: 14, letterSpacing: -0.16, fontFamily: inter.bold, color: '#1c6dd0', marginRight: 6 },
});
