import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getBoard, getSummary, type BoardKind, type BoardPeriod, type BoardRow } from '../../api/wellness';
import { Notice, Page, styles } from '../checkin/parts';
import { SegmentedSlider } from '../components';
import { brand } from '../theme';
import { inter } from '../typography';
import { Loaded, useLoad } from './useLoad';
import { formatDay } from './wellnessModel';

const BOARDS = [
  { key: 'team', label: 'Tim' },
  { key: 'individual', label: 'Individu' },
];
const PERIODS = [
  { key: 'week', label: 'Minggu' },
  { key: 'all', label: 'Total' },
  { key: 'season', label: 'Season' },
  { key: 'improved', label: 'Termaju' },
];

/** Leaderboard program. Hanya nama tampilan yang dikirim server, bukan nama asli. */
export function LeaderboardScreen(props: { token: string; onBack: () => void }) {
  const [board, setBoard] = useState<BoardKind>('team');
  const [period, setPeriod] = useState<BoardPeriod>('week');
  const state = useLoad(
    useCallback(async () => {
      // Server menolak non-peserta dengan 403; cek dulu agar pesannya ramah.
      if (!(await getSummary(props.token))) return null;
      return getBoard(props.token, board, period);
    }, [props.token, board, period]),
  );

  return (
    <Page title="Leaderboard" onBack={props.onBack}>
      <SegmentedSlider options={BOARDS} value={board} onChange={(key) => setBoard(key as BoardKind)} />
      <SegmentedSlider options={PERIODS} value={period} onChange={(key) => setPeriod(key as BoardPeriod)} />
      <Loaded state={state}>
        {(data) =>
          data === null ? (
            <Notice tone="info" text="Leaderboard hanya untuk peserta program yang aktif. Lihat menu Tentang Program." />
          ) : (
            <>
              <Text style={styles.hint}>
                {formatDay(data.period.from)} - {formatDay(data.period.to)}
              </Text>
              {data.rows.length ? (
                data.rows.map((row, index) => <Entry key={index} row={row} board={board} />)
              ) : (
                <Text style={styles.hint}>Belum ada peringkat.</Text>
              )}
            </>
          )
        }
      </Loaded>
    </Page>
  );
}

function Entry({ row, board }: { row: BoardRow; board: BoardKind }) {
  const mine = board === 'team' ? row.isMyTeam : row.isMe;
  return (
    <View style={[styles.notice, local.entry, mine && styles.ok]}>
      <Text style={local.rank}>{row.rank ?? '-'}</Text>
      <View style={local.name}>
        <Text style={styles.rowValue}>{board === 'team' ? row.teamName : row.displayName}</Text>
        {board === 'individual' ? (
          <Text style={styles.hint}>
            {row.teamName}
            {row.streak ? ` · streak ${row.streak}` : ''}
          </Text>
        ) : null}
      </View>
      <Text style={styles.rowValue}>{row.points ?? row.score ?? 0}</Text>
    </View>
  );
}

const local = StyleSheet.create({
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rank: { fontFamily: inter.bold, fontSize: 18, color: brand.navy, minWidth: 28, textAlign: 'center' },
  name: { flex: 1 },
});
