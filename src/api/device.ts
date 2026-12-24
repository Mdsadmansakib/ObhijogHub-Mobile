import { randomUUID } from 'expo-crypto';
import { readJson, saveJson, STORAGE_KEYS } from '../storage/secureStorage';

let current: Promise<string> | null = null;

async function load(): Promise<string> {
  const stored = await readJson<string>(STORAGE_KEYS.device);
  if (stored) return stored;
  const created = randomUUID();
  await saveJson(STORAGE_KEYS.device, created);
  return created;
}

/** A random ID made on this phone. It only counts reports per day and is not tied to the hardware. */
export function deviceId(): Promise<string> {
  current ??= load().catch((error) => {
    current = null;
    throw error;
  });
  return current;
}
