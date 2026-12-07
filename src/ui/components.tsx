import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ElementRef, ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { APP_NAME, DEVELOPER_NAME } from '../branding';
import type { IconName } from './metrics';
import { brand, colors, type Tone } from './theme';

export function Icon(props: { name: IconName; size: number; color: string }) {
  return <MaterialCommunityIcons name={props.name} size={props.size} color={props.color} />;
}

/** Kartu bergradasi. Dengan `icon`, ikon metrik tampil di sisi kanan; dengan `onPress`, kartu bisa ditekan. */
export function Card(props: {
  tone: Tone;
  title: string;
  badge?: string;
  icon?: IconName;
  onPress?: () => void;
  /** Tampil selebar kartu di bawah isi, mis. tombol aksi. */
  footer?: ReactNode;
  children: ReactNode;
  /** true = latar polos (colors.surface), bukan gradasi warna tone - dipakai kartu EpicSehat di Akun. */
  flat?: boolean;
}) {
  const background = props.flat ? { backgroundColor: colors.surface } : { backgroundImage: props.tone.gradient };
  const body = (
    <>
    <View style={styles.cardRow}>
      <View style={styles.cardBody}>
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: props.tone.ink }]}>{props.title}</Text>
          {props.badge ? (
            <View style={[styles.badge, { backgroundColor: props.tone.track }]}>
              <Text style={[styles.badgeText, { color: props.tone.ink }]}>{props.badge}</Text>
            </View>
          ) : null}
        </View>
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
      accessibilityLabel={`${props.title}, buka detail`}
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

export function Subtitle(props: { children: ReactNode }) {
  return <Text style={styles.subtitle}>{props.children}</Text>;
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
          <Text style={[styles.compareValue, bar.highlight && { color: props.tone.ink, fontWeight: '800' }]}>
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
          <Text style={[styles.compareLabel, bar.highlight && { color: props.tone.ink, fontWeight: '700' }]}>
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
  /** Override warna teks/ikon solid (default putih) - dipakai saat bg terang seperti mint. */
  textColor?: string;
}) {
  const accent = props.tone?.accent ?? '#1c6dd0';
  const solid = (props.variant ?? 'solid') === 'solid';
  const ink = props.textColor ?? (solid ? '#ffffff' : accent);
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        solid ? { backgroundColor: accent } : { borderWidth: 1.5, borderColor: accent, backgroundColor: '#ffffffaa' },
        (props.disabled || pressed) && styles.dim,
      ]}
    >
      {props.icon ? <Icon name={props.icon} size={18} color={ink} /> : null}
      <Text style={[styles.buttonText, { color: ink }, props.icon ? { marginLeft: 8 } : null]}>{props.label}</Text>
    </Pressable>
  );
}

export function Chip(props: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: props.active }}
      style={[styles.chip, props.active && styles.chipActive, props.disabled && !props.active && styles.dim]}
    >
      <Text style={[styles.chipText, props.active && styles.chipTextActive]}>{props.label}</Text>
    </Pressable>
  );
}

export interface DropdownOption {
  key: string;
  label: string;
}

/**
 * Pilihan parameter bergaya dropdown rounded-corner (dipakai tab Riwayat). Posisi
 * menu diukur dari tombol pemicu lewat measureInWindow, lalu digambar di atas lewat
 * Modal supaya tidak terpotong ScrollView pembungkusnya.
 */
export function Dropdown(props: { options: DropdownOption[]; value: string; onChange: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const triggerRef = useRef<ElementRef<typeof View>>(null);
  const selected = props.options.find((option) => option.key === props.value) ?? props.options[0];

  const openMenu = () => {
    triggerRef.current?.measureInWindow((x: number, y: number, width: number, height: number) =>
      setAnchor({ x, y, width, height }),
    );
    setOpen(true);
  };

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={openMenu}
        accessibilityRole="button"
        accessibilityLabel={`Pilih parameter, saat ini ${selected.label}`}
        style={styles.dropdownTrigger}
      >
        <Text style={styles.dropdownTriggerText}>{selected.label}</Text>
        <Icon name="chevron-down" size={18} color={colors.ink} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.dropdownBackdrop} onPress={() => setOpen(false)}>
          {anchor ? (
            <View
              style={[styles.dropdownMenu, { top: anchor.y + anchor.height + 6, left: anchor.x, minWidth: anchor.width }]}
            >
              {props.options.map((option) => {
                const active = option.key === selected.key;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => {
                      setOpen(false);
                      props.onChange(option.key);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.dropdownItem, active && styles.dropdownItemActive]}
                  >
                    <Text style={[styles.dropdownItemText, active && styles.dropdownItemTextActive]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </>
  );
}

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
      <Text style={styles.footerCredit}>
        {APP_NAME} dikembangkan oleh {DEVELOPER_NAME}.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
  cardTitle: { fontSize: 15, fontWeight: '700', marginRight: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  iconWrap: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  bigRow: { flexDirection: 'row', alignItems: 'flex-end' },
  bigValue: { fontSize: 38, fontWeight: '800', lineHeight: 44 },
  bigUnit: { fontSize: 15, color: colors.muted, marginLeft: 6, marginBottom: 6 },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2, lineHeight: 18 },
  stats: { flexDirection: 'row', marginTop: 14 },
  stat: { flex: 1 },
  statValue: { fontSize: 16, fontWeight: '700', color: colors.ink },
  statLabel: { fontSize: 12, color: colors.muted, marginTop: 1 },
  progressWrap: { marginTop: 14 },
  progressTrack: { height: 12, borderRadius: 6, overflow: 'hidden' },
  progressFill: { height: 12, borderRadius: 6 },
  caption: { fontSize: 12, color: colors.muted, marginTop: 5 },
  chartWrap: { flexDirection: 'row', marginTop: 16 },
  chartScale: { height: CHART_HEIGHT, justifyContent: 'space-between', marginRight: 6, alignItems: 'flex-end' },
  chartArea: { flex: 1 },
  chart: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end' },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: CHART_HEIGHT },
  bar: { width: '70%', minWidth: 2, borderRadius: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  axisLabel: { fontSize: 10, color: colors.faint },
  compare: { flexDirection: 'row', marginTop: 16 },
  compareSlot: { flex: 1, alignItems: 'center' },
  compareValue: { fontSize: 10, color: colors.muted, marginBottom: 4 },
  compareTrack: { height: CHART_HEIGHT, justifyContent: 'flex-end', alignItems: 'center', alignSelf: 'stretch' },
  compareLabel: { fontSize: 10, color: colors.muted, marginTop: 6 },
  timelineWrap: { marginTop: 16 },
  timeline: { flexDirection: 'row', height: 28, borderRadius: 8, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginRight: 14, marginBottom: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 3, marginRight: 5 },
  legendText: { fontSize: 11, color: colors.muted },
  empty: { fontSize: 13, color: colors.muted, marginTop: 14 },
  note: { fontSize: 12, color: colors.muted, marginTop: 10, lineHeight: 17 },
  button: {
    flexDirection: 'row',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  dim: { opacity: 0.5 },
  buttonText: { fontSize: 15, fontWeight: '700' },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: brand.mint, borderColor: brand.mint },
  chipText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  chipTextActive: { color: brand.navy },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    // ~20% lebih tinggi dari sebelumnya (11 -> 13).
    paddingVertical: 13,
  },
  dropdownTriggerText: { fontSize: 14, fontWeight: '700', color: colors.ink, marginRight: 10 },
  dropdownBackdrop: { flex: 1 },
  dropdownMenu: {
    position: 'absolute',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 6,
    boxShadow: '0px 12px 28px rgba(16, 36, 62, 0.2)',
  },
  dropdownItem: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12, marginHorizontal: 4 },
  dropdownItemActive: { backgroundColor: brand.mint },
  dropdownItemText: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  dropdownItemTextActive: { color: brand.navy, fontWeight: '800' },
  footer: { marginTop: 18, paddingTop: 18, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'center' },
  footerLead: { fontSize: 15, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  footerText: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 4, lineHeight: 19 },
  footerLink: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingVertical: 6 },
  footerLinkText: { fontSize: 14, fontWeight: '700', color: '#1c6dd0', marginRight: 6 },
  footerCredit: { fontSize: 10, color: colors.faint, marginTop: 14, textAlign: 'center' },
});
