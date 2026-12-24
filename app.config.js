// Dynamic config (bukan app.json statis) supaya build profile "development" bisa
// pakai applicationId/nama berbeda dari "preview"/"production" - lihat APP_VARIANT
// di eas.json. Dengan ini APK dev-client dan APK preview bisa terpasang bersamaan
// di HP yang sama, bukan saling menimpa.
const IS_DEV = process.env.APP_VARIANT === 'development';

module.exports = {
  expo: {
    name: IS_DEV ? 'Orbita Dev' : 'Orbita',
    slug: 'orbitsehat',
    // Dinaikkan dari 1.0.0 karena runtimeVersion memakai policy 'appVersion': build ini menambah
    // modul native (splash, web-browser, application, font, izin notifikasi), jadi update OTA
    // yang memakainya tidak boleh sampai ke APK 1.0.0 lama yang belum punya modul itu.
    // 1.2.0: menambah expo-image-picker, expo-image-manipulator (foto check-in), expo-audio, dan
    // expo-file-system (pesan suara keluhan).
    version: '1.2.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    ios: {
      supportsTablet: false,
      bundleIdentifier: IS_DEV ? 'com.orbitsehat.app.dev' : 'com.orbitsehat.app',
      // Konfigurasi Firebase per varian (project staging untuk .dev, production untuk lainnya).
      googleServicesFile: IS_DEV ? './GoogleService-Info.dev.plist' : './GoogleService-Info.plist',
      // Push notification (FCM lewat APNs). Kunci APNs (.p8) diunggah di Firebase Console > Cloud Messaging.
      entitlements: { 'aps-environment': IS_DEV ? 'development' : 'production' },
      config: {
        // Hanya HTTPS dan penyimpanan aman bawaan sistem: dikecualikan dari aturan ekspor enkripsi Apple.
        usesNonExemptEncryption: false,
      },
    },
    android: {
      package: IS_DEV ? 'com.orbitsehat.app.dev' : 'com.orbitsehat.app',
      // Konfigurasi Firebase per varian (project staging untuk .dev, production untuk lainnya).
      googleServicesFile: IS_DEV ? './google-services.dev.json' : './google-services.json',
      permissions: [
        'android.permission.BLUETOOTH',
        'android.permission.BLUETOOTH_ADMIN',
        'android.permission.BLUETOOTH_CONNECT',
        // Android 13+: dideklarasikan sekarang agar tidak butuh APK baru saat notifikasi dipakai nanti.
        'android.permission.POST_NOTIFICATIONS',
      ],
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      [
        'react-native-ble-plx',
        {
          isBackgroundEnabled: false,
          neverForLocation: true,
          bluetoothAlwaysPermission: 'Orbita memakai Bluetooth untuk membaca data kesehatan dari perangkat Anda.',
        },
      ],
      'expo-dev-client',
      // Push notification EpicSehat (FCM). Membaca googleServicesFile di atas dan memasang plugin Gradle/Podfile-nya.
      '@react-native-firebase/app',
      '@react-native-firebase/messaging',
      [
        'expo-font',
        {
          // Font condensed untuk angka besar di kartu parameter; ditanam di build native supaya
          // tersedia sejak frame pertama (tanpa kedip font cadangan).
          fonts: [
            './node_modules/@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.ttf',
            './node_modules/@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf',
            // Inter untuk tipografi gaya iOS di halaman Sehat (src/ui/typography.ts); nama keluarga = nama berkas.
            './node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf',
            './node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf',
            './node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf',
          ],
        },
      ],
      [
        'expo-splash-screen',
        {
          // PLACEHOLDER: ganti assets/orbita-splash-placeholder.png dengan logo Orbita.
          image: './assets/orbita-splash-placeholder.png',
          imageWidth: 240,
          resizeMode: 'contain',
          backgroundColor: '#91FAD3',
        },
      ],
      [
        'expo-image-picker',
        {
          cameraPermission: 'Orbita memakai kamera untuk memotret makanan dan aktivitas yang Anda laporkan.',
          photosPermission: 'Orbita membuka foto yang Anda pilih untuk dilaporkan ke klinik.',
          microphonePermission: 'Orbita memakai mikrofon untuk merekam pesan suara keluhan Anda.',
        },
      ],
      [
        'expo-audio',
        {
          microphonePermission: 'Orbita memakai mikrofon untuk merekam pesan suara keluhan Anda.',
          // Hanya merekam saat layar terbuka: tanpa layanan latar belakang.
          enableBackgroundPlayback: false,
          enableBackgroundRecording: false,
        },
      ],
      'expo-web-browser',
      'expo-secure-store',
      'expo-background-task',
      [
        'expo-build-properties',
        {
          // @react-native-firebase 27 (SPM) di iOS wajib framework dinamis;
          // dengan 'static', pod install gagal.
          ios: { useFrameworks: 'dynamic' },
          android: {
            extraProguardRules:
              '-keep class * extends androidx.room.RoomDatabase\n-keep class androidx.work.impl.WorkDatabase_Impl { *; }\n-keepclassmembers class * extends androidx.room.RoomDatabase {\n    public <init>();\n}\n-keep class androidx.work.impl.** { *; }\n-dontwarn androidx.work.**',
          },
        },
      ],
    ],
    extra: {
      eas: {
        projectId: '4c4fd31c-7969-4e17-9a32-312c6ccad052',
      },
    },
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: {
      url: 'https://u.expo.dev/4c4fd31c-7969-4e17-9a32-312c6ccad052',
    },
  },
};
