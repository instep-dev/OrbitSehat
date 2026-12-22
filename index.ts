import { registerRootComponent } from 'expo';

// Harus diimpor sebelum registerRootComponent (dan tetap diimpor walau tidak
// dipakai langsung di sini): mendaftarkan TaskManager.defineTask pada scope
// modul, yang harus ada sejak aplikasi dimuat, termasuk saat dimuat ulang di
// latar belakang oleh OS tanpa UI sama sekali.
import './src/background/task';

import App from './App';
import { registerPushOpenHandlers } from './src/push/pushOpen';

registerPushOpenHandlers();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
