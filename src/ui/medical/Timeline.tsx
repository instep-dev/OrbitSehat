import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { DoctorReply, Interactions } from '../../api/medical';
import { styles as shared } from '../checkin/parts';
import { Icon, SegmentedSlider } from '../components';
import type { IconName } from '../metrics';
import { formatNotificationTime } from '../notificationModel';
import { brand, colors } from '../theme';
import { inter } from '../typography';
import { RESPONSE_TYPE_LABEL } from './medicalModel';
import { buildTimeline, filterTimeline, type TimelineEntry, type TimelineFilter } from './timelineModel';

const TYPE_STYLE: Record<string, { ink: string; surface: string; icon: IconName }> = {
  COMMENT: { ink: '#3f4d63', surface: '#eef1f6', icon: 'comment-text-outline' },
  SUGGESTION: { ink: '#14599c', surface: '#e3f0ff', icon: 'lightbulb-on-outline' },
  WARNING: { ink: '#8a5200', surface: '#fff0d1', icon: 'alert-outline' },
  ACTION: { ink: '#a3224f', surface: '#ffe4ec', icon: 'clipboard-check-outline' },
};

const NOTE_COLOR = '#6741d9';
// Navy yang diterangkan; masih cukup gelap untuk ikon putih di dalamnya.
const COMPLAINT_MARKER = '#7593bd';

const FILTERS = [
  { key: 'all', label: 'Semua' },
  { key: 'complaint', label: 'Keluhan' },
  { key: 'monitoring', label: 'Pemantauan' },
];

const EMPTY: Record<TimelineFilter, string> = {
  all: 'Belum ada keluhan atau respon dokter.',
  complaint: 'Belum ada keluhan yang tercatat.',
  monitoring: 'Belum ada catatan dari laporan mingguan atau periodik.',
};

const when = (reply: DoctorReply) => (reply.createdAt ? formatNotificationTime(reply.createdAt) : reply.dateLabel);

/** Lini masa interaksi: sesi keluhan beserta balasannya, dan catatan dokter dari pemantauan. */
export function Timeline({ data }: { data: Interactions }) {
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const entries = filterTimeline(buildTimeline(data.complaints, data.replies, data.total), filter);
  return (
    <View>
      <SegmentedSlider options={FILTERS} value={filter} onChange={(key) => setFilter(key as TimelineFilter)} />
      {entries.length === 0 ? <Text style={shared.hint}>{EMPTY[filter]}</Text> : null}
      {entries.map((entry, index) => (
        <Row key={`${entry.kind}-${entry.id}`} entry={entry} last={index === entries.length - 1} />
      ))}
    </View>
  );
}

/** Satu titik di garis waktu: penanda di kiri, kartu di kanan. */
function Row({ entry, last }: { entry: TimelineEntry; last: boolean }) {
  const complaint = entry.kind === 'complaint';
  return (
    <View style={local.row}>
      <View style={local.rail}>
        <View style={[local.marker, { backgroundColor: complaint ? COMPLAINT_MARKER : NOTE_COLOR }]}>
          <Icon name={complaint ? 'account-voice' : 'chart-timeline-variant'} size={14} color="#ffffff" />
        </View>
        {last ? null : <View style={local.line} />}
      </View>
      <View style={local.body}>{entry.kind === 'complaint' ? <Session entry={entry} /> : <MonitoringNote entry={entry} />}</View>
    </View>
  );
}

function Session({ entry }: { entry: Extract<TimelineEntry, { kind: 'complaint' }> }) {
  const answered = entry.status === 'answered';
  return (
    <View style={local.card}>
      <View style={local.head}>
        <Text style={local.title}>Keluhan #{entry.number}</Text>
        {entry.status ? (
          <View style={[local.status, answered ? local.answered : local.waiting]}>
            <Icon name={answered ? 'check' : 'clock-outline'} size={12} color={answered ? '#0f6b4c' : '#8a5200'} />
            <Text style={[local.statusText, { color: answered ? '#0f6b4c' : '#8a5200' }]}>
              {answered ? 'Dibalas' : 'Menunggu respon'}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={local.date}>{formatNotificationTime(entry.complaint.createdAt)}</Text>
      <Text style={shared.noticeText}>{entry.complaint.text ?? 'Pesan suara atau lampiran.'}</Text>
      {answered ? (
        <View style={local.replies}>
          {entry.replies.map((reply) => (
            <Reply key={reply.id} reply={reply} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function MonitoringNote({ entry }: { entry: Extract<TimelineEntry, { kind: 'note' }> }) {
  return (
    <View style={[local.card, local.noteCard]}>
      <Text style={[local.title, { color: NOTE_COLOR }]}>{entry.label}</Text>
      <Reply reply={entry.reply} />
    </View>
  );
}

function Reply({ reply }: { reply: DoctorReply }) {
  const type = TYPE_STYLE[reply.type] ?? TYPE_STYLE.COMMENT;
  return (
    <View style={local.reply}>
      <View style={local.head}>
        <View style={[local.status, { backgroundColor: type.surface }]}>
          <Icon name={type.icon} size={12} color={type.ink} />
          <Text style={[local.statusText, { color: type.ink }]}>{RESPONSE_TYPE_LABEL[reply.type] ?? reply.type}</Text>
        </View>
        <Text style={local.date}>{when(reply)}</Text>
      </View>
      <Text style={shared.noticeText}>{reply.content}</Text>
      <Text style={local.date}>oleh {reply.doctorName}</Text>
    </View>
  );
}

const local = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  rail: { width: 26, alignItems: 'center' },
  marker: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginTop: 4, marginBottom: -6 },
  body: { flex: 1, paddingBottom: 12 },
  card: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 12, gap: 4 },
  noteCard: { borderColor: '#d6caff', backgroundColor: '#fbfaff' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  title: { fontFamily: inter.bold, fontSize: 13, color: brand.navy },
  date: { fontFamily: inter.regular, fontSize: 11, color: colors.faint },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { fontFamily: inter.semibold, fontSize: 11 },
  answered: { backgroundColor: '#dcfbee' },
  waiting: { backgroundColor: '#fff0d1' },
  replies: { marginTop: 8, borderLeftWidth: 2, borderLeftColor: brand.mint, paddingLeft: 10, gap: 10 },
  reply: { gap: 4 },
});
