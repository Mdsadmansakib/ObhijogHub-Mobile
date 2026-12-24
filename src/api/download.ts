import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { privateFile } from '../storage/privateFiles';
import { postBinary } from './client';

function webDownload(data: ArrayBuffer, contentType: string, filename: string) {
  const blob = new Blob([data], { type: contentType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * POSTs for a binary response (PDF/PNG/octet-stream) and lets the user save or view it:
 * the native share/"open with" sheet off web, a browser download on web (expo-file-system
 * and expo-sharing are both unimplemented there).
 */
export async function downloadBinary(
  path: string,
  body: unknown,
  suggestedFilename: string,
  token?: string,
): Promise<string> {
  const result = await postBinary(path, body, token);
  const filename = result.filename || suggestedFilename;
  if (Platform.OS === 'web') {
    webDownload(result.data, result.contentType, filename);
    return filename;
  }
  const file = privateFile(filename);
  file.write(new Uint8Array(result.data));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: result.contentType, dialogTitle: filename });
  }
  return file.uri;
}

/**
 * POSTs for a binary response and returns a URI suitable for `<Image source={{ uri }} />` —
 * a `blob:` object URL on web, a private temporary file off web —
 * without opening a share sheet or triggering a save. Used for inline evidence "reveal" viewers
 * where the image is shown and then discarded on "hide".
 */
export async function downloadToCache(path: string, body: unknown, filename: string, token?: string): Promise<string> {
  const result = await postBinary(path, body, token);
  if (Platform.OS === 'web') {
    return URL.createObjectURL(new Blob([result.data], { type: result.contentType }));
  }
  const file = privateFile(filename);
  file.write(new Uint8Array(result.data));
  return file.uri;
}
