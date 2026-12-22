import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { Photo } from '../../api/checkin';

// Server membatasi body 5 MB: sisi terpanjang 1600 px dan JPEG 0,7 jauh di bawahnya.
const MAX_SIDE = 1600;

export interface PickedPhoto extends Photo {
  uri: string;
}

/** Ambil foto dari kamera atau galeri, lalu perkecil. null bila dibatalkan. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickedPhoto | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Izin kamera belum diberikan. Aktifkan lewat pengaturan aplikasi.');
  }
  const launch = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const picked = await launch({ mediaTypes: ['images'], quality: 1 });
  if (picked.canceled) return null;
  const asset = picked.assets[0];

  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE) {
    context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
  if (!saved.base64) throw new Error('Foto tidak bisa diproses.');
  return { uri: saved.uri, base64: saved.base64, mimeType: 'image/jpeg' };
}
