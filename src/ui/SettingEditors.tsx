import type { ReactNode } from 'react';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from './components';
import { brand, colors, tones } from './theme';
import { inter } from './typography';

const mintTone = { ...tones.neutral, accent: brand.mint };

function Dialog(props: { title: string; lead?: string; onCancel: () => void; children: ReactNode }) {
  return (
    <Modal transparent animationType="fade" onRequestClose={props.onCancel} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={props.onCancel} accessibilityLabel="Tutup" />
        <View style={styles.dialog}>
          <Text style={styles.title}>{props.title}</Text>
          {props.lead ? <Text style={styles.lead}>{props.lead}</Text> : null}
          {props.children}
        </View>
      </View>
    </Modal>
  );
}

export interface EditorField {
  key: string;
  label: string;
  initial: string;
  placeholder?: string;
}

/**
 * Dialog isian angka (satu atau beberapa kolom). `validate` mengembalikan pesan
 * galat (ditampilkan, Simpan tidak jalan) atau null bila semuanya valid.
 * Dipasang hanya saat dibuka, sehingga isian awal selalu dari nilai terbaru.
 */
export function NumberFieldsDialog(props: {
  title: string;
  lead?: string;
  fields: EditorField[];
  validate: (texts: Record<string, string>) => string | null;
  onSave: (texts: Record<string, string>) => void;
  onCancel: () => void;
  /** Tombol tambahan yang mengisi ulang kolom, mis. "Perkirakan dari tinggi badan" atau "Kembalikan bawaan". */
  shortcut?: { label: string; compute: (texts: Record<string, string>) => Record<string, string> | null };
}) {
  const [texts, setTexts] = useState<Record<string, string>>(
    Object.fromEntries(props.fields.map((field) => [field.key, field.initial])),
  );
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const problem = props.validate(texts);
    if (problem) setError(problem);
    else props.onSave(texts);
  };

  return (
    <Dialog title={props.title} lead={props.lead} onCancel={props.onCancel}>
      {props.fields.map((field) => (
        <View key={field.key} style={styles.field}>
          <Text style={styles.label}>{field.label}</Text>
          <TextInput
            value={texts[field.key]}
            onChangeText={(text) => {
              setTexts((previous) => ({ ...previous, [field.key]: text }));
              setError(null);
            }}
            placeholder={field.placeholder}
            placeholderTextColor={colors.faint}
            keyboardType="decimal-pad"
            style={styles.input}
            accessibilityLabel={field.label}
          />
        </View>
      ))}
      {props.shortcut ? (
        <Pressable
          onPress={() => {
            const next = props.shortcut?.compute(texts);
            if (next) {
              setTexts(next);
              setError(null);
            }
          }}
          hitSlop={8}
          style={styles.shortcut}
          accessibilityRole="button"
        >
          <Text style={styles.shortcutText}>{props.shortcut.label}</Text>
        </Pressable>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button label="Batal" onPress={props.onCancel} tone={tones.neutral} variant="outline" />
        </View>
        <View style={styles.action}>
          <Button label="Simpan" onPress={save} tone={mintTone} textColor={brand.navy} />
        </View>
      </View>
    </Dialog>
  );
}

/** Dialog pilih satu dari beberapa; memilih langsung menyimpan. */
export function ChoiceDialog<T extends string>(props: {
  title: string;
  options: { value: T; label: string }[];
  selected: T | null;
  onSelect: (value: T) => void;
  onCancel: () => void;
}) {
  return (
    <Dialog title={props.title} onCancel={props.onCancel}>
      <View style={styles.choices}>
        {props.options.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => props.onSelect(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: props.selected === option.value }}
            style={[styles.choice, props.selected === option.value && styles.choiceActive]}
          >
            <Text style={styles.choiceText}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(16, 36, 62, 0.45)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: colors.surface, borderRadius: 22, padding: 20 },
  title: { fontSize: 18, letterSpacing: -0.15, fontFamily: inter.bold, color: brand.navy },
  lead: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, lineHeight: 19, marginTop: 6 },
  field: { marginTop: 14 },
  label: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: colors.ink, marginBottom: 6 },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: inter.regular, fontSize: 17, letterSpacing: -0.41,
    color: colors.ink,
  },
  shortcut: { alignSelf: 'flex-start', marginTop: 12, paddingVertical: 4 },
  shortcutText: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: '#1c6dd0' },
  error: { fontFamily: inter.regular, fontSize: 12, color: colors.danger, marginTop: 10, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  action: { flex: 1 },
  choices: { flexDirection: 'row', gap: 12, marginTop: 16 },
  choice: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 20,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceActive: { backgroundColor: brand.mint, borderColor: brand.navy },
  choiceText: { fontSize: 16, letterSpacing: -0.32, fontFamily: inter.bold, color: brand.navy },
});
