import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Alert,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import type { BandType } from './src/bands/types';
import type { AutoMeasureItem } from './src/bands/veepoo';
import type { BandSession } from './src/bands/types';
import { useDayData } from './src/hooks/useDayData';
import { measurableMetricsFor, useDeviceConnection } from './src/hooks/useDeviceConnection';
import { useEpicSehatAccount } from './src/hooks/useEpicSehatAccount';
import { useLeaderboardSummary } from './src/hooks/useLeaderboardSummary';
import { useNotifications } from './src/hooks/useNotifications';
import { usePermissionStatuses } from './src/hooks/usePermissionStatuses';
import { useRemoteConfig } from './src/hooks/useRemoteConfig';
import { useSettings } from './src/hooks/useSettings';
import { useSplashGate } from './src/hooks/useSplashGate';
import { useSyncBadge } from './src/hooks/useSyncBadge';
import { useToast } from './src/hooks/useToast';
import { registerBackgroundSyncTask } from './src/background/task';
import { refreshGoalReminders, requestReminderPermission } from './src/reminders/goalReminders';
import { useReminderPopup } from './src/hooks/useReminderPopup';
import { dateKeyOfOffset } from './src/domain/dayKey';
import { ReminderPopup } from './src/ui/ReminderPopup';
import { requestBluetoothPermissions } from './src/ble/core';
import { buildFeedbackMailto } from './src/config/feedback';
import type { UserProfile } from './src/domain/profileRules';
import { APP_NAME } from './src/branding';
import * as Application from 'expo-application';
import * as WebBrowser from 'expo-web-browser';
import { BatteryOptimizationNotice, ConsentScreen, LoginScreen } from './src/ui/Account';
import { EpicScreen } from './src/ui/EpicScreen';
import { AboutScreen } from './src/ui/AboutScreen';
import { HealthMonitorScreen } from './src/ui/HealthMonitorScreen';
import { NotificationScreen } from './src/ui/NotificationScreen';
import { LeaderboardScreen } from './src/ui/wellness/LeaderboardScreen';
import { onOpenMessagesRequest } from './src/push/openSignal';
import { SettingScreen } from './src/ui/SettingScreen';
import { StatusBadge } from './src/ui/StatusBadge';
import { statusBadgeModel } from './src/ui/syncBadge';
import { Icon } from './src/ui/components';
import { Dashboard, type LiveMeasurement } from './src/ui/Dashboard';
import { HistoryScreen } from './src/ui/History';
import { MetricDetail } from './src/ui/MetricDetail';
import { backAction, initialScreen, type Screen } from './src/ui/navigation';
import { Onboarding } from './src/ui/Onboarding';
import { onboardingSteps, type OnboardingStep } from './src/ui/onboardingModel';
import { PairScreen } from './src/ui/PairScreen';
import { TabBar, type TabKey } from './src/ui/TabBar';
import { brand, colors, sehatBackground } from './src/ui/theme';
import { ToastHost } from './src/ui/Toast';
import { inter } from './src/ui/typography';

const TOP_INSET = Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 44;

export default function App() {
  // null = belum diputuskan (menunggu perangkat tersimpan dibaca); lihat efek di bawah.
  const [screen, setScreen] = useState<Screen | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('sehat');
  const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>('welcome');
  const toast = useToast();
  const settings = useSettings();
  const remote = useRemoteConfig();
  const permissions = usePermissionStatuses();

  // Ref yang dipakai bersama beberapa hook (dibuat di sini supaya hook tidak saling bergantung).
  const clientRef = useRef<BandSession | null>(null);
  const liveRef = useRef<LiveMeasurement>(null);
  const deviceRef = useRef<{ id: string; name: string; bandType?: BandType } | null>(null);

  const account = useEpicSehatAccount({
    // Dibaca saat pengiriman (bukan disalin), jadi selalu data terbaru.
    getUploadSource: () => ({
      snapshots: dayData.getSnapshots(),
      device: deviceRef.current,
      pressures: dayData.getPressures(),
    }),
  });
  const notifications = useNotifications(account.session?.accessToken ?? null);
  const leaderboard = useLeaderboardSummary(
    account.session?.accessToken ?? null,
    screen?.name === 'tabs' && activeTab === 'sehat',
  );
  const dayData = useDayData({ clientRef, liveRef, toast, pushUpload: account.pushToEpicSehat });
  const connection = useDeviceConnection({
    clientRef,
    liveRef,
    deviceRef,
    syncingRef: dayData.syncingRef,
    toast,
    loadDays: dayData.loadDays,
    addPressure: dayData.addPressure,
    addHeartReading: dayData.addHeartReading,
    clearData: dayData.clearAll,
    adoptDevice: dayData.adoptDevice,
    pushToEpicSehat: account.pushToEpicSehat,
    // Izin Bluetooth tidak boleh diminta sebelum onboarding selesai (lihat Onboarding).
    autoConnect: settings.loaded && settings.profile.onboardingDone,
  });

  const syncBadge = useSyncBadge(dayData.syncing, dayData.lastSyncedAt);

  // Splash native ditahan 1-2 detik, mengikuti pembacaan data lokal dan percobaan sambung pertama.
  useSplashGate({
    dataReady: settings.loaded && dayData.hydrated && connection.storedDevice !== undefined,
    connectionSettled:
      !(settings.loaded && settings.profile.onboardingDone) ||
      connection.initialAttemptDone ||
      connection.phase === 'connected',
  });

  // Daftarkan tugas cadangan sekali di awal (lihat src/background/task.ts).
  useEffect(() => {
    void registerBackgroundSyncTask();
  }, []);

  // Pengingat target: izin diminta sekali per pembukaan setelah onboarding
  // (saklarnya menyala sejak awal); jadwal disusun ulang tiap data, target, atau
  // saklar berubah, dan saat aplikasi kembali ke depan (hari bisa sudah berganti).
  const remindersReady = settings.loaded && settings.profile.onboardingDone && dayData.hydrated;
  const anyReminder = settings.reminders.steps || settings.reminders.sleep;
  useEffect(() => {
    if (remindersReady && anyReminder) void requestReminderPermission();
  }, [remindersReady, anyReminder]);
  useEffect(() => {
    if (!remindersReady) return;
    // Ditunda sebentar: penyimpanan selesai ditulis, dan perubahan beruntun cukup sekali.
    const timer = setTimeout(() => void refreshGoalReminders(), 1500);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshGoalReminders();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [remindersReady, dayData.days, settings.goals, settings.reminders]);

  const reminderPopup = useReminderPopup({
    ready: remindersReady,
    onHome: screen?.name === 'tabs',
    goals: settings.goals,
    prefs: settings.reminders,
    days: dayData.days,
    canFetch: connection.phase === 'connected' && !dayData.syncing,
    fetchYesterday: () => void dayData.loadDays([1], false, false),
  });
  // Tidak menimpa onboarding atau pemasangan perangkat; ketukan menunggu sampai selesai.
  const popup = screen && screen.name !== 'onboarding' && screen.name !== 'pair' ? reminderPopup.content : null;
  // Halaman detail hanya punya tampilan Hari Ini dan Kemarin.
  const popupDayOffset = popup ? [0, 1].find((offset) => dateKeyOfOffset(offset) === popup.dataDateKey) : undefined;
  const openPopupDetail = () => {
    if (!popup || popupDayOffset === undefined) return;
    reminderPopup.close();
    dayData.setDayOffset(popupDayOffset);
    void dayData.loadDays([popupDayOffset], false, false);
    setScreen({ name: 'detail', metric: popup.kind === 'steps' ? 'activity' : 'sleep' });
  };

  // Layar awal: onboarding bila belum selesai; selain itu, belum ada perangkat tersimpan
  // -> pasangkan, atau langsung ke tab (tersambung otomatis di latar, lihat useDeviceConnection).
  useEffect(() => {
    if (screen === null && settings.loaded && connection.storedDevice !== undefined) {
      setScreen(initialScreen(connection.storedDevice !== null, settings.profile.onboardingDone));
    }
  }, [screen, settings.loaded, settings.profile.onboardingDone, connection.storedDevice]);

  const steps = onboardingSteps(!!connection.storedDevice);

  /**
   * Syarat sinkron latar belakang (src/background/task.ts) benar-benar
   * berguna: pasien sudah masuk, menyetujui, dan pengiriman tidak
   * dinonaktifkan. Hanya dipakai untuk menampilkan ajakan menonaktifkan
   * optimisasi baterai pada kondisi itu - tugasnya sendiri didaftarkan
   * sekali di atas dan berjalan terlepas dari ini, dijadwalkan OS.
   */
  const backgroundSyncMatters = !!account.session && !!account.syncStatus?.consentGranted && account.syncStatus.syncEnabled;

  const goHome = () => {
    // Pengukuran langsung dimulai dari halaman detail; meninggalkannya
    // membatalkan pengukuran supaya sensor band tidak terus menyala dan
    // sinkronisasi tidak tertahan.
    if (liveRef.current) void connection.stopMeasure();
    setScreen({ name: 'tabs' });
    dayData.setDayOffset(0);
  };

  // Notifikasi diketuk: buka "Pesan dari klinik" setelah sesi dan layar awal siap.
  // Angkanya naik tiap ketukan dan dipakai sebagai key, supaya layar yang sudah terbuka dimuat ulang.
  const [openRequest, setOpenRequest] = useState(0);
  const handledRequestRef = useRef(0);
  useEffect(() => onOpenMessagesRequest(() => setOpenRequest((n) => n + 1)), []);
  useEffect(() => {
    if (openRequest === handledRequestRef.current) return;
    if (!account.sessionReady || !screen) return;
    handledRequestRef.current = openRequest;
    // Onboarding tidak dilompati, dan tanpa sesi tidak ada pesan untuk ditampilkan.
    if (screen.name === 'onboarding' || !account.session) return;
    if (screen.name === 'pair') connection.stopScanning();
    goHome();
    setScreen({ name: 'messages' });
    // goHome/connection dibaca dari render yang sama dengan screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest, screen, account.sessionReady, account.session]);

  // Tombol kembali Android: lihat backAction() di src/ui/navigation.ts.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!screen) return false;
      const action = backAction(screen, activeTab, { step: onboardingStep, steps });
      if (action.type === 'screen') {
        if (screen.name === 'pair') connection.stopScanning();
        goHome();
        return true;
      }
      if (action.type === 'tab') {
        setActiveTab(action.tab);
        return true;
      }
      if (action.type === 'onboarding') {
        setOnboardingStep(action.step);
        return true;
      }
      return false;
    });
    return () => subscription.remove();
    // goHome/connection dibaca dari render yang sama dengan screen & activeTab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, activeTab, onboardingStep, steps]);

  const openPair = () => {
    toast.clear();
    setScreen({ name: 'pair' });
  };

  const closePair = () => {
    connection.stopScanning();
    goHome();
  };

  const openAccountScreen = (name: 'login' | 'consent') => {
    account.setAccountError(null);
    setScreen(name === 'login' ? { name: 'login' } : { name: 'consent' });
  };

  const submitLogin = async (phone: string, password: string) => {
    const result = await account.submitLogin(phone, password);
    if (result) setScreen(result.needsConsent ? { name: 'consent' } : { name: 'tabs' });
  };

  const agreeConsent = async () => {
    if (await account.agreeConsent()) setScreen({ name: 'tabs' });
  };

  const connectFromPair = async (device: Parameters<typeof connection.connect>[0]) => {
    if (await connection.connect(device)) {
      setScreen({ name: 'tabs' });
      setActiveTab('sehat');
    }
  };

  /** Simpan profil dan tandai onboarding selesai; pemasangan baru langsung ke layar pasangkan. */
  const finishOnboarding = async (draft: Partial<UserProfile>) => {
    await settings.updateProfile({ ...draft, onboardingDone: true });
    setActiveTab('sehat');
    setScreen(connection.storedDevice ? { name: 'tabs' } : { name: 'pair' });
  };

  const connected = connection.phase === 'connected';

  // Saklar pengukuran otomatis hanya ada untuk perangkat yang menyimpan pengaturan itu sendiri (AirFit Pro).
  const autoMeasureProps =
    connection.connectedBandType === 'veepoo'
      ? {
          states: connection.autoMeasure,
          busy: connection.autoMeasureBusy,
          locked: dayData.syncing || connection.live !== null,
          onToggle: (item: AutoMeasureItem, enabled: boolean) => void connection.changeAutoMeasure(item, enabled),
        }
      : undefined;

  /** Buka halaman web (Bantuan, Privacy Policy, Term of Use) di dalam app. */
  const openInApp = async (url: string | null) => {
    if (!url) return;
    try {
      await WebBrowser.openBrowserAsync(url, { toolbarColor: brand.mint, controlsColor: brand.navy });
    } catch {
      toast.show('Halaman tidak bisa dibuka. Periksa koneksi internet.', 'error');
    }
  };

  /** Ulasan lewat aplikasi email; isi email hanya versi aplikasi dan keterangan ponsel. */
  const sendFeedback = async () => {
    if (!remote.feedbackEmail) return;
    const constants = Platform.constants as { Model?: string };
    const url = buildFeedbackMailto(remote.feedbackEmail, {
      appName: APP_NAME,
      appVersion: Application.nativeApplicationVersion ?? '?',
      buildNumber: Application.nativeBuildVersion ?? '?',
      os: `${Platform.OS === 'android' ? 'Android' : 'iOS'} ${Platform.Version}`,
      model: Platform.OS === 'android' ? (constants.Model ?? null) : null,
    });
    try {
      await Linking.openURL(url);
    } catch {
      toast.show('Tidak ada aplikasi email di ponsel ini.', 'warning');
    }
  };

  /** Memutuskan perangkat juga menghapus data tersimpan darinya, jadi minta konfirmasi. */
  const confirmDisconnect = () => {
    Alert.alert(
      connected ? 'Putuskan perangkat?' : 'Lupakan perangkat?',
      'Perangkat akan dilupakan dan data tersimpan dari perangkat ini dihapus dari ponsel. Data yang sudah terkirim ke EpicSehat tidak terpengaruh.',
      [
        { text: 'Batal', style: 'cancel' },
        { text: connected ? 'Putuskan' : 'Lupakan', style: 'destructive', onPress: () => void connection.disconnect() },
      ],
    );
  };
  // Target langkah untuk kartu/detail: level 2 (bawaan 8.000), sama seperti sebelum target bisa diatur.
  const stepGoal = settings.goals.stepLevels[1];

  /** "Hapus cache": data perangkat di ponsel dihapus (profil, target, perangkat, dan akun tidak disentuh), lalu hari ini diambil ulang bila tersambung. */
  const confirmClearCache = () => {
    Alert.alert(
      'Hapus cache?',
      'Riwayat data kesehatan dari perangkat yang tersimpan di ponsel ini akan dihapus. Data yang sudah terkirim ke EpicSehat tidak terpengaruh, dan data hari ini bisa diambil lagi dari perangkat.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (dayData.syncingRef.current) {
                toast.show('Tunggu sinkronisasi selesai sebelum menghapus cache.', 'warning');
                return;
              }
              await dayData.clearAll();
              toast.show('Cache dihapus.', 'success');
              if (connection.phase === 'connected') void dayData.loadDays([0], true, false);
            })();
          },
        },
      ],
    );
  };

  const refreshToday = () => (connected ? dayData.loadDays([0], true, false) : connection.reconnectNow());

  // Satu model untuk badge status dan untuk Dashboard (sapaan turun selama badge tampil).
  const badgeModel = statusBadgeModel({
    sync: syncBadge,
    phase: connection.phase,
    deviceName: connection.deviceName,
    hasStoredDevice: !!connection.storedDevice,
    lastSyncedMs: dayData.lastSyncedAt?.getTime() ?? null,
  });

  const renderTab = () => {
    if (activeTab === 'jurnal') {
      return (
        <HistoryScreen
          days={dayData.days}
          stepGoal={stepGoal}
          dayOffset={dayData.dayOffset}
          syncing={dayData.syncing}
          weekProgress={dayData.weekProgress}
          live={connection.live}
          liveBpm={connection.liveBpm}
          liveValue={connection.liveValue}
          pressures={dayData.pressures}
          onSelectDay={dayData.selectDay}
          onLoadWeek={dayData.loadWeek}
          onMeasure={connection.startMeasure}
          onStopMeasure={connection.stopMeasure}
        />
      );
    }
    if (activeTab === 'epic') {
      return (
        <EpicScreen
          ready={account.sessionReady}
          session={account.session}
          status={account.syncStatus}
          uploading={account.uploading}
          lastUploadedAt={account.lastUploadedAt}
          error={account.accountError}
          onLogin={() => openAccountScreen('login')}
          onConsent={() => openAccountScreen('consent')}
          onRetry={() => void account.refreshStatus()}
          onUpload={() => void dayData.loadDays([0], true, false)}
          onSignOut={() => void account.signOut(null)}
          unreadMessages={notifications.unreadCount}
          onOpenMessages={() => setScreen({ name: 'messages' })}
        />
      );
    }
    if (activeTab === 'setting') {
      return (
        <SettingScreen
          connected={connected}
          deviceName={connection.deviceName}
          deviceId={connection.storedDevice?.id ?? null}
          bandType={connection.connectedBandType ?? connection.storedDevice?.bandType ?? null}
          battery={connection.battery}
          syncing={dayData.syncing}
          lastSyncedAt={dayData.lastSyncedAt}
          onReconnect={() => void connection.reconnectNow()}
          onPair={openPair}
          onDisconnect={confirmDisconnect}
          profile={settings.profile}
          goals={settings.goals}
          onUpdateProfile={(changes) => void settings.updateProfile(changes)}
          onUpdateGoals={(changes) => void settings.updateGoals(changes)}
          reminders={settings.reminders}
          onUpdateReminders={(changes) => void settings.updateReminders(changes)}
          requestReminderPermission={requestReminderPermission}
          onOpenHealthMonitor={() => setScreen({ name: 'healthMonitor' })}
          permissions={permissions}
          onClearCache={confirmClearCache}
          remote={remote}
          onOpenHelp={() => void openInApp(remote.helpUrl)}
          onSendFeedback={() => void sendFeedback()}
          onOpenAbout={() => setScreen({ name: 'about' })}
          batteryNotice={backgroundSyncMatters ? <BatteryOptimizationNotice /> : null}
        />
      );
    }
    return (
      <Dashboard
        badgeVisible={badgeModel !== null}
        days={dayData.days}
        goals={settings.goals}
        gender={settings.profile.gender}
        syncing={dayData.syncing}
        signedIn={account.session !== null}
        pressures={dayData.pressures}
        bandType={connection.connectedBandType ?? connection.storedDevice?.bandType ?? null}
        live={connection.live}
        liveBpm={connection.liveBpm}
        liveValue={connection.liveValue}
        unreadMessages={account.session ? notifications.unreadCount : 0}
        onOpenMessages={() => setScreen({ name: 'messages' })}
        leaderboard={leaderboard}
        onOpenLeaderboard={() => setScreen({ name: 'leaderboard' })}
        onRefresh={() => {
          void refreshToday();
          void leaderboard.reload();
        }}
        onOpenMetric={(metric) => {
          // dayOffset dipakai bersama tab Riwayat; tanpa tombol periode di halaman detail, pastikan yang tampil hari ini.
          dayData.setDayOffset(0);
          setScreen({ name: 'detail', metric });
        }}
      />
    );
  };

  const renderScreen = () => {
    if (!screen) return null;
    if (screen.name === 'onboarding') {
      return (
        <Onboarding
          step={onboardingStep}
          steps={steps}
          onStepChange={setOnboardingStep}
          initial={settings.profile}
          onRequestBluetooth={requestBluetoothPermissions}
          privacyUrl={remote.privacyUrl}
          termsUrl={remote.termsUrl}
          onOpenUrl={(url) => void openInApp(url)}
          onFinish={(draft) => void finishOnboarding(draft)}
        />
      );
    }
    if (screen.name === 'healthMonitor') {
      return <HealthMonitorScreen autoMeasure={autoMeasureProps} connected={connected} onBack={goHome} />;
    }
    if (screen.name === 'leaderboard') {
      return <LeaderboardScreen token={account.session?.accessToken ?? ''} onBack={goHome} />;
    }
    if (screen.name === 'messages') {
      return (
        <NotificationScreen
          key={openRequest}
          items={notifications.items}
          unreadCount={notifications.unreadCount}
          hasMore={notifications.hasMore}
          loading={notifications.loading}
          loadingMore={notifications.loadingMore}
          error={notifications.error}
          loadMoreError={notifications.loadMoreError}
          onRefresh={notifications.refresh}
          onLoadMore={() => void notifications.loadMore()}
          onMarkRead={(ids) => void notifications.markRead(ids)}
          onDelete={notifications.remove}
          onBack={goHome}
        />
      );
    }
    if (screen.name === 'about') {
      return (
        <AboutScreen
          version={Application.nativeApplicationVersion ?? '?'}
          buildNumber={Application.nativeBuildVersion ?? '?'}
          remote={remote}
          onOpenPrivacy={() => void openInApp(remote.privacyUrl)}
          onOpenTerms={() => void openInApp(remote.termsUrl)}
          onBack={goHome}
        />
      );
    }
    if (screen.name === 'pair') {
      return (
        <PairScreen
          phase={connection.phase}
          devices={connection.devices}
          onScan={connection.scan}
          onConnect={(device) => void connectFromPair(device)}
          onBack={closePair}
          onPreview={
            __DEV__
              ? () => {
                  connection.previewUiOnly();
                  setScreen({ name: 'tabs' });
                }
              : undefined
          }
        />
      );
    }
    if (screen.name === 'detail') {
      return (
        <MetricDetail
          key={screen.metric}
          metric={screen.metric}
          days={dayData.days}
          stepGoal={stepGoal}
          dayOffset={dayData.dayOffset}
          syncing={dayData.syncing}
          weekProgress={dayData.weekProgress}
          live={connection.live}
          liveBpm={connection.liveBpm}
          liveValue={connection.liveValue}
          pressures={dayData.pressures}
          measurable={measurableMetricsFor(connection.connectedBandType).includes(screen.metric)}
          onBack={goHome}
          onSelectDay={dayData.selectDay}
          onLoadWeek={dayData.loadWeek}
          onMeasure={connection.startMeasure}
          onStopMeasure={connection.stopMeasure}
        />
      );
    }
    if (screen.name === 'diagnostics') {
      return (
        <ScrollView contentContainerStyle={styles.diagnostics}>
          <View style={styles.diagnosticsHeader}>
            <Pressable onPress={goHome} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kembali">
              <Icon name="arrow-left" size={26} color={colors.ink} />
            </Pressable>
            <Text style={styles.diagnosticsTitle}>Diagnostik</Text>
          </View>
          <Text style={styles.hint}>Paket mentah antara aplikasi dan perangkat, terbaru di atas.</Text>
          {connection.log.map((line, index) => (
            <Text key={`${index}-${line}`} style={styles.logLine}>
              {line}
            </Text>
          ))}
        </ScrollView>
      );
    }
    if (screen.name === 'login') {
      return <LoginScreen busy={account.accountBusy} error={account.accountError} onSubmit={submitLogin} onBack={goHome} />;
    }
    if (screen.name === 'consent') {
      return <ConsentScreen busy={account.accountBusy} error={account.accountError} onAgree={agreeConsent} onBack={goHome} />;
    }
    return (
      <View style={styles.tabScreen}>
        <View style={styles.tabContent}>
          {renderTab()}
          {activeTab === 'sehat' ? (
            <StatusBadge
              model={badgeModel}
              onAction={(type) => (type === 'pair' ? openPair() : void connection.reconnectNow())}
            />
          ) : null}
        </View>
        <TabBar active={activeTab} onChange={setActiveTab} />
      </View>
    );
  };

  return (
    <SafeAreaProvider>
      {/* Tepi bawah: semua layar berhenti di atas tombol/gesture bar sistem Android (aplikasi berjalan edge-to-edge). */}
      <SafeAreaView
        edges={['bottom']}
        // Semua tab (Sehat, Jurnal, Epic, Setting) berlatar krem, termasuk strip status bar dan tombol sistem.
        style={[styles.screen, screen?.name === 'tabs' && { backgroundColor: sehatBackground }]}
      >
        <StatusBar style="dark" />
        <ToastHost toast={toast.toast} top={TOP_INSET + 8} onDismiss={toast.clear} />
        {renderScreen()}
        {popup ? (
          <ReminderPopup
            content={popup}
            onDetail={popupDayOffset === undefined ? undefined : openPopupDetail}
            onClose={reminderPopup.close}
          />
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: TOP_INSET,
  },
  tabScreen: { flex: 1 },
  tabContent: { flex: 1 },
  hint: { fontFamily: inter.regular, fontSize: 12, color: colors.muted, marginTop: 12, lineHeight: 17 },
  diagnostics: { padding: 16, paddingBottom: 40 },
  diagnosticsHeader: { flexDirection: 'row', alignItems: 'center' },
  diagnosticsTitle: { fontSize: 20, letterSpacing: 0.38, fontFamily: inter.bold, color: colors.ink, marginLeft: 12 },
  logLine: { fontFamily: 'monospace', fontSize: 10, color: colors.muted, marginTop: 2 },
});
