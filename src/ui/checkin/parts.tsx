import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { ScreenHeader } from '../settingParts';
import { brand, colors } from '../theme';
import { inter } from '../typography';

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Page(props: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScreenHeader title={props.title} onBack={props.onBack} />
      <View style={styles.body}>{props.children}</View>
    </ScrollView>
  );
}

export function Field(props: TextInputProps & { label: string; unit?: string | null }) {
  const { label, unit, style, ...input } = props;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{unit ? `${label} (${unit})` : label}</Text>
      <TextInput
        placeholderTextColor={colors.faint}
        accessibilityLabel={label}
        style={[styles.input, input.multiline && styles.multiline, style]}
        {...input}
      />
    </View>
  );
}

/** Kotak hasil: hijau untuk tersimpan, merah untuk peringatan/galat. */
export function Notice(props: { tone: 'ok' | 'alert' | 'info'; text: string }) {
  return (
    <View
      style={[styles.notice, props.tone === 'ok' && styles.ok, props.tone === 'alert' && styles.alert]}
      accessibilityRole={props.tone === 'alert' ? 'alert' : undefined}
    >
      <Text style={styles.noticeText}>{props.text}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 140 },
  body: { marginTop: 12, gap: 12 },
  field: { gap: 6 },
  label: { fontFamily: inter.semibold, fontSize: 13, color: colors.ink },
  input: {
    fontFamily: inter.regular,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  hint: { fontFamily: inter.regular, fontSize: 13, lineHeight: 19, color: colors.faint },
  heading: { fontFamily: inter.bold, fontSize: 16, color: brand.navy },
  notice: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 14 },
  ok: { borderColor: brand.mint, backgroundColor: '#f4fffb' },
  alert: { borderColor: colors.danger },
  noticeText: { fontFamily: inter.regular, fontSize: 14, lineHeight: 21, color: colors.ink },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  rowLabel: { fontFamily: inter.regular, fontSize: 14, color: colors.faint },
  rowValue: { fontFamily: inter.semibold, fontSize: 14, color: colors.ink },
});
