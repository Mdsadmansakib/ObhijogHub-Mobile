import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import SaveFile from '../../modules/save-file';
import { deleteCachedFile, privateFile } from '../storage/privateFiles';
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
 * POSTs for a binary response (PDF/PNG/octet-stream) and lets the person save it: a browser download
 * on web, the "Save to" screen on Android, and the share sheet, which has "Save to Files", on an iPhone.
 * Resolves to true when the file was certainly saved.
 */
export async function downloadBinary(
  path: string,
  body: unknown,
  suggestedFilename: string,
  token?: string,
): Promise<boolean> {
  const result = await postBinary(path, body, token);
  const filename = result.filename || suggestedFilename;
  const contentType = result.contentType.split(';')[0].trim() || 'application/octet-stream';
  if (Platform.OS === 'web') {
    webDownload(result.data, contentType, filename);
    return true;
  }
  const file = privateFile(filename);
  await file.write(new Uint8Array(result.data));
  if (SaveFile) {
    try {
      return await SaveFile.save(file.uri, filename, contentType);
    } finally {
      deleteCachedFile(file.uri);
    }
  }
  await Sharing.shareAsync(file.uri, { mimeType: contentType, dialogTitle: filename });
  return false;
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
  await file.write(new Uint8Array(result.data));
  return file.uri;
}
