import { useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { Button } from '../components';
import { errorText, Field, Notice } from './parts';
import { pickPhoto, type PickedPhoto } from './photo';

/** Foto (kamera/galeri) atau, sebagai gantinya, deskripsi tulisan. */
export function PhotoInput(props: {
  photo: PickedPhoto | null;
  description: string;
  descriptionLabel: string;
  placeholder: string;
  disabled: boolean;
  onPhoto: (photo: PickedPhoto | null) => void;
  onDescription: (text: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const pick = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const photo = await pickPhoto(source);
      if (photo) props.onPhoto(photo);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      {props.photo ? <Image source={{ uri: props.photo.uri }} style={styles.preview} accessibilityLabel="Foto terpilih" /> : null}
      <Button label="Ambil foto" icon="camera-outline" disabled={props.disabled} onPress={() => void pick('camera')} />
      <Button label="Pilih dari galeri" icon="image-outline" variant="outline" disabled={props.disabled} onPress={() => void pick('library')} />
      {error ? <Notice tone="alert" text={error} /> : null}
      {props.photo ? (
        <Button label="Hapus foto" icon="close" variant="outline" disabled={props.disabled} onPress={() => props.onPhoto(null)} />
      ) : (
        <Field
          label={props.descriptionLabel}
          placeholder={props.placeholder}
          multiline
          maxLength={1000}
          editable={!props.disabled}
          value={props.description}
          onChangeText={props.onDescription}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: 16 },
});
