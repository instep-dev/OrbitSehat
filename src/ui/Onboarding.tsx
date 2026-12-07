import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { APP_NAME } from '../branding';
import { defaultStepLengthCm, type Gender, type UserProfile } from '../domain/profileRules';
import { Button, Icon } from './components';
import {
  birthYearState,
  bodyStepCanContinue,
  parseNumberInput,
  stepLengthState,
  type OnboardingStep,
} from './onboardingModel';
import { brand, colors, tones } from './theme';

const mintTone = { ...tones.neutral, accent: brand.mint };

/**
 * Onboarding pertama kali: profil singkat (disimpan hanya di ponsel) lalu izin
 * Bluetooth. Langkah dipegang pemanggil (`step`) supaya tombol kembali Android
 * bisa mundur selangkah - lihat backAction() di navigation.ts. Setiap langkah
 * profil bisa dilewati; yang dilewati tetap kosong dan bisa diisi di Setting.
 */
export function Onboarding(props: {
  step: OnboardingStep;
  steps: OnboardingStep[];
  onStepChange: (step: OnboardingStep) => void;
  initial: UserProfile;
  /** Minta izin Bluetooth sistem; true bila diberikan. */
  onRequestBluetooth: () => Promise<boolean>;
  onFinish: (draft: Partial<UserProfile>) => void;
}) {
  const [gender, setGender] = useState<Gender | null>(props.initial.gender);
  const [birthYearText, setBirthYearText] = useState(props.initial.birthYear?.toString() ?? '');
  const [weightText, setWeightText] = useState(props.initial.weightKg?.toString() ?? '');
  const [heightText, setHeightText] = useState(props.initial.heightCm?.toString() ?? '');
  const [stepText, setStepText] = useState(props.initial.stepLengthCm?.toString() ?? '');
  const [bluetooth, setBluetooth] = useState<'granted' | 'denied' | null>(null);
  const [asking, setAsking] = useState(false);

  const index = props.steps.indexOf(props.step);
  const isLast = index === props.steps.length - 1;

  // Perkiraan panjang langkah dari tinggi badan, hanya bila belum diisi.
  useEffect(() => {
    if (props.step !== 'stepLength' || stepText !== '') return;
    const height = parseNumberInput(heightText);
    if (height !== null) setStepText(String(defaultStepLengthCm(height, gender)));
    // Hanya saat masuk ke langkah ini.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.step]);

  const finish = () => {
    const draft: Partial<UserProfile> = {};
    if (gender) draft.gender = gender;
    if (birthYearState(birthYearText) === 'valid') draft.birthYear = parseNumberInput(birthYearText) ?? undefined;
    const weight = parseNumberInput(weightText);
    if (weight !== null) draft.weightKg = weight;
    const height = parseNumberInput(heightText);
    if (height !== null) draft.heightCm = height;
    if (stepLengthState(stepText) === 'valid') draft.stepLengthCm = parseNumberInput(stepText) ?? undefined;
    props.onFinish(draft);
  };

  const next = () => {
    if (isLast) finish();
    else props.onStepChange(props.steps[index + 1]);
  };

  const skip = () => {
    // Yang dilewati dikosongkan, supaya isian setengah jadi tidak ikut tersimpan.
    if (props.step === 'gender') setGender(null);
    if (props.step === 'birthYear') setBirthYearText('');
    if (props.step === 'body') {
      setWeightText('');
      setHeightText('');
    }
    if (props.step === 'stepLength') setStepText('');
    next();
  };

  const askBluetooth = async () => {
    setAsking(true);
    try {
      setBluetooth((await props.onRequestBluetooth()) ? 'granted' : 'denied');
    } finally {
      setAsking(false);
    }
  };

  const back = index > 0 ? () => props.onStepChange(props.steps[index - 1]) : null;

  let title = '';
  let lead = '';
  let body: ReactNode = null;
  let canContinue = true;
  let primaryLabel = isLast ? 'Selesai' : 'Lanjut';
  let skippable = true;

  switch (props.step) {
    case 'welcome':
      title = `Selamat datang di ${APP_NAME}`;
      lead =
        'Beberapa pertanyaan singkat membantu menyesuaikan tampilan. Semua jawaban hanya tersimpan di ponsel Anda dan bisa diubah kapan saja di Setting.';
      primaryLabel = 'Mulai';
      skippable = false;
      break;
    case 'gender':
      title = 'Jenis kelamin';
      lead = 'Dipakai untuk menyesuaikan tampilan dan perkiraan panjang langkah.';
      canContinue = gender !== null;
      body = (
        <View style={styles.choices}>
          {(
            [
              ['male', 'Pria'],
              ['female', 'Wanita'],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              onPress={() => setGender(value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: gender === value }}
              style={[styles.choice, gender === value && styles.choiceActive]}
            >
              <Text style={styles.choiceText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      );
      break;
    case 'birthYear': {
      title = 'Tahun lahir';
      lead = 'Dipakai sebagai konteks usia saat menilai data kesehatan Anda.';
      const state = birthYearState(birthYearText);
      canContinue = state === 'valid';
      body = (
        <Field
          label="Tahun lahir"
          value={birthYearText}
          onChange={setBirthYearText}
          placeholder="mis. 1990"
          maxLength={4}
          invalid={state === 'invalid'}
          error="Masukkan tahun lahir 4 digit yang valid."
        />
      );
      break;
    }
    case 'body':
      title = 'Berat dan tinggi badan';
      lead = 'Isi salah satu atau keduanya.';
      canContinue = bodyStepCanContinue(weightText, heightText);
      body = (
        <>
          <Field
            label="Berat badan (kg)"
            value={weightText}
            onChange={setWeightText}
            placeholder="mis. 60"
            invalid={weightText.trim() !== '' && !bodyStepCanContinue(weightText, '')}
            error="Berat badan harus antara 20 dan 300 kg."
          />
          <Field
            label="Tinggi badan (cm)"
            value={heightText}
            onChange={setHeightText}
            placeholder="mis. 165"
            invalid={heightText.trim() !== '' && !bodyStepCanContinue('', heightText)}
            error="Tinggi badan harus antara 80 dan 250 cm."
          />
        </>
      );
      break;
    case 'stepLength': {
      title = 'Panjang langkah';
      lead = 'Perkiraan dari tinggi badan Anda. Ubah bila Anda tahu panjang langkah sebenarnya.';
      const state = stepLengthState(stepText);
      canContinue = state === 'valid';
      body = (
        <Field
          label="Panjang langkah (cm)"
          value={stepText}
          onChange={setStepText}
          placeholder="mis. 70"
          invalid={state === 'invalid'}
          error="Panjang langkah harus antara 20 dan 150 cm."
        />
      );
      break;
    }
    case 'bluetooth':
      title = 'Izin Bluetooth';
      lead = `${APP_NAME} memakai Bluetooth untuk mencari dan membaca data dari perangkat Anda. Langkah berikutnya: memasangkan perangkat.`;
      primaryLabel = 'Selesai dan pasangkan perangkat';
      skippable = false;
      body = (
        <>
          <Button
            label={asking ? 'Meminta izin...' : 'Izinkan Bluetooth'}
            icon="bluetooth"
            onPress={() => void askBluetooth()}
            disabled={asking || bluetooth === 'granted'}
            tone={mintTone}
            textColor={brand.navy}
          />
          {bluetooth === 'granted' ? <Text style={styles.ok}>Izin diberikan.</Text> : null}
          {bluetooth === 'denied' ? (
            <Text style={styles.warn}>
              Izin belum diberikan. Anda tetap bisa lanjut, tetapi perangkat baru bisa dicari setelah izin diizinkan
              lewat pengaturan sistem.
            </Text>
          ) : null}
        </>
      );
      break;
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.topRow}>
        {back ? (
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kembali">
            <Icon name="arrow-left" size={26} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={styles.backSpacer} />
        )}
        <Text style={styles.progress}>
          Langkah {index + 1} dari {props.steps.length}
        </Text>
      </View>

      <Text style={styles.title}>{title}</Text>
      <Text style={styles.lead}>{lead}</Text>
      <View style={styles.body}>{body}</View>

      <View style={styles.actions}>
        <Button
          label={primaryLabel}
          onPress={next}
          disabled={!canContinue}
          tone={mintTone}
          textColor={brand.navy}
        />
        {skippable ? (
          <Pressable onPress={skip} hitSlop={10} accessibilityRole="button" style={styles.skip}>
            <Text style={styles.skipText}>Lewati</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  invalid: boolean;
  error: string;
  maxLength?: number;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor={colors.faint}
        keyboardType="decimal-pad"
        maxLength={props.maxLength}
        style={[styles.input, props.invalid && styles.inputInvalid]}
        accessibilityLabel={props.label}
      />
      {props.invalid ? <Text style={styles.error}>{props.error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backSpacer: { width: 26, height: 26 },
  progress: { fontSize: 12, fontWeight: '700', color: colors.muted },
  title: { fontSize: 26, fontWeight: '800', color: brand.navy, marginTop: 28 },
  lead: { fontSize: 14, color: colors.muted, lineHeight: 21, marginTop: 8 },
  body: { marginTop: 24 },
  choices: { flexDirection: 'row', gap: 12 },
  choice: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 22,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceActive: { backgroundColor: brand.mint, borderColor: brand.navy },
  choiceText: { fontSize: 17, fontWeight: '700', color: brand.navy },
  field: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    color: colors.ink,
  },
  inputInvalid: { borderColor: colors.danger },
  error: { fontSize: 12, color: colors.danger, marginTop: 4 },
  ok: { fontSize: 13, fontWeight: '700', color: tones.activity.accent, marginTop: 12 },
  warn: { fontSize: 13, color: tones.stress.ink, lineHeight: 19, marginTop: 12 },
  actions: { marginTop: 28 },
  skip: { alignSelf: 'center', marginTop: 14, paddingVertical: 6 },
  skipText: { fontSize: 14, color: colors.muted, textDecorationLine: 'underline' },
});
