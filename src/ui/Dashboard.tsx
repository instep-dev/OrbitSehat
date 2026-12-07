import { Image, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import type { DaySnapshot } from '../domain/DaySnapshot';
import type { Gender } from '../domain/profileRules';
import type { Goals } from '../storage/goals';
import { activityLevel } from './activityLevel';
import { ActivityReportCard } from './ActivityReportCard';
import { Card, Subtitle } from './components';
import { InfoSection } from './settingParts';
import { heroKeyFor } from './hero';
import { HISTORY_DAYS } from '../domain/dayKey';
import { METRICS, longDate, pad, stepTotals, type MetricKey } from './metrics';
import { MetricTile } from './MetricTile';
import { brand, colors, tones } from './theme';
import { TILE_ORDER, tileContent } from './tiles';

export type LiveMeasurement = 'heart' | 'pressure' | 'hrv' | 'spo2' | 'stress' | null;

export interface PressureEstimate {
  systolic: number;
  diastolic: number;
  takenAt: Date;
}

export const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

const HERO_IMAGES = {
  female: require('../../assets/orbita-hero1-F.jpg'),
  male: require('../../assets/orbita-hero1-M.jpg'),
} as const;
// Gambar hero berukuran 896x1200 (potret).
const HERO_ASPECT = 1200 / 896;
const PAGE_PADDING = 16;
const TILE_GAP = 12;

export interface DashboardProps {
  /** Data hari menurut selisih hari (0 = hari ini); hari-hari sebelumnya jadi pembanding HRV. */
  days: Record<number, DaySnapshot>;
  goals: Goals;
  /** Menentukan gambar hero; null = belum diisi. */
  gender: Gender | null;
  syncing: boolean;
  /** Sudah masuk ke EpicSehat; menentukan Leaderboard (ya) atau Achievement (belum). */
  signedIn: boolean;
  /** Isi Info Layanan; kosong = placeholder. */
  serviceInfo: string[];
  pressures: PressureEstimate[];
  live: LiveMeasurement;
  liveBpm: number | null;
  /** Hasil pengukuran manual HRV/SpO2/stres yang sedang berjalan (lihat Fit Band Type-A) - null berarti belum ada hasil. */
  liveValue: number | null;
  onRefresh: () => void;
  onOpenMetric: (metric: MetricKey) => void;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

/** Halaman Sehat: hero, raport aktivitas, leaderboard (placeholder), dan kartu parameter 2 kolom. */
export function Dashboard(props: DashboardProps) {
  const now = new Date();
  const { width, height: screenHeight } = useWindowDimensions();
  // Kartu raport berada sekitar tengah layar, jadi hero setinggi ~40% layar.
  const heroHeight = Math.max(280, Math.round(screenHeight * 0.4));
  const tileSize = Math.floor((width - PAGE_PADDING * 2 - TILE_GAP) / 2);
  const today = props.days[0] ?? null;
  const priorDays = Array.from({ length: HISTORY_DAYS - 1 }, (_, index) => props.days[index + 1]).filter(
    (day): day is DaySnapshot => !!day,
  );
  const { steps } = stepTotals(today);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={props.syncing} onRefresh={props.onRefresh} />}
    >
      <View style={[styles.hero, { height: heroHeight }]}>
        <Image
          source={HERO_IMAGES[heroKeyFor(props.gender, now)]}
          style={{ position: 'absolute', left: 0, top: -width * 0.08, width, height: width * HERO_ASPECT }}
          resizeMode="cover"
          accessibilityLabel="Ilustrasi berjalan di taman"
        />
        {/* Memudar ke warna latar halaman supaya hero menyatu dengan kartu di bawahnya. */}
        <View style={styles.heroFade} pointerEvents="none" />
        <View style={styles.heroText}>
          <Text style={styles.greeting}>{greeting()}</Text>
          <Text style={styles.heroDate}>{longDate(now)}</Text>
        </View>
      </View>

      <View style={styles.page}>
        <ActivityReportCard
          steps={steps}
          level={activityLevel(steps, props.goals.stepLevels)}
          onPress={() => props.onOpenMetric('activity')}
        />

        {props.signedIn ? (
          <Card tone={tones.neutral} title="Leaderboard" icon="trophy-outline" flat>
            <Subtitle>Segera hadir: bandingkan langkah Anda dengan pengguna lain.</Subtitle>
          </Card>
        ) : (
          <Card tone={tones.neutral} title="Achievement" icon="medal-outline" flat>
            <Subtitle>Segera hadir: kumpulkan pencapaian dari aktivitas harian Anda.</Subtitle>
          </Card>
        )}

        <View style={styles.grid}>
          {TILE_ORDER.map((key) => {
            const metric = METRICS[key];
            return (
              <MetricTile
                key={key}
                title={metric.title}
                icon={metric.icon}
                tone={metric.tone}
                size={tileSize}
                content={tileContent(key, {
                  today,
                  priorDays,
                  pressures: props.pressures,
                  sleepGoalHours: props.goals.sleepHours,
                  live: props.live,
                  liveBpm: props.liveBpm,
                  liveValue: props.liveValue,
                })}
                onPress={() => props.onOpenMetric(key)}
              />
            );
          })}
        </View>

        <InfoSection
          title="Info Layanan"
          lines={props.serviceInfo}
          emptyText="Belum ada info layanan."
          minHeight={tileSize * 0.6}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 110 },
  hero: { overflow: 'hidden', backgroundColor: '#e6f0e8' },
  heroFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 90,
    backgroundImage: `linear-gradient(180deg, rgba(242, 245, 250, 0) 0%, ${colors.background} 100%)`,
  },
  // Ruang di atas untuk badge status yang melayang di puncak halaman.
  heroText: { paddingHorizontal: PAGE_PADDING, paddingTop: 40 },
  // Bayangan putih supaya teks terbaca di atas gambar.
  greeting: {
    fontSize: 26,
    fontWeight: '800',
    color: brand.navy,
    textShadowColor: '#ffffff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  heroDate: {
    fontSize: 14,
    fontWeight: '600',
    color: brand.navy,
    marginTop: 2,
    textShadowColor: '#ffffff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  // Kartu raport sedikit menimpa bagian bawah hero.
  page: { paddingHorizontal: PAGE_PADDING },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
});
