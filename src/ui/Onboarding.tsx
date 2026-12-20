import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { APP_NAME } from '../branding';
import { defaultStepLengthCm, type Gender, type UserProfile } from '../domain/profileRules';
import { Button, Icon } from './components';
import type { IconName } from './metrics';
import {
  birthYearState,
  bodyStepCanContinue,
  parseNumberInput,
  stepLengthState,
  type OnboardingStep,
} from './onboardingModel';
import { brand, colors, tones } from './theme';
import { inter } from './typography';

const mintTone = { ...tones.neutral, accent: brand.mint };

// Ilustrasi sementara berupa ikon; diganti gambar saat asetnya siap.
const STEP_ICONS: Record<OnboardingStep, IconName> = {
  welcome: 'hand-wave-outline',
  gender: 'gender-male-female',
  birthYear: 'cake-variant-outline',
  body: 'scale-bathroom',
  stepLength: 'shoe-print',
  bluetooth: 'bluetooth-connect',
};

// Isian bawaan: nilai umum yang bisa langsung diterima atau diubah pengguna.
const DEFAULT_GENDER: Gender = 'male';
const DEFAULT_AGE_YEARS = 35;
const DEFAULT_WEIGHT_KG = 60;
const DEFAULT_HEIGHT_CM = 165;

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
  /** Alamat Privacy Policy dan Term of Use; null = belum tersedia. */
  privacyUrl: string | null;
  termsUrl: string | null;
  onOpenUrl: (url: string | null) => void;
  onFinish: (draft: Partial<UserProfile>) => void;
}) {
  const { height: screenHeight } = useWindowDimensions();
  // Tinggi area halaman yang terlihat (tanpa status bar dan tombol sistem). Diambil yang
  // terbesar supaya keyboard yang terbuka tidak memampatkan halaman - isinya cukup digulir.
  const [pageHeight, setPageHeight] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [gender, setGender] = useState<Gender | null>(props.initial.gender ?? DEFAULT_GENDER);
  const [birthYearText, setBirthYearText] = useState(
    (props.initial.birthYear ?? new Date().getFullYear() - DEFAULT_AGE_YEARS).toString(),
  );
  const [weightText, setWeightText] = useState((props.initial.weightKg ?? DEFAULT_WEIGHT_KG).toString());
  const [heightText, setHeightText] = useState((props.initial.heightCm ?? DEFAULT_HEIGHT_CM).toString());
  const [stepText, setStepText] = useState(props.initial.stepLengthCm?.toString() ?? '');
  // Perkiraan panjang langkah dihitung ulang saat masuk langkahnya, kecuali sudah diubah pengguna.
  const [stepEdited, setStepEdited] = useState(props.initial.stepLengthCm != null);
  const [bluetooth, setBluetooth] = useState<'granted' | 'denied' | null>(null);
  const [asking, setAsking] = useState(false);

  const index = props.steps.indexOf(props.step);
  const isLast = index === props.steps.length - 1;

  // Perkiraan panjang langkah dari tinggi badan, hanya bila belum diisi.
  useEffect(() => {
    if (props.step !== 'stepLength' || stepEdited) return;
    const height = parseNumberInput(heightText);
    setStepText(height !== null ? String(defaultStepLengthCm(height, gender)) : '');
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
    if (props.step === 'stepLength') {
      setStepText('');
      setStepEdited(true);
    }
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
      primaryLabel = 'Mulai';
      skippable = false;
      canContinue = agreed;
      body = (
        <Pressable
          onPress={() => setAgreed((value) => !value)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
          style={styles.agree}
        >
          <View style={[styles.checkbox, agreed && styles.checkboxOn]}>
            {agreed ? <Icon name="check" size={16} color={brand.navy} /> : null}
          </View>
          <Text style={styles.agreeText}>
            Saya menyetujui{' '}
            <Text style={styles.link} onPress={() => props.onOpenUrl(props.privacyUrl)}>
              Privacy Policy
            </Text>{' '}
            dan{' '}
            <Text style={styles.link} onPress={() => props.onOpenUrl(props.termsUrl)}>
              Term of Use
            </Text>{' '}
            {APP_NAME}.
          </Text>
        </Pressable>
      );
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
              style={[styles.choice, gender === value && (value === 'male' ? styles.choiceMale : styles.choiceFemale)]}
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
          onChange={(text) => {
            setStepText(text);
            setStepEdited(true);
          }}
          placeholder="mis. 70"
          invalid={state === 'invalid'}
          error="Panjang langkah harus antara 20 dan 150 cm."
        />
      );
      break;
    }
    case 'bluetooth':
      title = 'Setting Bluetooth';
      lead = `${APP_NAME} memakai Bluetooth untuk mencari dan membaca data dari perangkat Anda.`;
      primaryLabel = 'Pasangkan Perangkat';
      skippable = false;
      body = (
        <>
          <Button
            label={asking ? 'Memeriksa...' : 'Setting Bluetooth'}
            icon="cog-outline"
            onPress={() => void askBluetooth()}
            disabled={asking || bluetooth === 'granted'}
            tone={tones.neutral}
            variant="outline"
          />
          {bluetooth === 'granted' ? <Text style={styles.ok}>Izin diberikan.</Text> : null}
          {bluetooth === 'denied' ? (
            <Text style={styles.warn}>
              Izin belum diberikan. Anda tetap bisa lanjut, tetapi perangkat baru bisa dicari setelah izin diizinkan
              lewat pengaturan sistem.
            </Text>
          ) : null}
          {/* Ring Tasbih R1: riwayat di cincin terhapus setelah dibaca satu aplikasi (lihat src/bands/rwring). */}
          <Text style={styles.note}>Catatan: Jangan gunakan aplikasi RWFit bersamaan dengan aplikasi {APP_NAME}</Text>
        </>
      );
      break;
  }

  return (
    // Semua langkah setinggi area yang terlihat (bukan tinggi window), sehingga tinggi tiap langkah
    // sama dan tombol tidak terdorong ke balik tombol sistem Android; ilustrasi yang mengecil bila
    // isi langkah lebih banyak.
    <ScrollView
      onLayout={(event) => {
        const height = event.nativeEvent.layout.height;
        setPageHeight((current) => Math.max(current, height));
      }}
      contentContainerStyle={[styles.content, pageHeight > 0 && { height: pageHeight }]}
      keyboardShouldPersistTaps="handled"
    >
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

      {/* Ilustrasi mengisi sepertiga atas, sehingga label dan isian berada di sekitar dua pertiga tinggi layar. */}
      <View style={[styles.illustration, { height: (pageHeight || screenHeight) * 0.3 }]}>
        <View style={styles.illustrationCircle}>
          <Icon name={STEP_ICONS[props.step]} size={72} color={brand.navy} />
        </View>
      </View>

      <Text style={styles.title}>{title}</Text>
      {lead ? <Text style={styles.lead}>{lead}</Text> : null}
      <View style={styles.body}>{body}</View>

      <View style={styles.spacer} />
      <View style={[styles.actions, !skippable && styles.actionsRaised]}>
        <Button
          label={primaryLabel}
          onPress={next}
          disabled={!canContinue}
          tone={mintTone}
          textColor={brand.navy}
        />
        {skippable ? (
          <Pressable
            onPress={skip}
            hitSlop={8}
            accessibilityRole="button"
            style={[styles.skip, props.step === 'body' && styles.skipBody]}
          >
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
  content: { flexGrow: 1, padding: 20, paddingBottom: 20 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backSpacer: { width: 26, height: 26 },
  progress: { fontSize: 12, fontFamily: inter.bold, color: colors.muted },
  title: { fontSize: 26, letterSpacing: 0.36, fontFamily: inter.bold, color: brand.navy, marginTop: 8 },
  lead: { fontFamily: inter.regular, fontSize: 14, letterSpacing: -0.16, color: colors.muted, lineHeight: 21, marginTop: 8 },
  body: { marginTop: 20 },
  // Satu-satunya bagian yang boleh mengecil saat isi langkah lebih banyak.
  illustration: { alignItems: 'center', justifyContent: 'center', flexShrink: 1, minHeight: 110 },
  illustrationCircle: {
    height: '85%',
    maxHeight: 140,
    aspectRatio: 1,
    borderRadius: 70,
    backgroundColor: brand.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: { flexGrow: 1, minHeight: 12 },
  agree: { flexDirection: 'row', alignItems: 'flex-start' },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    marginTop: 1,
  },
  checkboxOn: { backgroundColor: brand.mint, borderColor: brand.navy },
  agreeText: { flex: 1, fontFamily: inter.regular, fontSize: 14, letterSpacing: -0.16, color: colors.ink, lineHeight: 22 },
  link: { color: '#1c6dd0', fontFamily: inter.bold, textDecorationLine: 'underline' },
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
  choiceMale: { backgroundColor: '#cfe6ff', borderColor: '#1c6dd0' },
  choiceFemale: { backgroundColor: '#ffd9e6', borderColor: '#d6336c' },
  choiceText: { fontSize: 17, letterSpacing: -0.41, fontFamily: inter.bold, color: brand.navy },
  field: { marginBottom: 16 },
  label: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: colors.ink, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: inter.regular, fontSize: 18, letterSpacing: -0.15,
    color: colors.ink,
  },
  inputInvalid: { borderColor: colors.danger },
  error: { fontFamily: inter.regular, fontSize: 12, color: colors.danger, marginTop: 4 },
  ok: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.bold, color: tones.activity.accent, marginTop: 12 },
  warn: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: tones.stress.ink, lineHeight: 19, marginTop: 12 },
  note: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, color: colors.muted, lineHeight: 19, marginTop: 16, fontStyle: 'italic' },
  actions: { marginTop: 8 },
  // Tanpa "Lewati": tombol utama dinaikkan ~100px dari tepi bawah.
  actionsRaised: { marginBottom: 100 },
  // Tombol kecil selebar katanya, abu-abu, di bawah tombol utama.
  // Jarak besar ke tombol utama (tombol utama naik ~100px); "Lewati" sendiri tetap 20px dari tepi bawah.
  skip: {
    alignSelf: 'center',
    marginTop: 112,
    paddingVertical: 6,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.faint,
  },
  // Langkah berat & tinggi badan punya dua isian (~90px lebih panjang): jarak ke "Lewati"
  // dipersempit supaya ilustrasi tidak mengecil dan ukurannya sama dengan langkah lain.
  skipBody: { marginTop: 24 },
  skipText: { fontSize: 13, letterSpacing: -0.08, fontFamily: inter.semibold, color: colors.muted },
});
