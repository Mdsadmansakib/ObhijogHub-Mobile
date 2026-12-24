import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

const FOLDER = 'private';

/** A temporary file for something private. Everything here is deleted when the app starts. */
export function privateFile(name: string): File {
  const folder = new Directory(Paths.cache, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true });
  const file = new File(folder, name.replace(/[/\\]/g, '_'));
  if (file.exists) file.delete();
  file.create();
  return file;
}

/** Deletes one of this app's temporary copies. Files outside the app's cache are never touched. */
export function deleteCachedFile(uri: string) {
  if (Platform.OS === 'web') {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
    return;
  }
  if (!uri.startsWith(Paths.cache.uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Best effort: the folder is emptied at the next start.
  }
}

/** Removes every downloaded, prepared or picked file this app left on the phone. */
export function clearPrivateFiles() {
  if (Platform.OS === 'web') return;
  for (const name of [FOLDER, 'ImagePicker', 'DocumentPicker']) {
    try {
      const folder = new Directory(Paths.cache, name);
      if (folder.exists) folder.delete();
    } catch {
      // Best effort: tried again at the next start.
    }
  }
}
