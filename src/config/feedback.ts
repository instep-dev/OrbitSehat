export interface FeedbackContext {
  appName: string;
  appVersion: string;
  buildNumber: string;
  /** Mis. "Android 14". */
  os: string;
  /** Model ponsel bila diketahui. */
  model: string | null;
}

/**
 * Tautan mailto untuk "Ulasan". Isinya HANYA versi aplikasi dan keterangan
 * ponsel untuk membantu admin menelusuri masalah - tidak ada data kesehatan,
 * profil, atau identitas apa pun.
 */
export function buildFeedbackMailto(email: string, context: FeedbackContext): string {
  const subject = `Ulasan ${context.appName} ${context.appVersion}`;
  const body = [
    '',
    '',
    '---',
    `Aplikasi: ${context.appName} ${context.appVersion} (build ${context.buildNumber})`,
    `Sistem: ${context.os}`,
    ...(context.model ? [`Perangkat: ${context.model}`] : []),
  ].join('\n');
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
