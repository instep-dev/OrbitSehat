import { StyleSheet, Text } from 'react-native';

import type { LeaderboardSummaryState } from '../../hooks/useLeaderboardSummary';
import { Card, Subtitle } from '../components';
import { brand, colors, goldRise, tones } from '../theme';
import { inter } from '../typography';
import { teamRankText } from './wellnessModel';

/** Kartu Leaderboard di halaman Sehat: poin hari ini dan peringkat tim minggu ini. Di luar program: "Pencapaian". */
export function LeaderboardCard(props: LeaderboardSummaryState & { onPress: () => void }) {
  const { summary } = props;
  return (
    <Card
      tone={tones.gold}
      background={goldRise}
      // null = bukan peserta program; selama belum termuat tetap "Leaderboard".
      title={summary === null ? 'Pencapaian' : 'Leaderboard'}
      icon={summary === null ? 'medal-outline' : 'trophy-outline'}
      onPress={props.onPress}
    >
      {summary ? (
        <>
          <Text style={styles.points}>
            {summary.today.points + summary.today.fullTeamBonus}
            <Text style={styles.unit}> poin hari ini</Text>
          </Text>
          <Subtitle>{teamRankText(summary.teamName, summary.week)}</Subtitle>
        </>
      ) : (
        <Subtitle>
          {summary === null
            ? 'Anda belum ikut program wellness.'
            : props.failed
              ? 'Ringkasan belum bisa dimuat.'
              : 'Memuat ringkasan…'}
        </Subtitle>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  points: { fontFamily: inter.bold, fontSize: 28, color: brand.navy },
  unit: { fontFamily: inter.regular, fontSize: 13, color: colors.muted },
});
