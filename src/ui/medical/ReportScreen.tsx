import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getReport, type PortalReport } from '../../api/medical';
import { Notice, Page, styles } from '../checkin/parts';
import { formatNotificationTime } from '../notificationModel';
import { colors } from '../theme';
import { Loaded, useLoad } from '../wellness/useLoad';
import { parameterRows, RISK_LABEL } from './medicalModel';

/** Raport Singkat: ringkasan raport Portal Pasien (angka yang sama dengan yang dilihat dokter). */
export function ReportScreen(props: { token: string; onBack: () => void }) {
  const state = useLoad(useCallback(() => getReport(props.token), [props.token]));
  return (
    <Page title="Raport Singkat" onBack={props.onBack}>
      <Loaded state={state}>{(report) => <Report report={report} />}</Loaded>
    </Page>
  );
}

function Report({ report }: { report: PortalReport }) {
  const { patient } = report;
  const rows = parameterRows(report.latestSummary?.parameters);
  const info = [
    ['Klinik', patient.clinicName],
    ['Dokter', patient.doctorName ?? 'Belum ditentukan'],
    ['Status kesehatan', report.overallRisk ? (RISK_LABEL[report.overallRisk] ?? report.overallRisk) : 'Belum ada data'],
    ['Kepatuhan check-in (30 hari)', report.adherenceScore === null ? '-' : `${report.adherenceScore}%`],
  ];
  return (
    <>
      {report.hasActiveRedFlag ? (
        <Notice
          tone="alert"
          text="Ada pembacaan Anda yang berada di rentang berbahaya. Segera hubungi klinik, atau ke IGD terdekat bila Anda merasa tidak sehat."
        />
      ) : null}
      <Text style={styles.heading}>{patient.name}</Text>
      <View style={styles.notice}>
        {info.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
        {report.underDoctorMonitoring ? (
          <Text style={[local.monitoring, report.overallRisk === 'CRITICAL' && local.monitoringCritical]}>
            Dalam pemantauan dokter
          </Text>
        ) : null}
        {patient.baselineConditions.length ? (
          <Text style={styles.hint}>Kondisi dasar: {patient.baselineConditions.join(', ').replace(/_/g, ' ')}</Text>
        ) : null}
      </View>

      <Text style={styles.heading}>Hasil terakhir</Text>
      {rows.length === 0 ? <Text style={styles.hint}>Belum ada hasil yang tercatat.</Text> : null}
      {rows.map((row) => (
        <View key={row.code} style={styles.notice}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
          </View>
          <Text style={[styles.hint, row.attention && local.attention]}>
            {row.status}
            {row.trend ? ` · ${row.trend}` : ''}
            {` · ${formatNotificationTime(row.recordedAt)}`}
          </Text>
        </View>
      ))}
      <Text style={styles.hint}>{report.disclaimer}</Text>
    </>
  );
}

const local = StyleSheet.create({
  attention: { color: colors.danger },
  // Warnanya sama dengan penanda di dashboard dokter dan Portal Pasien.
  monitoring: {
    alignSelf: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    fontSize: 12,
    fontWeight: '700',
    color: '#075985',
    backgroundColor: '#e0f2fe',
    borderColor: '#7dd3fc',
  },
  monitoringCritical: { color: '#6b21a8', backgroundColor: '#f3e8ff', borderColor: '#c084fc' },
});
