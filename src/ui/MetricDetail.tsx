import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { DaySnapshot } from '../sync/syncDay';
import {
  BigValue,
  Button,
  Card,
  Chip,
  CompareBars,
  DayBars,
  Icon,
  Note,
  ProgressBar,
  StageTimeline,
  Stats,
  Subtitle,
  type CompareBar,
} from './components';
import { timeOf, type LiveMeasurement, type PressureEstimate } from './Dashboard';
import {
  METRICS,
  SLEEP_STAGE_COLOR,
  SLEEP_STAGE_LABEL,
  SLEEP_STAGE_ORDER,
  STEP_GOAL,
  buckets,
  clock,
  dailyValue,
  dayLabel,
  duration,
  longDate,
  dateOfOffset,
  pointsOf,
  sleepSummary,
  stepTotals,
  stressLevel,
  summarize,
  weekdayName,
  type MetricKey,
} from './metrics';
import { colors } from './theme';

export const WEEK_DAYS = 7;

export interface MetricDetailProps {
  metric: MetricKey;
  days: Record<number, DaySnapshot>;
  dayOffset: number;
  syncing: boolean;
  /** Mis. "Memuat hari 3 dari 7" selama data perbandingan diambil dari perangkat. */
  weekProgress: string | null;
  live: LiveMeasurement;
  liveBpm: number | null;
  liveValue: number | null;
  pressures: PressureEstimate[];
  /** Tanpa ini, panah kembali di header disembunyikan - dipakai saat tampil di dalam tab Riwayat. */
  onBack?: () => void;
  onSelectDay: (dayOffset: number) => void;
  onLoadWeek: () => Promise<void>;
  onMeasure: (kind: Exclude<LiveMeasurement, null>) => void;
  onStopMeasure: () => void;
}

export function MetricDetail(props: MetricDetailProps) {
  const [comparing, setComparing] = useState(false);
  const metric = METRICS[props.metric];
  const { tone } = metric;
  const snapshot = props.days[props.dayOffset] ?? null;
  const busy = props.syncing || props.live !== null;
  const hasHistory = metric.dailyLabel !== null;

  const openCompare = async () => {
    setComparing(true);
    await props.onLoadWeek();
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        {props.onBack ? (
          <Pressable onPress={props.onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kembali">
            <Icon name="arrow-left" size={26} color={colors.ink} />
          </Pressable>
        ) : null}
        <Text style={[styles.title, !props.onBack && styles.titleNoBack]}>{metric.title}</Text>
        <Icon name={metric.icon} size={26} color={tone.accent} />
      </View>

      {hasHistory ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.days}>
          {Array.from({ length: WEEK_DAYS }, (_, offset) => (
            <Chip
              key={offset}
              label={dayLabel(offset)}
              active={offset === props.dayOffset}
              onPress={() => props.onSelectDay(offset)}
              disabled={busy}
            />
          ))}
        </ScrollView>
      ) : null}

      <Card tone={tone} title={hasHistory ? longDate(dateOfOffset(props.dayOffset)) : 'Pengukuran sesi ini'}>
        {props.syncing && !snapshot && hasHistory ? (
          <View style={styles.loading}>
            <ActivityIndicator color={tone.accent} />
            <Text style={styles.loadingText}>Mengambil data dari perangkat...</Text>
          </View>
        ) : (
          <DayContent {...props} snapshot={snapshot} />
        )}
      </Card>

      {hasHistory && !comparing ? (
        <Button
          label="Bandingkan dengan 7 hari terakhir"
          icon="chart-bar"
          onPress={openCompare}
          tone={tone}
          variant="outline"
          disabled={busy}
        />
      ) : null}

      {hasHistory && comparing ? <Comparison {...props} /> : null}

      {props.metric === 'stress' ? (
        <Note>Skor stres adalah perkiraan perangkat dari pola detak jantung. Gunakan sebagai referensi non-klinis, bukan penilaian klinis.</Note>
      ) : null}
      {props.metric === 'pressure' ? (
        <Note>
          Angka ini perkiraan sensor optik tanpa manset. Gunakan hanya sebagai referensi non-diagnosis, bukan untuk diagnosis
          atau keputusan pengobatan. Untuk pemantauan tekanan darah, pakai tensimeter manset. Perangkat tidak menyimpan
          riwayat tekanan darah, jadi daftar di atas hanya berisi pengukuran selama aplikasi tersambung.
        </Note>
      ) : null}
    </ScrollView>
  );
}

function DayContent(props: MetricDetailProps & { snapshot: DaySnapshot | null }) {
  const metric = METRICS[props.metric];
  const { tone } = metric;
  const { snapshot } = props;

  if (props.metric === 'activity') {
    const { steps, distanceM, caloriesKcal } = stepTotals(snapshot);
    const hourly = new Array<number | null>(24).fill(null);
    for (const slot of snapshot?.steps ?? []) hourly[Math.floor(slot.minuteOfDay / 60)] = slot.steps;
    return (
      <>
        <BigValue value={steps.toLocaleString('id-ID')} unit="langkah" tone={tone} />
        <ProgressBar
          value={steps / STEP_GOAL}
          tone={tone}
          caption={
            steps >= STEP_GOAL
              ? `Target ${STEP_GOAL.toLocaleString('id-ID')} langkah tercapai`
              : `${Math.round((steps / STEP_GOAL) * 100)}% dari target ${STEP_GOAL.toLocaleString('id-ID')} · ${(STEP_GOAL - steps).toLocaleString('id-ID')} langkah lagi`
          }
        />
        <Stats
          items={[
            { label: 'Jarak', value: `${(distanceM / 1000).toFixed(2)} km` },
            { label: 'Kalori aktif', value: `${Math.round(caloriesKcal)} kkal` },
          ]}
        />
        <DayBars values={hourly} tone={tone} floor={0} />
      </>
    );
  }

  if (props.metric === 'pressure') {
    const latest = props.pressures[0];
    return (
      <>
        <BigValue value={latest ? `${latest.systolic}/${latest.diastolic}` : '--/--'} unit="mmHg" tone={tone} />
        {props.live === 'pressure' ? <Subtitle>Mengukur... duduk tenang, tangan diam setinggi dada.</Subtitle> : null}
        {props.pressures.length === 0 && props.live !== 'pressure' ? <Subtitle>Belum ada pengukuran.</Subtitle> : null}
        {props.pressures.map((reading) => (
          <View key={reading.takenAt.getTime()} style={styles.readingRow}>
            <Text style={styles.readingTime}>{timeOf(reading.takenAt)}</Text>
            <Text style={styles.readingValue}>
              {reading.systolic}/{reading.diastolic} mmHg
            </Text>
          </View>
        ))}
      </>
    );
  }

  if (props.metric === 'sleep') {
    const sleep = sleepSummary(snapshot);
    if (!sleep) {
      return (
        <>
          <BigValue value="--" tone={tone} />
          <Subtitle>Perangkat tidak punya data tidur untuk hari ini.</Subtitle>
        </>
      );
    }
    const { night, stages, totalMinutes } = sleep;
    return (
      <>
        <BigValue value={duration(totalMinutes)} unit="total tidur" tone={tone} />
        <Subtitle>
          {clock(night.startMinute)} – {clock(night.endMinute)}
          {night.startMinute > night.endMinute ? '\n(mulai malam sebelumnya)' : ''}
        </Subtitle>
        <StageTimeline
          segments={night.segments.map((segment, index) => ({
            key: String(index),
            minutes: segment.minutes,
            color: SLEEP_STAGE_COLOR[segment.stage],
          }))}
          startLabel={clock(night.startMinute)}
          endLabel={clock(night.endMinute)}
          legend={SLEEP_STAGE_ORDER.map((stage) => ({ label: SLEEP_STAGE_LABEL[stage], color: SLEEP_STAGE_COLOR[stage] }))}
        />
        {SLEEP_STAGE_ORDER.map((stage) => (
          <View key={stage} style={styles.readingRow}>
            <Text style={styles.readingTime}>{SLEEP_STAGE_LABEL[stage]}</Text>
            <Text style={styles.readingValue}>
              {duration(stages[stage])}
              {totalMinutes > 0 ? ` · ${Math.round((stages[stage] / totalMinutes) * 100)}%` : ''}
            </Text>
          </View>
        ))}
      </>
    );
  }

  const points = pointsOf(props.metric, snapshot);
  const summary = summarize(points);
  const showLiveBpm = props.metric === 'heart' && props.live === 'heart';
  const showLiveValue =
    (props.metric === 'hrv' || props.metric === 'spo2' || props.metric === 'stress') && props.live === props.metric;
  const showLive = showLiveBpm || showLiveValue;
  const chart =
    props.metric === 'heart'
      ? { values: buckets(points, 30), floor: 40, ceiling: undefined }
      : props.metric === 'spo2'
        ? { values: buckets(points, 60), floor: 85, ceiling: 100 }
        : props.metric === 'stress'
          ? { values: buckets(points, 30), floor: 0, ceiling: 100 }
          : { values: buckets(points, 60), floor: 0, ceiling: undefined };

  return (
    <>
      {showLiveBpm ? (
        <BigValue value={props.liveBpm === null ? '--' : String(props.liveBpm)} unit="bpm sekarang" tone={tone} />
      ) : showLiveValue ? (
        <BigValue
          value={props.liveValue === null ? '--' : String(props.liveValue)}
          unit={`${metric.unit} sekarang`.trim()}
          tone={tone}
        />
      ) : (
        <BigValue
          value={summary ? String(summary.last.value) : '--'}
          unit={props.metric === 'stress' && summary ? stressLevel(summary.last.value) : metric.unit}
          tone={tone}
        />
      )}
      {showLiveBpm && props.liveBpm === null ? <Subtitle>Mengukur, tahan tangan diam...</Subtitle> : null}
      {showLiveValue && props.liveValue === null ? <Subtitle>Mengukur, tahan tangan diam...</Subtitle> : null}
      {props.metric === 'stress' && summary ? (
        <ProgressBar value={summary.last.value / 100} tone={tone} caption="Skala 1–100, makin tinggi makin tegang" />
      ) : null}
      {summary ? (
        <Stats
          items={[
            { label: 'Terakhir', value: clock(summary.last.minuteOfDay) },
            { label: 'Rata-rata', value: `${summary.avg} ${metric.unit}`.trim() },
            { label: 'Rentang', value: `${summary.min}–${summary.max}` },
          ]}
        />
      ) : null}
      <DayBars values={chart.values} tone={tone} floor={chart.floor} ceiling={chart.ceiling} />
    </>
  );
}

function Comparison(props: MetricDetailProps) {
  const metric = METRICS[props.metric];
  const { tone } = metric;

  if (props.weekProgress) {
    return (
      <Card tone={tone} title="Perbandingan 7 hari">
        <View style={styles.loading}>
          <ActivityIndicator color={tone.accent} />
          <Text style={styles.loadingText}>{props.weekProgress}</Text>
        </View>
      </Card>
    );
  }

  // Urut dari hari terlama ke hari ini.
  const bars: CompareBar[] = Array.from({ length: WEEK_DAYS }, (_, index) => {
    const offset = WEEK_DAYS - 1 - index;
    return {
      label: offset === 0 ? 'Hari ini' : weekdayName(offset),
      value: dailyValue(props.metric, props.days[offset] ?? null),
      highlight: offset === 0,
    };
  });
  const decimals = props.metric === 'sleep' ? 1 : 0;
  const today = bars[bars.length - 1].value;
  const earlier = bars.slice(0, -1).map((bar) => bar.value).filter((v): v is number => v !== null);
  const earlierAvg = earlier.length > 0 ? earlier.reduce((sum, v) => sum + v, 0) / earlier.length : null;

  let caption = 'Belum ada data hari lain untuk dibandingkan.';
  if (today !== null && earlierAvg !== null) {
    const change = Math.round(((today - earlierAvg) / earlierAvg) * 100);
    const show = (value: number) =>
      value.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    caption = `Hari ini ${show(today)}, rata-rata ${earlier.length} hari sebelumnya ${show(earlierAvg)} (${change >= 0 ? '+' : ''}${change}%).`;
  } else if (today === null && earlierAvg !== null) {
    caption = 'Belum ada data hari ini untuk dibandingkan.';
  }

  return (
    <Card tone={tone} title="Perbandingan 7 hari" badge={metric.dailyLabel ?? undefined}>
      <CompareBars bars={bars} tone={tone} floor={props.metric === 'spo2' ? 85 : 0} decimals={decimals} />
      <Note>{caption}</Note>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.ink, marginLeft: 12 },
  titleNoBack: { marginLeft: 0 },
  days: { marginBottom: 14, flexGrow: 0 },
  loading: { flexDirection: 'row', alignItems: 'center', paddingVertical: 18 },
  loadingText: { marginLeft: 10, color: colors.muted, fontSize: 13 },
  readingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#ffffff99',
    marginTop: 8,
  },
  readingTime: { color: colors.muted, fontSize: 14 },
  readingValue: { color: colors.ink, fontSize: 14, fontWeight: '700' },
});
