import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getJourney, getSummary, type Journey, type Summary } from '../../api/wellness';
import { Notice, Page, styles } from '../checkin/parts';
import { brand, colors } from '../theme';
import { inter } from '../typography';
import { Loaded, useLoad } from './useLoad';
import { breakdownRows, rankText } from './wellnessModel';

/** Score Personal: poin hari ini, peringkat, tantangan, badge, dan virtual journey. */
export function ScoreScreen(props: { token: string; onBack: () => void }) {
  const state = useLoad(
    useCallback(async () => {
      const summary = await getSummary(props.token);
      // Journey hanya untuk peserta aktif; kegagalannya tidak menutup skor.
      const journey = summary ? await getJourney(props.token).catch(() => null) : null;
      return { summary, journey };
    }, [props.token]),
  );
  return (
    <Page title="Score Personal" onBack={props.onBack}>
      <Loaded state={state}>
        {({ summary, journey }) =>
          summary ? (
            <Score summary={summary} journey={journey} />
          ) : (
            <Notice tone="info" text="Skor tersedia setelah Anda ikut program wellness. Lihat menu Tentang Program." />
          )
        }
      </Loaded>
    </Page>
  );
}

function Row(props: { label: string; value: string | number; muted?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{props.label}</Text>
      <Text style={[styles.rowValue, props.muted && { color: colors.faint }]}>{props.value}</Text>
    </View>
  );
}

function Bar(props: { percent: number }) {
  return (
    <View style={local.track}>
      <View style={[local.fill, { width: `${Math.max(0, Math.min(100, props.percent))}%` }]} />
    </View>
  );
}

function Score({ summary, journey }: { summary: Summary; journey: Journey | null }) {
  const { today, challenge } = summary;
  return (
    <>
      <View style={styles.notice}>
        <Text style={styles.rowLabel}>Poin hari ini · streak {summary.streak} hari</Text>
        <Text style={local.big}>
          {today.points + today.fullTeamBonus}
          {today.maxPoints ? <Text style={styles.rowLabel}> / maks. {today.maxPoints} + bonus tim</Text> : null}
        </Text>
        {breakdownRows(today.breakdown, today.fullTeamBonus, today.components).map((row) => (
          <Row key={row.label} label={row.label} value={row.points} muted={!row.points} />
        ))}
      </View>
      {summary.clearanceStatus === 'NEEDS_CLEARANCE' ? (
        <Notice tone="alert" text="Bonus intensitas tinggi ditahan sampai dokter memberi clearance. Poin lainnya tetap dihitung." />
      ) : null}

      {([['Minggu ini', summary.week], ['Total', summary.total]] as const).map(([label, position]) => (
        <View key={label} style={styles.notice}>
          <Row label={label} value={`${position.points} poin`} />
          <Text style={styles.hint}>{rankText(position)}</Text>
        </View>
      ))}

      {challenge ? (
        <View style={styles.notice}>
          <Text style={styles.heading}>{challenge.title}</Text>
          <Bar percent={challenge.percent} />
          <Text style={styles.hint}>
            {challenge.current} / {challenge.target} {challenge.unit} ·{' '}
            {challenge.achieved ? 'tercapai' : `bonus ${challenge.bonusPoints} poin`}
          </Text>
        </View>
      ) : null}

      <Text style={styles.heading}>Badge</Text>
      {summary.badges.length ? (
        summary.badges.map((badge) => (
          <View key={badge.code} style={styles.notice}>
            <Text style={styles.rowValue}>{badge.label}</Text>
            <Text style={styles.hint}>{badge.description}</Text>
          </View>
        ))
      ) : (
        <Text style={styles.hint}>Belum ada badge.</Text>
      )}

      {journey ? (
        <View style={styles.notice}>
          <Text style={styles.heading}>{journey.name}</Text>
          <Bar percent={(journey.distanceKm / journey.totalKm) * 100} />
          <Text style={styles.hint}>
            Perkiraan {journey.distanceKm} dari {journey.totalKm} km, gabungan langkah seluruh peserta.
            {journey.nextCity ? ` ${journey.nextCity.remainingKm} km lagi ke ${journey.nextCity.name}.` : ''}
          </Text>
        </View>
      ) : null}
      <Text style={styles.hint}>Poin diperbarui tiap sekitar 10 menit.</Text>
    </>
  );
}

const local = StyleSheet.create({
  big: { fontFamily: inter.bold, fontSize: 32, color: brand.navy, marginVertical: 4 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden', marginVertical: 8 },
  fill: { height: 10, borderRadius: 5, backgroundColor: brand.mint },
});
