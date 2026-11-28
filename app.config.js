// Dynamic config (bukan app.json statis) supaya build profile "development" bisa
// pakai applicationId/nama berbeda dari "preview"/"production" - lihat APP_VARIANT
// di eas.json. Dengan ini APK dev-client dan APK preview bisa terpasang bersamaan
// di HP yang sama, bukan saling menimpa.
const IS_DEV = process.env.APP_VARIANT === 'development';

module.exports = {
  expo: {
    name: IS_DEV ? 'OrbitSehat Dev' : 'OrbitSehat',
    slug: 'orbitsehat',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    ios: {
      supportsTablet: true,
      bundleIdentifier: IS_DEV ? 'com.orbitsehat.app.dev' : 'com.orbitsehat.app',
    },
    android: {
      package: IS_DEV ? 'com.orbitsehat.app.dev' : 'com.orbitsehat.app',
      permissions: ['android.permission.BLUETOOTH', 'android.permission.BLUETOOTH_ADMIN', 'android.permission.BLUETOOTH_CONNECT'],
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
          bluetoothAlwaysPermission: 'OrbitSehat memakai Bluetooth untuk membaca data kesehatan dari perangkat Anda.',
        },
      ],
      'expo-dev-client',
      'expo-font',
      'expo-secure-store',
      'expo-background-task',
      [
        'expo-build-properties',
        {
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
