import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { privateFile } from '@/storage/privateFiles';

const NAME = 'obhijoghub-capture.png';

/** Reads a picked or shared picture as a data URL for the screenshot page. */
export async function readAsDataUrl(uri: string, type: string): Promise<string> {
  if (Platform.OS !== 'web') return `data:${type};base64,${await new File(uri).base64()}`;
  const blob = await (await fetch(uri)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Saves the approved PNG in the app's private cache and hashes exactly the bytes to be uploaded. */
export async function savePng(base64: string) {
  let bytes: Uint8Array<ArrayBuffer>;
  let uri: string;
  if (Platform.OS === 'web') {
    bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    uri = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  } else {
    const file = privateFile(`capture-${Date.now()}.png`);
    await file.write(base64, { encoding: 'base64' });
    bytes = await file.bytes();
    uri = file.uri;
  }
  const digest = new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));
  return {
    file: { uri, name: NAME, type: 'image/png' },
    sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
  };
}
