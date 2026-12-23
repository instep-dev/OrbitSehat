import { useEffect, useRef } from 'react';
import { Animated, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { hasParameter } from '../bands/capabilities';
import type { BandType } from '../bands/types';
import type { DaySnapshot } from '../domain/DaySnapshot';
import type { Gender } from '../domain/profileRules';
import type { Goals } from '../storage/goals';
import { activityLevel } from './activityLevel';
import { ACTIVITY_CARD_RATIO, ActivityReportCard } from './ActivityReportCard';
import { Card, Icon, PlaceholderNote, Subtitle } from './components';
import { badgeText } from './notificationModel';
import type { LeaderboardSummaryState } from '../hooks/useLeaderboardSummary';
import { LeaderboardCard } from './wellness/LeaderboardCard';
import { heroKeyFor } from './hero';
import { HISTORY_DAYS } from '../domain/dayKey';
import { METRICS, longDate, pad, stepTotals, type MetricKey } from './metrics';
import { MetricTile } from './MetricTile';
import { brand, colors, goldRise, sehatBackground, tones } from './theme';
import { inter, ios } from './typography';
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
// Judul kartu di halaman Sehat yang berbeda dari judul metrik di halaman lain.
const CARD_TITLES: Partial<Record<MetricKey, string>> = { sleep: 'Durasi Tidur', spo2: 'SpO₂', hrv: 'HRV' };
const TILE_GAP = 12;

/** Jarak sapaan dari atas hero; turun selama badge status tampil di atasnya. */
const HERO_TEXT_TOP = 40;
const HERO_TEXT_TOP_WITH_BADGE = 90;

export interface DashboardProps {
  /** true selama badge status (Menyinkronkan, Tersinkron, belum ada perangkat, dll.) tampil di atas halaman. */
  badgeVisible: boolean;
  /** Data hari menurut selisih hari (0 = hari ini); hari-hari sebelumnya jadi pembanding HRV. */
  days: Record<number, DaySnapshot>;
  goals: Goals;
  /** Menentukan gambar hero; null = belum diisi. */
  gender: Gender | null;
  syncing: boolean;
  /** Sudah masuk ke EpicSehat; menentukan Leaderboard (ya) atau Pencapaian (belum). */
  signedIn: boolean;
  leaderboard: LeaderboardSummaryState;
  onOpenLeaderboard: () => void;
  pressures: PressureEstimate[];
  /** Jenis perangkat terpasang; menentukan kartu parameter opsional (tekanan darah, suhu) yang tampil. */
  bandType: BandType | null;
  live: LiveMeasurement;
  liveBpm: number | null;
  /** Hasil pengukuran manual HRV/SpO2/stres yang sedang berjalan (lihat Fit Band Type-A) - null berarti belum ada hasil. */
  liveValue: number | null;
  /** Pesan dari klinik yang belum dibaca; > 0 menampilkan lonceng di kanan atas hero. */
  unreadMessages: number;
  onOpenMessages: () => void;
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

/** Halaman Sehat: hero, raport aktivitas, leaderboard, dan kartu parameter 2 kolom. */
export function Dashboard(props: DashboardProps) {
  const now = new Date();
  const { width } = useWindowDimensions();
  // Gambar ditampilkan utuh (sesuai rasio aslinya), tanpa dipotong.
  const heroHeight = Math.round(width * HERO_ASPECT);
  const tileSize = Math.floor((width - PAGE_PADDING * 2 - TILE_GAP) / 2);
  // Kartu Langkah dinaikkan setengah tingginya, sehingga batas bawah hero jatuh di tengah kartu.
  const activityCardHeight = (width - PAGE_PADDING * 2) / ACTIVITY_CARD_RATIO;
  const heroTextTop = useRef(new Animated.Value(props.badgeVisible ? HERO_TEXT_TOP_WITH_BADGE : HERO_TEXT_TOP)).current;
  useEffect(() => {
    Animated.timing(heroTextTop, {
      toValue: props.badgeVisible ? HERO_TEXT_TOP_WITH_BADGE : HERO_TEXT_TOP,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [props.badgeVisible, heroTextTop]);
  const today = props.days[0] ?? null;
  const priorDays = Array.from({ length: HISTORY_DAYS - 1 }, (_, index) => props.days[index + 1]).filter(
    (day): day is DaySnapshot => !!day,
  );
  const { steps } = stepTotals(today);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={props.syncing} onRefresh={props.onRefresh} />}
    >
      <View style={[styles.hero, { height: heroHeight }]}>
        <Image
          source={HERO_IMAGES[heroKeyFor(props.gender, now)]}
          style={{ position: 'absolute', left: 0, top: 0, width, height: heroHeight }}
          resizeMode="cover"
          accessibilityLabel="Ilustrasi berjalan di taman"
        />
        <Animated.View style={[styles.heroText, { paddingTop: heroTextTop }]}>
          <View style={styles.heroTextRow}>
            <View style={styles.heroTextColumn}>
              <Text style={styles.greeting}>{greeting()}</Text>
              <Text style={styles.heroDate}>{longDate(now)}</Text>
            </View>
            {props.unreadMessages > 0 ? (
              <Pressable
                onPress={props.onOpenMessages}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Pesan dari klinik, ${props.unreadMessages} belum dibaca`}
                style={({ pressed }) => [styles.bell, pressed && { opacity: 0.7 }]}
              >
                <Icon name="bell-ring-outline" size={24} color={brand.navy} />
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{badgeText(props.unreadMessages)}</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      </View>

      <View style={styles.page}>
        <ActivityReportCard
          steps={steps}
          level={activityLevel(steps, props.goals.stepLevels)}
          onPress={() => props.onOpenMetric('activity')}
          style={{ marginTop: -activityCardHeight / 2 }}
        />

        {props.signedIn ? (
          <LeaderboardCard {...props.leaderboard} onPress={props.onOpenLeaderboard} />
        ) : (
          <Card tone={tones.gold} background={goldRise} title="Pencapaian" icon="medal-outline">
            <Subtitle>Segera hadir: kumpulkan pencapaian dari aktivitas harian Anda.</Subtitle>
          </Card>
        )}

        <View style={styles.grid}>
          {TILE_ORDER.filter((key) => key !== 'pressure' || hasParameter(props.bandType, 'pressure')).map((key) => {
            const metric = METRICS[key];
            return (
              <MetricTile
                key={key}
                title={CARD_TITLES[key] ?? metric.title}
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

        <PlaceholderNote text="Tap tiap metrik untuk info lebih detil." />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: sehatBackground },
  content: { paddingBottom: 110 },
  hero: { overflow: 'hidden', backgroundColor: '#e6f0e8' },
  // paddingTop-nya animasi (HERO_TEXT_TOP / HERO_TEXT_TOP_WITH_BADGE), lihat komponen Dashboard.
  heroText: { paddingHorizontal: PAGE_PADDING },
  heroTextRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heroTextColumn: { flex: 1 },
  // Lonceng pesan belum dibaca: lingkaran putih agar terbaca di atas gambar, sejajar dengan sapaan.
  bell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    boxShadow: '0px 4px 12px rgba(16, 36, 62, 0.15)',
  },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  bellBadgeText: { fontFamily: inter.bold, fontSize: 10, lineHeight: 12, color: '#ffffff' },
  // Bayangan putih supaya teks terbaca di atas gambar.
  greeting: {
    ...ios.title1,
    color: brand.navy,
    textShadowColor: '#ffffff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  heroDate: {
    ...ios.subheadline,
    fontFamily: inter.semibold,
    color: brand.navy,
    marginTop: 2,
    textShadowColor: '#ffffff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  // Kartu Langkah menimpa bagian bawah hero (marginTop negatif, lihat activityCardHeight).
  page: { paddingHorizontal: PAGE_PADDING },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
});
