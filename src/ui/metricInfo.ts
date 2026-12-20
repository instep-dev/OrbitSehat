import type { MetricKey } from './metrics';

/** Satu blok info: judul bagian, paragraf, butir (dengan label tebal opsional), atau baris rentang berwarna. */
export type InfoBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'bullet'; label?: string; text: string }
  | { kind: 'range'; color: string; text: string };

const DISCLAIMER: InfoBlock = {
  kind: 'paragraph',
  text: 'Hasil pengukuran hanya untuk referensi dan tidak dimaksudkan sebagai dasar diagnosis medis.',
};

// Warna rentang SpO2 sama dengan SCORE_COLORS di scores.ts (hijau, oranye, merah).
const GREEN = '#1f9d55';
const ORANGE = '#c77700';
const RED = '#c62828';

/**
 * Info tambahan per parameter di tab Jurnal. Tekanan darah sengaja tidak ada: ia tidak tampil di Jurnal
 * (lihat History.tsx), dan layar detailnya dari Sehat punya catatan sendiri.
 */
const INFO: Partial<Record<MetricKey, InfoBlock[]>> = {
  activity: [
    { kind: 'heading', text: 'Langkah' },
    {
      kind: 'paragraph',
      text: 'Menunjukkan jumlah langkah Anda sepanjang hari, dihitung dari sensor gerak pada perangkat. Gerakan tangan yang bukan berjalan, seperti mengetik atau mengendarai kendaraan, kadang ikut terhitung sebagai langkah. Hasilnya adalah perkiraan, bukan angka yang pasti.',
    },
    { kind: 'heading', text: 'Kalori Aktif' },
    {
      kind: 'paragraph',
      text: 'Perkiraan energi yang dibakar dari aktivitas fisik, tidak termasuk energi yang dibakar saat istirahat. Dihitung dari data gerakan, detak jantung, dan profil Anda (usia, berat badan, tinggi badan).',
    },
    DISCLAIMER,
  ],
  heart: [
    { kind: 'heading', text: 'Detak Jantung' },
    {
      kind: 'paragraph',
      text: 'Menunjukkan jumlah detak jantung Anda per menit (bpm), diukur dari sensor optik pada perangkat. Detak jantung berubah mengikuti aktivitas, emosi, suhu, dan kondisi tubuh. Pengukuran paling akurat saat Anda diam dan perangkat terpasang pas di pergelangan tangan.',
    },
    { kind: 'heading', text: 'Resting Heart Rate' },
    {
      kind: 'paragraph',
      text: 'Detak jantung saat istirahat adalah jumlah detak jantung Anda per menit ketika Anda sedang beristirahat. Ini merupakan indikator penting bagi kesehatan kardiovaskular dan paling baik diukur sesaat setelah bangun tidur di pagi hari.',
    },
    {
      kind: 'paragraph',
      text: 'Detak jantung istirahat yang ideal adalah 60-100 bpm. Orang dengan detak jantung istirahat di luar rentang ini memiliki kemungkinan lebih besar untuk mengembangkan penyakit kardiovaskular. Anda dapat memperbaiki detak jantung istirahat Anda dengan berolahraga secara teratur.',
    },
    DISCLAIMER,
  ],
  hrv: [
    { kind: 'heading', text: 'Heart Rate Variability (HRV)' },
    {
      kind: 'paragraph',
      text: 'HRV (variabilitas detak jantung) mencerminkan variasi kecil pada selang waktu antar detak jantung dan merupakan indikator utama dalam menilai kesehatan fisik dan pemulihan tubuh. HRV umumnya berada pada kisaran 19-75 ms. Sampai batas tertentu, HRV yang lebih tinggi menunjukkan bahwa tubuh Anda memiliki kemampuan beradaptasi yang lebih baik.',
    },
    {
      kind: 'paragraph',
      text: 'Pengukuran variabilitas detak jantung bergantung pada data sensor saat Anda sedang beristirahat. Data HRV yang dihasilkan saat Anda sedang beraktivitas mungkin bernilai lebih rendah atau bahkan tidak tersedia sama sekali.',
    },
    DISCLAIMER,
  ],
  spo2: [
    { kind: 'heading', text: 'Saturasi oksigen darah (SpO2)' },
    {
      kind: 'paragraph',
      text: 'SpO2 adalah persentase hemoglobin dalam darah Anda yang mengandung oksigen (HbO2), dan merupakan indikator vital yang penting. Berikut rentang acuan pengukuruan:',
    },
    { kind: 'range', color: GREEN, text: '>= 90% (hijau)' },
    { kind: 'range', color: ORANGE, text: '70%-89% (oranye)' },
    { kind: 'range', color: RED, text: '< 70% (merah)' },
    {
      kind: 'paragraph',
      text: 'Faktor eksternal tertentu dapat memengaruhi akurasi, seperti perfusi darah, bulu lengan, dan suhu. Saat pengukuran otomatis diaktifkan, SpO2 akan diukur dan dicatat ketika Anda sedang beristirahat. Akibatnya, daya tahan baterai mungkin menjadi lebih singkat.',
    },
    DISCLAIMER,
  ],
  sleep: [
    {
      kind: 'paragraph',
      text: 'Tidur terbagi menjadi tahap non-REM (ringan dan dalam) serta tahap REM. Tubuh berpindah di antara tahap-tahap ini dalam siklus sekitar 90 menit, dan semalam biasanya terjadi 4-6 siklus.',
    },
    {
      kind: 'bullet',
      label: 'Tidur ringan (light sleep):',
      text: 'Ini tahap peralihan antara terjaga dan tidur lelap, dan porsinya paling besar, sekitar separuh dari total tidur. Detak jantung dan pernapasan mulai melambat, suhu tubuh turun sedikit, dan Anda masih mudah terbangun oleh suara atau gerakan.',
    },
    {
      kind: 'bullet',
      label: 'Tidur dalam (deep sleep):',
      text: 'Pada tahap ini tubuh paling rileks. Detak jantung dan napas melambat, otot mengendur, dan Anda sulit dibangunkan. Tahap ini dikaitkan dengan pemulihan fisik, perbaikan jaringan, dan penguatan sistem imun. Porsinya lebih banyak di paruh awal malam, dan biasanya sekitar 10-25% dari total tidur orang dewasa.',
    },
    {
      kind: 'bullet',
      label: 'REM (rapid eye movement):',
      text: 'Pada tahap ini mata bergerak cepat di balik kelopak, otak sangat aktif, dan sebagian besar mimpi yang jelas terjadi di sini. Tubuh sementara "dilumpuhkan" agar mimpi tidak ikut digerakkan. REM dikaitkan dengan pengolahan memori, belajar, dan pengaturan emosi. Porsinya lebih banyak di paruh akhir malam, sekitar 20-25% dari total tidur.',
    },
    { kind: 'heading', text: 'Skor Tidur' },
    {
      kind: 'paragraph',
      text: 'Skor tidur adalah penilaian terhadap kualitas tidur Anda dan didasarkan pada sejumlah parameter, termasuk total waktu tidur dan rasio antar fase tidur. Tidur dalam merupakan faktor yang paling penting. Tidur dalam yang kurang atau terputus-putus berarti otak tidak dapat pulih dengan baik, sehingga meskipun Anda tidur cukup lama, Anda tetap akan merasa lelah saat bangun.',
    },
    { kind: 'heading', text: 'Catatan Pengukuran' },
    {
      kind: 'paragraph',
      text: 'Tidur harus berlangsung minimal 3 jam agar dimasukkan dalam perhitungan; jika kurang, akan dihitung sebagai tidur siang singkat (nap). Ini bukan perangkat medis. Data dan rekomendasi tidur hanya diberikan sebagai referensi.',
    },
  ],
  stress: [
    {
      kind: 'paragraph',
      text: 'Pengukuran stres memperkirakan tingkat ketegangan tubuh Anda berdasarkan variabilitas detak jantung (HRV). Saat tubuh rileks, HRV cenderung lebih tinggi. Saat tegang atau tertekan, HRV cenderung lebih rendah. Hasilnya biasanya ditampilkan sebagai skor atau kategori, misalnya santai, normal, sedang, dan tinggi.',
    },
    {
      kind: 'paragraph',
      text: 'Pengukuran paling akurat saat Anda diam. Aktivitas fisik, kafein, kurang tidur, atau sakit juga bisa menurunkan HRV dan membuat skor tampak lebih tinggi, meski Anda tidak sedang stres secara emosional. Beberapa perangkat juga menyediakan latihan pernapasan untuk membantu menurunkan stres.',
    },
    DISCLAIMER,
  ],
};

/** Info tambahan untuk parameter di tab Jurnal; null bila parameter itu belum punya (pakai placeholder). */
export function metricInfo(key: MetricKey): InfoBlock[] | null {
  return INFO[key] ?? null;
}
