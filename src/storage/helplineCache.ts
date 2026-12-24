import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupportEntry, SupportKind } from '@/api/types';

const KEY = 'obhijoghub.helplines';

/** Keeps the public help contacts, so they can still be opened without a connection. */
export async function saveHelplines(items: SupportEntry[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(items)).catch(() => undefined);
}

/** The saved contacts with the same filters the server applies, or null if none were saved. */
export async function savedHelplines(kind: SupportKind | '', district: string): Promise<SupportEntry[] | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return (JSON.parse(raw) as SupportEntry[]).filter(
      (item) => (!kind || item.kind === kind) && (!district || !item.district || item.district === district),
    );
  } catch {
    return null;
  }
}
