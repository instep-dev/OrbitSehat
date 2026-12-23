import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import type { AppNotification } from '../api/client';
import { Button, Icon, SegmentedSlider } from './components';
import { formatNotificationTime, itemsForTab, notificationKind, type NotificationTab } from './notificationModel';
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
  /** Ambil halaman pertama. */
  onRefresh: () => Promise<AppNotification[] | null>;
  onLoadMore: () => void;
  onMarkRead: (ids?: string[]) => void;
  /** false = gagal dihapus di server (pesannya dikembalikan ke daftar). */
  onDelete: (item: AppNotification) => Promise<boolean>;
  onBack: () => void;
}

/**
 * "Pesan dari klinik": feed pesan dari EpicSehat, terbaru di atas, dibagi tab
 * "Belum dibaca" dan "Sudah dibaca". Pesan ditandai dibaca saat diketuk (atau
 * lewat "Tandai semua dibaca"), dan bisa dihapus satu per satu.
 */
export function NotificationScreen(props: NotificationScreenProps) {
  const { onRefresh, onMarkRead, onDelete } = props;
  const [tab, setTab] = useState<NotificationTab>(props.unreadCount > 0 ? 'unread' : 'read');
  const [keptIds, setKeptIds] = useState<Set<string>>(new Set());
  const loadedOnce = useRef(false);

  const load = async () => {
    await onRefresh();
  };

  useEffect(() => {
    if (loadedOnce.current) return;
    loadedOnce.current = true;
    void load();
    // Sekali saat layar dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTab = (next: string) => {
    setTab(next as NotificationTab);
    setKeptIds(new Set());
  };

  const open = (item: AppNotification) => {
    if (item.readAt) return;
    setKeptIds((current) => new Set([...current, item.id]));
    onMarkRead([item.id]);
  };

  const confirmDelete = (item: AppNotification) => {
    Alert.alert('Hapus pesan?', 'Pesan ini hilang dari aplikasi. Catatan di klinik tetap tersimpan.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () =>
          void onDelete(item).then((ok) => {
            if (!ok) Alert.alert('Belum terhapus', 'Pesan belum bisa dihapus. Periksa koneksi lalu coba lagi.');
          }),
      },
    ]);
  };

  const visible = itemsForTab(props.items, tab, keptIds);
  const showEmpty = !props.loading && !props.error && visible.length === 0;
  const showError = !!props.error && props.items.length === 0;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Pesan dari klinik" onBack={props.onBack} />
      <View style={styles.tabs}>
        <SegmentedSlider
          options={[
            { key: 'unread', label: props.unreadCount > 0 ? `Belum dibaca (${props.unreadCount})` : 'Belum dibaca' },
            { key: 'read', label: 'Sudah dibaca' },
          ]}
          value={tab}
          onChange={selectTab}
        />
      </View>
      <FlatList
        data={visible}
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
            {tab === 'unread' && props.unreadCount > 0 ? (
              <Pressable
                onPress={() => {
                  setKeptIds(new Set());
                  props.onMarkRead();
                }}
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
        renderItem={({ item }) => <NotificationCard item={item} onPress={() => open(item)} onDelete={() => confirmDelete(item)} />}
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
              <Text style={styles.emptyTitle}>
                {props.items.length === 0 ? 'Belum ada pesan' : tab === 'unread' ? 'Semua pesan sudah dibaca' : 'Belum ada pesan yang dibaca'}
              </Text>
              <Text style={styles.emptyText}>Pengingat, saran, dan pesan dari klinik EpicSehat akan muncul di sini.</Text>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          props.loadingMore ? (
            <ActivityIndicator style={styles.spinner} color={brand.navy} />
          ) : props.loadMoreError ? (
            <ErrorNotice title="Pesan lama belum bisa dimuat" message={props.loadMoreError} onRetry={props.onLoadMore} />
          ) : props.hasMore && !props.loading ? (
            // Tab bisa kosong/pendek padahal pesan lama masih ada di server.
            <Button label="Muat pesan lebih lama" onPress={props.onLoadMore} variant="outline" compact />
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

function NotificationCard(props: { item: AppNotification; onPress: () => void; onDelete: () => void }) {
  const kind = notificationKind(props.item.type);
  const unread = !props.item.readAt;
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityHint={unread ? 'Ketuk untuk menandai dibaca' : undefined}
      style={({ pressed }) => [styles.card, unread && styles.cardFresh, unread && pressed && styles.pressed]}
    >
      <View style={styles.cardIcon}>
        <Icon name={kind.icon} size={18} color={brand.navy} />
      </View>
      <View style={styles.cardBody}>
        <View style={styles.cardMeta}>
          <Text style={styles.cardTime}>{formatNotificationTime(props.item.createdAt)}</Text>
          <Pressable
            onPress={props.onDelete}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Hapus pesan"
            style={({ pressed }) => [styles.delete, pressed && styles.pressed]}
          >
            <Icon name="trash-can-outline" size={20} color={colors.faint} />
          </Pressable>
        </View>
        <View style={styles.cardTitle}>
          <Text style={styles.cardKind}>{kind.label}</Text>
          {unread ? <View style={styles.dot} accessibilityLabel="Belum dibaca" /> : null}
        </View>
        <Text style={styles.cardText}>{props.item.text ?? 'Pesan tanpa isi.'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { paddingHorizontal: 16, paddingTop: 8 },
  delete: { marginLeft: 'auto' },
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
  cardMeta: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  cardKind: { fontFamily: inter.semibold, fontSize: 12, letterSpacing: 0, color: brand.navy },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger, marginLeft: 6 },
  cardTime: { fontFamily: inter.regular, fontSize: 12, color: colors.faint },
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
