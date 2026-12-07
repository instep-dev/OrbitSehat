# Daftar uji perangkat Orbita 1.1.0 (Fase 0-6)

Uji pada tiap jenis perangkat: AirFit, Fit Band Type-A, AirFit Pro (Veepoo), Smart Ring R99 (YCBT).
Gunakan APK build preview 1.1.0 (bukan dev client lama, karena modul native baru).

## Semua perangkat
1. Pasang baru: onboarding (lewati dan isi), izin Bluetooth, pindai, sambung, masuk Sehat. Splash 1-2 detik.
2. Offline: matikan Bluetooth perangkat, buka app. Data cache tampil, badge "Perangkat tidak terhubung · data terakhir HH:MM".
3. Reconnect: nyalakan lagi, ketuk badge. Badge kuning "Menyinkronkan" lalu hijau "Tersinkron".
4. Lewat tengah malam: biarkan app terbuka melewati 00:00. "Hari ini" harus pindah ke tanggal baru, data kemarin tidak tertimpa.
5. Hapus cache (Setting > System): data hilang, profil/goals/pairing tetap. Putuskan perangkat: konfirmasi, cache ikut terhapus.
6. Cache 7 hari: buka Jurnal, pilih hari lama saat offline; data muncul dari cache.
7. Profil/Goals: ubah, termasuk isian tidak valid; kartu raport di Sehat ikut berubah; hero mengikuti jenis kelamin.
8. Izin: cabut Notifikasi dan Perangkat di sekitar lewat Pengaturan sistem, kembali ke app; status berubah.
9. Bantuan terbuka di dalam app; Privacy/ToU/Ulasan "Belum tersedia" bila endpoint config belum ada.
10. Tombol kembali Android: onboarding mundur per langkah; layar penuh ke tab; tab lain ke Sehat; lalu keluar.

## Khusus
- AirFit Pro: Health Monitor > Pengukuran Otomatis berfungsi. Perangkat lain: tertulis tidak didukung.
- Epic: login, persetujuan, kirim sekarang, Sign Out (Batal tidak mengeluarkan akun).
- Upgrade dari 1.0.0: data/sesi lama tetap, perangkat tersimpan melewati langkah pairing.
