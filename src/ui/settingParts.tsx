import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './components';
import type { IconName } from './metrics';
import { brand, colors } from './theme';

/** Kartu putih dengan judul; isinya biasanya deretan MenuRow. */
export function SettingCard(props: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{props.title}</Text>
      {props.children}
    </View>
  );
}

/** Satu baris menu: ikon, judul, nilai di kanan (opsional), dan panah bila bisa ditekan. */
export function MenuRow(props: {
  icon: IconName;
  title: string;
  value?: string;
  /** Warna nilai, mis. untuk status izin. */
  valueColor?: string;
  onPress?: () => void;
  disabled?: boolean;
  /** Tanpa garis pemisah di atas (baris pertama kartu). */
  first?: boolean;
}) {
  const body = (
    <>
      <View style={styles.rowIcon}>
        <Icon name={props.icon} size={18} color={brand.navy} />
      </View>
      <Text style={[styles.rowTitle, props.disabled && styles.rowDisabled]} numberOfLines={2}>
        {props.title}
      </Text>
      {props.value ? (
        <Text style={[styles.rowValue, props.valueColor ? { color: props.valueColor } : null]} numberOfLines={2}>
          {props.value}
        </Text>
      ) : null}
      {props.onPress && !props.disabled ? <Icon name="chevron-right" size={20} color={colors.faint} /> : null}
    </>
  );
  const rowStyle = [styles.row, !props.first && styles.rowDivider];
  if (!props.onPress || props.disabled) return <View style={rowStyle}>{body}</View>;
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.value ? `${props.title}, ${props.value}` : props.title}
      style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

/**
 * Bagian info tanpa kartu (latar polos): judul kecil lalu paragraf. Dipakai
 * Info Layanan di tab Sehat dan Info & Catatan di Setting.
 */
export function InfoSection(props: { title: string; lines: string[]; emptyText: string; minHeight?: number }) {
  return (
    <View style={[styles.info, props.minHeight ? { minHeight: props.minHeight } : null]}>
      <Text style={styles.infoTitle}>{props.title}</Text>
      {props.lines.length === 0 ? (
        <Text style={styles.infoEmpty}>{props.emptyText}</Text>
      ) : (
        props.lines.map((line, index) => (
          <Text key={index} style={styles.infoLine}>
            {line}
          </Text>
        ))
      )}
    </View>
  );
}

/** Kepala layar bagian dalam (Pengukuran Otomatis, Tentang): tombol kembali dan judul. */
export function ScreenHeader(props: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={props.onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kembali">
        <Icon name="arrow-left" size={26} color={colors.ink} />
      </Pressable>
      <Text style={styles.headerTitle}>{props.title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '0px 6px 16px rgba(16, 36, 62, 0.07)',
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: brand.navy, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, minHeight: 48 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e7fdf5',
    marginRight: 12,
  },
  rowTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  rowDisabled: { color: colors.faint },
  rowValue: { fontSize: 13, color: colors.muted, marginLeft: 8, marginRight: 4, maxWidth: '45%', textAlign: 'right' },
  info: { paddingHorizontal: 4, paddingVertical: 8, marginBottom: 14 },
  infoTitle: { fontSize: 13, fontWeight: '800', color: colors.muted, marginBottom: 6 },
  infoEmpty: { fontSize: 13, color: colors.faint, lineHeight: 19 },
  infoLine: { fontSize: 13, color: colors.muted, lineHeight: 19, paddingVertical: 3 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, marginLeft: 12 },
});
