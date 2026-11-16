import { registerRootComponent } from 'expo';

// Harus diimpor sebelum registerRootComponent (dan tetap diimpor walau tidak
// dipakai langsung di sini): keduanya mendaftarkan handler pada scope modul
// (notifee.registerForegroundService, TaskManager.defineTask) yang harus ada
// sejak aplikasi dimuat, termasuk saat dimuat ulang di latar belakang oleh OS
// tanpa UI sama sekali.
import './src/background/service';
import './src/background/task';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
