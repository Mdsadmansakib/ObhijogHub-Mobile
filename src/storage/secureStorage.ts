import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const CITIZEN_KEY = 'obhijoghub.citizen_session';
const STAFF_KEY = 'obhijoghub.staff_session';
const LANG_KEY = 'obhijoghub.language';
const DEVICE_KEY = 'obhijoghub.device';
const SAFETY_KEY = 'obhijoghub.safety';
const NEWS_KEY = 'obhijoghub.news';

// expo-secure-store has no web implementation (its web build is an empty stub), so the
// browser preview falls back to localStorage, which is not encryption-at-rest like Keychain
// or Keystore on native — acceptable for the web target since it is a dev/preview surface.
export async function saveJson(key: string, value: unknown, inBackground = false) {
  if (Platform.OS === 'web') {
    window.localStorage.setItem(key, JSON.stringify(value));
    return;
  }
  // On an iPhone, a background check may run while the phone is locked.
  const options = inBackground ? { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY } : undefined;
  await SecureStore.setItemAsync(key, JSON.stringify(value), options);
}

export async function readJson<T>(key: string): Promise<T | null> {
  const raw = Platform.OS === 'web' ? window.localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function clearKey(key: string) {
  if (Platform.OS === 'web') {
    window.localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export const STORAGE_KEYS = { citizen: CITIZEN_KEY, staff: STAFF_KEY, lang: LANG_KEY, device: DEVICE_KEY, safety: SAFETY_KEY, news: NEWS_KEY };
