import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { ApiError } from '../../api/client';
import { getComplaints, getReport } from '../../api/medical';
import { Page, styles } from '../checkin/parts';
import { formatNotificationTime } from '../notificationModel';
import { Loaded, useLoad } from '../wellness/useLoad';
import { ComplaintForm } from './ComplaintForm';
import { RESPONSE_TYPE_LABEL } from './medicalModel';

/** Interaksi Medis: kirim keluhan, respon dokter/tim medis, dan riwayat keluhan pasien. */
export function InteractionScreen(props: { token: string; onBack: () => void }) {
  // Dimuat terpisah: kegagalan satu bagian tidak menyembunyikan yang lain.
  const responses = useLoad(useCallback(async () => (await getReport(props.token)).doctorResponses, [props.token]));
  const complaints = useLoad(
    useCallback(async () => {
      try {
        return await getComplaints(props.token);
      } catch (e) {
        // Server EpicSehat yang belum diperbarui belum punya endpoint ini.
        if (e instanceof ApiError && e.status === 404) throw new Error('Riwayat keluhan belum tersedia di server klinik.');
        throw e;
      }
    }, [props.token]),
  );

  return (
    <Page title="Interaksi Medis" onBack={props.onBack}>
      <ComplaintForm token={props.token} onSent={() => void complaints.reload()} />

      <Text style={styles.heading}>Respon dokter</Text>
      <Loaded state={responses}>
        {(items) =>
          items.length === 0 ? (
            <Text style={styles.hint}>Belum ada respon dari dokter.</Text>
          ) : (
            items.map((r) => (
              <View key={r.id} style={[styles.notice, styles.ok]}>
                <Text style={styles.hint}>
                  {RESPONSE_TYPE_LABEL[r.type] ?? r.type} · {r.date}
                </Text>
                <Text style={styles.noticeText}>{r.content}</Text>
                <Text style={styles.hint}>oleh {r.doctorName}</Text>
              </View>
            ))
          )
        }
      </Loaded>

      <Text style={styles.heading}>Keluhan Anda</Text>
      <Loaded state={complaints}>
        {(items) =>
          items.length === 0 ? (
            <Text style={styles.hint}>Belum ada keluhan yang tercatat.</Text>
          ) : (
            items.map((c) => (
              <View key={c.id} style={styles.notice}>
                <Text style={styles.hint}>{formatNotificationTime(c.createdAt)}</Text>
                <Text style={styles.noticeText}>{c.text ?? 'Pesan suara atau lampiran.'}</Text>
              </View>
            ))
          )
        }
      </Loaded>
    </Page>
  );
}
