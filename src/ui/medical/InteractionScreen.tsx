import { useCallback } from 'react';
import { Text } from 'react-native';

import { getInteractions } from '../../api/medical';
import { Page, styles } from '../checkin/parts';
import { Loaded, useLoad } from '../wellness/useLoad';
import { ComplaintForm } from './ComplaintForm';
import { Timeline } from './Timeline';

/** Interaksi Medis: kirim keluhan, lalu lini masa sesi keluhan dan catatan dokter. */
export function InteractionScreen(props: { token: string; onBack: () => void }) {
  const interactions = useLoad(useCallback(() => getInteractions(props.token), [props.token]));

  return (
    <Page title="Interaksi Medis" onBack={props.onBack}>
      <ComplaintForm token={props.token} onSent={() => void interactions.reload()} />

      <Text style={styles.heading}>Riwayat interaksi</Text>
      <Loaded state={interactions}>{(data) => <Timeline data={data} />}</Loaded>
    </Page>
  );
}
