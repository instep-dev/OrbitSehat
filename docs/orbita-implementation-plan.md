# Rencana Implementasi: OrbitSehat → Orbita

Status: disetujui 2026-12-06. Fase 0-6 selesai; Fase 7: test unit dan daftar uji (docs/orbita-device-test-checklist.md) siap, uji perangkat dan build preview menunggu pengguna. Semua di working tree, belum di-commit.

## Keputusan yang sudah ditetapkan

| Topik | Keputusan |
|---|---|
| Package ID / slug / kunci storage / nama task / endpoint | **Tidak diubah** (`com.orbitsehat.app`, `orbitsehat_*`, `orbitsehat-background-sync`, `/wearable/orbitsehat/*`). Hanya nama tampilan yang menjadi "Orbita". |
| Leaderboard | Kartu **placeholder** ("Segera hadir"). |
| Notifikasi | Isi/jenis notifikasi **belum ditentukan**; dikerjakan di fase berikutnya setelah integrasi epicSehat. Langkah notifikasi di onboarding ditunda. |
| Ambang Score & label level aktivitas | Pakai usulan (lihat bawah). |
| Profil (jenis kelamin, tahun lahir, berat, tinggi, panjang langkah) | **Hanya di app**, tidak ditulis ke perangkat. |
| Halaman web (Bantuan, Privacy Policy, Term of Use) | Dibuka **di dalam app** via `expo-web-browser`. |
| `assets/card-*.png` dan ilustrasi ring/band/watch | **Tidak dipakai dulu.** Kartu parameter memakai ikon vektor; kartu Device memakai ikon placeholder. Diganti saat aset siap. |

## Usulan ambang (dapat diubah, satu file konstanta)

Level aktivitas (default level 3000 / 8000 / 12000, bisa diubah di Goals):
- < level 1: "Kurang aktif"; level 1–2: "Cukup aktif"; level 2–3: "Aktif"; ≥ level 3: "Sangat aktif".
- Target "next level" = level terdekat yang belum tercapai; setelah level 3: "Level tertinggi tercapai".

Score per parameter memakai label lunak (Baik / Perhatian / Perlu perhatian), bukan diagnosis:
- Detak jantung istirahat: 60–100 baik; 50–59 atau 101–110 perhatian; di luar itu perlu perhatian.
- SpO2: ≥95 baik; 92–94 perhatian; <92 perlu perhatian.
- Tidur: ≥ target tidur baik; ≥ 75% target perhatian; di bawah itu perlu perhatian.
- HRV: dibandingkan rata-rata 7 hari pengguna sendiri (baik jika ≥ 90% rata-rata), bukan angka mutlak.
- Stres: memakai `stressLevel()` yang sudah ada.
- Tekanan darah: label netral ("Perkiraan") dengan badge "Referensi Non-Diagnosis"; tanpa warna merah.

## Fase 0 — Fondasi (tanpa perubahan tampilan)
1. Pecah `App.tsx` menjadi hook: `useDeviceConnection`, `useEpicSehatAccount`, `useDayData`, `useToast`.
2. Pisahkan navigasi dari status koneksi: tab selalu tampil; layar pindai menjadi sub-layar "Tambah perangkat".
3. `resetToIdle` tidak lagi menghapus data atau memindahkan layar; hanya status koneksi yang berubah.
4. Kunci data hari: selisih hari → tanggal `YYYY-MM-DD` (memperbaiki bug lewat tengah malam).
5. Pemberitahuan memakai toast bertingkat (info/sukses/peringatan/galat), bukan satu banner merah.
6. Test untuk kunci tanggal dan logika hook yang bisa diuji.

## Fase 1 — Penyimpanan lokal
- `src/storage/profile.ts`, `src/storage/goals.ts` (menggantikan `STEP_GOAL`), `src/storage/dayCache.ts`.
- Cache: satu kunci per tanggal + waktu ambil, pangkas > 7 hari. Hari ini dan kemarin selalu diambil ulang; hari lain dari cache bila ada. Hasil tekanan darah ikut disimpan.
- Sinkron latar belakang ikut menulis ke cache.
- `clearDeviceCache()`: hanya cache hari + tekanan darah; profil, goals, pairing, sesi tidak disentuh. Dengan konfirmasi.
- Opsional: `fetchDays()` per adapter untuk protokol yang mengirim seluruh buffer sekaligus.

## Fase 2 — Rebrand + satu build native
- `name`: "Orbita" / "Orbita Dev"; semua teks UI, teks izin Bluetooth, `appVersion.ts`; "Orbita by epicSehat" di Tentang.
- Tambah: `expo-splash-screen`, `expo-web-browser`, font condensed (`expo-font`), izin `POST_NOTIFICATIONS` (dideklarasikan sekarang agar tidak butuh APK kedua nanti, meski belum dipakai).
- Perubahan ini butuh APK baru; sisanya bisa lewat OTA.

## Fase 3 — Navigasi, onboarding, splash
- TabBar 4 tab: Sehat · Jurnal · Epic · Setting; bar dilebarkan (margin 20 → 12, padding item dikurangi). Tab Epic dan Setting sementara memakai isi lama tab Akun yang dipecah dua (akun epicSehat di Epic; perangkat/cache/pengukuran otomatis di Setting); dirombak di Fase 5-6.
- Onboarding (tiap langkah profil bisa dilewati; langkah notifikasi ditunda): sambutan → jenis kelamin → tahun lahir → berat & tinggi → panjang langkah (default ≈ tinggi × 0,415 pria / 0,413 wanita) → izin Bluetooth → pindai perangkat. Pengguna lama dengan perangkat tersimpan melewati langkah pairing. Izin Bluetooth tidak lagi diminta otomatis sebelum onboarding selesai.
- Splash: minimal 1 dtk, maksimal 2 dtk, berjalan paralel dengan muat cache + reconnect; setelah itu masuk ke Sehat dengan data cache dan badge "Menyambungkan…".

## Fase 4 — Halaman Sehat
Urutan: badge status (kuning "Menyinkronkan…" → hijau "Tersinkron"; abu/merah "Perangkat tidak terhubung · data terakhir HH:MM", bisa diketuk untuk reconnect) → hero (latar `orbita-hero1-F/M.jpg` sesuai jenis kelamin, gradasi agar teks terbaca) → kartu raport aktivitas (rasio 1:5) → kartu Leaderboard placeholder → grid 2 kolom kartu bujursangkar (Tidur, Detak jantung, Tekanan darah, SpO2, HRV, Stres) lewat satu komponen `MetricTile`.

## Fase 5 — Halaman Setting
Device (ikon placeholder, nama, MAC [iOS: ID perangkat], baterai, Disconnect) → Profil → Goals → Health Monitor (sub-halaman Pengukuran Otomatis; "tidak didukung" untuk perangkat selain AirFit Pro) → System (Hapus cache, Izin Notifikasi & Nearby Devices via `Linking.openSettings()`, Bantuan, Ulasan `mailto:` tanpa data kesehatan, Tentang Orbita) → Info & Catatan (placeholder).
URL Bantuan/Privacy/ToU/email dibaca dari config jarak jauh bila tersedia, dengan nilai bawaan lokal bila offline.

## Fase 6 — Halaman Epic
- Belum login: tombol masuk + kartu "Ingin dipantau…".
- Sudah login: profil (nama + status consent/sync yang sudah ada), Raport singkat, menu fungsi lain, Sign Out. Raport dan menu lain berupa placeholder sampai API EpicSehat tersedia.

## Fase 7 — Uji dan rilis
Test unit (level aktivitas, score, cache, profil); uji nyata pada 4 jenis perangkat (offline, reconnect, lewat tengah malam, hapus cache); build preview, lalu OTA.

## Ketergantungan di luar app
- Endpoint EpicSehat: profil, raport, menu fungsi, leaderboard (nanti), config URL admin.
- Privacy Policy harus menyebut cache data kesehatan lokal yang tidak terenkripsi.
- Notifikasi: tentukan jenis setelah integrasi epicSehat.

## Kontrak endpoint konfigurasi (dibutuhkan Fase 5)
`GET {API_BASE_URL}/api/v1/orbita/config`, publik (tanpa token). Semua bidang opsional; bidang yang tidak ada atau tidak valid diabaikan, `null` mengosongkan:
```json
{
  "helpUrl": "https://…",        // https saja
  "privacyUrl": "https://…",     // https saja
  "termsUrl": "https://…",       // https saja
  "feedbackEmail": "admin@…",    // alamat email sederhana
  "notes": ["paragraf info/catatan", "…"]  // maks. 10 item, 500 karakter
}
```
Selama endpoint ini belum ada, Privacy Policy, Term of Use, dan Ulasan tampil "Belum tersedia" (hanya Bantuan punya bawaan: https://epicsehat.com).
