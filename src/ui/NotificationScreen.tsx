import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import type { AppNotification } from '../api/client';
import { Button, Icon } from './components';
import { formatNotificationTime, notificationKind } from './notificationModel';
import { ScreenHeader } from './settingParts';
import { brand, colors } from './theme';
import { inter } from './typography';

export interface NotificationScreenProps {
  items: AppNotification[];
  unreadCount: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  /** Gagal mengambil halaman pertama / menyegarkan. */
  error: string | null;
  /** Gagal mengambil pesan yang lebih lama. */
  loadMoreError: string | null;
  /** Ambil halaman pertama; hasilnya dipakai untuk menandai yang baru terbaca. */
  onRefresh: () => Promise<AppNotification[] | null>;
  onLoadMore: () => void;
  onMarkRead: (ids?: string[]) => void;
  onBack: () => void;
}

/**
 * "Pesan dari klinik": feed pesan dari EpicSehat, terbaru di atas. Pesan yang
 * tampil saat layar dibuka dianggap sudah dibaca (ditandai ke server), tetapi
 * titik "baru" tetap terlihat selama layar ini terbuka supaya pasien tahu mana
 * yang baru.
 */
export function NotificationScreen(props: NotificationScreenProps) {
  // id yang belum dibaca saat layar dibuka; hanya untuk menampilkan titik "baru".
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const { onRefresh, onMarkRead } = props;
  const loadedOnce = useRef(false);

  const load = async () => {
    const received = await onRefresh();
    if (!received) return;
    const unread = received.filter((item) => !item.readAt).map((item) => item.id);
    setFreshIds((current) => new Set([...current, ...unread]));
    if (unread.length > 0) onMarkRead(unread);
  };

  useEffect(() => {
    if (loadedOnce.current) return;
    loadedOnce.current = true;
    void load();
    // Sekali saat layar dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showEmpty = !props.loading && !props.error && props.items.length === 0;
  const showError = !!props.error && props.items.length === 0;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Pesan dari klinik" onBack={props.onBack} />
      <FlatList
        data={props.items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={props.loading && props.items.length > 0} onRefresh={() => void load()} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          // Setelah gagal, tunggu pasien menekan "Coba lagi" agar tidak mengulang terus.
          if (props.hasMore && !props.loadMoreError) props.onLoadMore();
        }}
        ListHeaderComponent={
          <>
            {props.error && props.items.length > 0 ? (
              <ErrorNotice title="Pesan belum bisa disegarkan" message={props.error} onRetry={() => void load()} />
            ) : null}
            {props.unreadCount > 0 ? (
              <Pressable
                onPress={() => props.onMarkRead()}
                accessibilityRole="button"
                accessibilityLabel="Tandai semua dibaca"
                style={({ pressed }) => [styles.markAll, pressed && styles.pressed]}
              >
                <Icon name="check-all" size={18} color={brand.navy} />
                <Text style={styles.markAllText}>Tandai semua dibaca ({props.unreadCount})</Text>
              </Pressable>
            ) : null}
          </>
        }
        renderItem={({ item }) => <NotificationCard item={item} fresh={freshIds.has(item.id)} />}
        ListEmptyComponent={
          props.loading ? (
            <ActivityIndicator style={styles.spinner} color={brand.navy} />
          ) : showError ? (
            <View style={styles.empty}>
              <Icon name="cloud-alert-outline" size={34} color={colors.faint} />
              <Text style={styles.emptyTitle}>Pesan belum bisa dimuat</Text>
              <Text style={styles.emptyText}>{props.error}</Text>
              <View style={styles.retry}>
                <Button label="Coba lagi" icon="refresh" onPress={() => void load()} variant="outline" />
              </View>
            </View>
          ) : showEmpty ? (
            <View style={styles.empty}>
              <Icon name="chat-outline" size={34} color={colors.faint} />
              <Text style={styles.emptyTitle}>Belum ada pesan</Text>
              <Text style={styles.emptyText}>Pengingat, saran, dan pesan dari klinik EpicSehat akan muncul di sini.</Text>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          props.loadingMore ? (
            <ActivityIndicator style={styles.spinner} color={brand.navy} />
          ) : props.loadMoreError ? (
            <ErrorNotice title="Pesan lama belum bisa dimuat" message={props.loadMoreError} onRetry={props.onLoadMore} />
          ) : undefined
        }
      />
    </View>
  );
}

/** Galat saat daftar sudah terisi: pesan yang ada tetap tampil. */
function ErrorNotice(props: { title: string; message: string; onRetry: () => void }) {
  return (
    <View style={styles.notice} accessibilityRole="alert">
      <Text style={styles.noticeTitle}>{props.title}</Text>
      <Text style={styles.noticeText}>{props.message}</Text>
      <Button label="Coba lagi" icon="refresh" onPress={props.onRetry} variant="outline" />
    </View>
  );
}

function NotificationCard(props: { item: AppNotification; fresh: boolean }) {
  const kind = notificationKind(props.item.type);
  return (
    <View style={[styles.card, props.fresh && styles.cardFresh]}>
      <View style={styles.cardIcon}>
        <Icon name={kind.icon} size={18} color={brand.navy} />
      </View>
      <View style={styles.cardBody}>
        <View style={styles.cardMeta}>
          <Text style={styles.cardKind}>{kind.label}</Text>
          {props.fresh ? <View style={styles.dot} accessibilityLabel="Baru" /> : null}
          <Text style={styles.cardTime}>{formatNotificationTime(props.item.createdAt)}</Text>
        </View>
        <Text style={styles.cardText}>{props.item.text ?? 'Pesan tanpa isi.'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, flexGrow: 1 },
  markAll: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 6, paddingVertical: 8, marginBottom: 8 },
  markAllText: { fontFamily: inter.semibold, fontSize: 13, letterSpacing: -0.08, color: brand.navy },
  pressed: { opacity: 0.6 },
  spinner: { marginTop: 32 },
  card: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardFresh: { borderColor: brand.mint, backgroundColor: '#f4fffb' },
  cardIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e7fdf5',
    marginRight: 12,
  },
  cardBody: { flex: 1 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  cardKind: { fontFamily: inter.semibold, fontSize: 12, letterSpacing: 0, color: brand.navy },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger, marginLeft: 6 },
  cardTime: { fontFamily: inter.regular, fontSize: 12, color: colors.faint, marginLeft: 'auto' },
  cardText: { fontFamily: inter.regular, fontSize: 14, lineHeight: 21, letterSpacing: -0.16, color: colors.ink },
  empty: { alignItems: 'center', paddingTop: 64, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: inter.bold, fontSize: 17, color: colors.ink, marginTop: 12, marginBottom: 6, textAlign: 'center' },
  emptyText: { fontFamily: inter.regular, fontSize: 14, lineHeight: 21, color: colors.faint, textAlign: 'center' },
  retry: { marginTop: 16, alignSelf: 'stretch' },
  notice: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: 14,
    marginBottom: 10,
    gap: 6,
  },
  noticeTitle: { fontFamily: inter.semibold, fontSize: 14, color: colors.ink },
  noticeText: { fontFamily: inter.regular, fontSize: 13, lineHeight: 19, color: colors.faint },
});
