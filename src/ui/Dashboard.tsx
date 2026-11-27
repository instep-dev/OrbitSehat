import type { ReactNode } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Battery } from '../domain/Battery';
import type { DaySnapshot } from '../sync/syncDay';
import { BigValue, Button, Card, Footer, Subtitle } from './components';
import {
  HOME_ORDER,
  METRICS,
  STEP_GOAL,
  clock,
  duration,
  longDate,
  pad,
  pointsOf,
  sleepSummary,
  stepTotals,
  stressLevel,
  summarize,
  type MetricKey,
} from './metrics';
import { colors, heroGradient, tones } from './theme';

export type LiveMeasurement = 'heart' | 'pressure' | 'hrv' | 'spo2' | 'stress' | null;

export interface PressureEstimate {
  systolic: number;
  diastolic: number;
  takenAt: Date;
}

export const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

export interface DashboardProps {
  deviceName: string;
  battery: Battery | null;
  today: DaySnapshot | null;
  syncing: boolean;
  lastSyncedAt: Date | null;
  pressures: PressureEstimate[];
  live: LiveMeasurement;
  liveBpm: number | null;
  /** Hasil pengukuran manual HRV/SpO2/stres yang sedang berjalan (lihat Fit Band Type-A) - null berarti belum ada hasil. */
  liveValue: number | null;
  /** Metrik yang punya tombol "Ukur sekarang" - berbeda per jenis band, lihat perhitungannya di App.tsx. */
  measurableMetrics: MetricKey[];
  onMeasure: (kind: Exclude<LiveMeasurement, null>) => void;
  onStopMeasure: () => void;
  onRefresh: () => void;
  onOpenMetric: (metric: MetricKey) => void;
  onOpenDiagnostics: () => void;
  onDisconnect: () => void;
  /** Kartu akun EpicSehat, tampil tepat di bawah hero. */
  account?: ReactNode;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

/** Isi ringkas satu kartu beranda: angka utama, satuan, dan satu baris keterangan. */
function cardContent(key: MetricKey, today: DaySnapshot | null, pressures: PressureEstimate[]) {
  if (key === 'activity') {
    const { steps } = stepTotals(today);
    return {
      value: steps.toLocaleString('id-ID'),
      unit: 'langkah',
      subtitle:
        steps >= STEP_GOAL
          ? 'Target harian tercapai'
          : `${Math.round((steps / STEP_GOAL) * 100)}% dari target ${STEP_GOAL.toLocaleString('id-ID')}`,
    };
  }
  if (key === 'pressure') {
    const latest = pressures[0];
    return {
      value: latest ? `${latest.systolic}/${latest.diastolic}` : '--/--',
      unit: 'mmHg',
      subtitle: latest ? `Perkiraan pukul ${timeOf(latest.takenAt)}` : 'Ketuk untuk mengukur perkiraan',
    };
  }
  if (key === 'sleep') {
    const sleep = sleepSummary(today);
    if (!sleep) return { value: '--', unit: '', subtitle: 'Belum ada data tidur semalam' };
    return {
      value: duration(sleep.totalMinutes),
      unit: '',
      subtitle: `${clock(sleep.night.startMinute)} – ${clock(sleep.night.endMinute)}\nDeep Sleep ${duration(sleep.stages.deep)}`,
    };
  }

  const summary = summarize(pointsOf(key, today));
  if (!summary) return { value: '--', unit: METRICS[key].unit, subtitle: 'Belum ada data hari ini' };
  if (key === 'stress') {
    return {
      value: String(summary.last.value),
      unit: stressLevel(summary.last.value),
      subtitle: `Terakhir ${clock(summary.last.minuteOfDay)} · rata-rata ${summary.avg}`,
    };
  }
  return {
    value: String(summary.last.value),
    unit: METRICS[key].unit,
    subtitle: `Terakhir ${clock(summary.last.minuteOfDay)} · rata-rata ${summary.avg} ${METRICS[key].unit}`,
  };
}

const BADGES: Partial<Record<MetricKey, string>> = {
  stress: 'Referensi Non-Klinis',
  pressure: 'Referensi Non-Diagnosis',
};

export function Dashboard(props: DashboardProps) {
  const now = new Date();
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={props.syncing} onRefresh={props.onRefresh} />}
    >
      <View style={[styles.hero, { backgroundImage: heroGradient }]}>
        <Text style={styles.greeting}>{greeting()}</Text>
        <Text style={styles.heroDate}>{longDate(now)}</Text>
        <Image
          source={require('../../assets/hero-device.png')}
          style={styles.heroImage}
          resizeMode="contain"
          accessibilityLabel="Ilustrasi perangkat gelang pintar"
        />
        <View style={styles.deviceRow}>
          <View style={styles.devicePill}>
            <View style={styles.onlineDot} />
            <Text style={styles.deviceText}>{props.deviceName}</Text>
          </View>
          <View style={styles.devicePill}>
            <Text style={styles.deviceText}>
              Baterai {props.battery ? `${props.battery.percent}%${props.battery.charging ? ' (mengisi)' : ''}` : '...'}
            </Text>
          </View>
        </View>
        <Text style={styles.syncStatus}>
          {props.syncing
            ? 'Menyinkronkan data dari perangkat...'
            : props.lastSyncedAt
              ? `Sinkron terakhir ${timeOf(props.lastSyncedAt)}`
              : 'Belum disinkronkan'}
        </Text>
        <Text style={styles.syncHint}>Tarik ke bawah untuk memperbarui</Text>
      </View>

      {props.account}

      {HOME_ORDER.map((key) => {
        const metric = METRICS[key];
        let content = cardContent(key, props.today, props.pressures);
        if (key === 'heart' && props.live === 'heart') {
          content = {
            value: props.liveBpm === null ? '--' : String(props.liveBpm),
            unit: 'bpm sekarang',
            subtitle: props.liveBpm === null ? 'Mengukur, tahan tangan diam...' : 'Sedang mengukur',
          };
        } else if (key === 'pressure' && props.live === 'pressure') {
          content = { ...content, subtitle: 'Mengukur... duduk tenang, tangan diam setinggi dada.' };
        } else if ((key === 'hrv' || key === 'spo2' || key === 'stress') && props.live === key) {
          content = {
            value: props.liveValue === null ? '--' : String(props.liveValue),
            unit: `${METRICS[key].unit} sekarang`.trim(),
            subtitle: props.liveValue === null ? 'Mengukur, tahan tangan diam...' : 'Sedang mengukur',
          };
        }

        // Tombol ukur langsung di kartu, supaya tidak perlu membuka halaman detail.
        let footer: ReactNode = null;
        if (props.measurableMetrics.includes(key)) {
          footer =
            props.live === key ? (
              <Button
                label={key === 'heart' ? 'Berhenti mengukur' : 'Batalkan pengukuran'}
                onPress={props.onStopMeasure}
                tone={metric.tone}
                variant="outline"
              />
            ) : (
              <Button
                label={key === 'pressure' ? 'Ukur perkiraan' : 'Ukur sekarang'}
                icon={metric.icon}
                onPress={() => props.onMeasure(key as Exclude<LiveMeasurement, null>)}
                tone={metric.tone}
                disabled={props.syncing || props.live !== null}
              />
            );
        }

        return (
          <Card
            key={key}
            tone={metric.tone}
            title={metric.title}
            badge={BADGES[key]}
            icon={metric.icon}
            onPress={() => props.onOpenMetric(key)}
            footer={footer}
          >
            <BigValue value={content.value} unit={content.unit} tone={metric.tone} />
            <Subtitle>{content.subtitle}</Subtitle>
          </Card>
        );
      })}

      <Button label="Putuskan perangkat" onPress={props.onDisconnect} tone={tones.neutral} variant="outline" />
      <Pressable
        onPress={props.onOpenDiagnostics}
        hitSlop={10}
        accessibilityRole="button"
        style={styles.diagnosticsLink}
      >
        <Text style={styles.diagnosticsText}>Diagnostik</Text>
      </Pressable>
      <Footer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  hero: { borderRadius: 24, padding: 20, marginBottom: 14, borderWidth: 1, borderColor: colors.border },
  greeting: { fontSize: 26, fontWeight: '800', color: colors.ink },
  heroDate: { fontSize: 14, color: colors.muted, marginTop: 2 },
  deviceRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  devicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffffcc',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
    marginBottom: 6,
  },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#1f9d55', marginRight: 6 },
  deviceText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  heroImage: { width: '100%', height: 150, marginTop: 8 },
  syncStatus: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 8 },
  syncHint: { fontSize: 12, fontWeight: '400', color: colors.muted, marginTop: 2 },
  diagnosticsLink: { alignSelf: 'center', marginTop: 12, paddingVertical: 4 },
  diagnosticsText: { fontSize: 12, color: colors.faint, textDecorationLine: 'underline' },
});
