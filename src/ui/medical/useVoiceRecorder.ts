import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';

import type { VoiceRecording } from '../../api/medical';

/** Batas server: pesan suara maksimal 1 menit. */
export const MAX_SECONDS = 60;

// M4A/AAC mono 64 kbps: 1 menit sekitar 0,5 MB, jauh di bawah batas body server.
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };

export function useVoiceRecorder() {
  const recorder = useAudioRecorder(OPTIONS);
  const status = useAudioRecorderState(recorder, 250);
  const [recording, setRecording] = useState<VoiceRecording | null>(null);
  const [active, setActive] = useState(false);
  const startedAt = useRef(0);

  const start = async () => {
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) throw new Error('Izin mikrofon belum diberikan. Aktifkan lewat pengaturan aplikasi.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    startedAt.current = Date.now();
    setRecording(null);
    setActive(true);
  };

  const stop = async () => {
    setActive(false);
    const durationSeconds = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)));
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (!recorder.uri) throw new Error('Rekaman tidak tersimpan. Silakan rekam ulang.');
    setRecording({ base64: await new File(recorder.uri).base64(), durationSeconds });
  };

  const seconds = Math.min(MAX_SECONDS, Math.floor(status.durationMillis / 1000));

  // Berhenti sendiri di batas 1 menit.
  useEffect(() => {
    if (active && seconds >= MAX_SECONDS) void stop().catch(() => undefined);
    // `stop` dibuat ulang tiap render; pemicunya hanya waktu rekam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, seconds]);

  return { active, seconds, recording, start, stop, discard: () => setRecording(null) };
}
