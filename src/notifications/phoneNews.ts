import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { ApiError } from '@/api/client';
import { phoneNewsApi } from '@/api/phoneNews';
import type { Credentials, StaffSession } from '@/api/types';
import type { Lang } from '@/context/LanguageContext';
import { newsText } from '@/i18n/news.locale';
import { clearKey, readJson, saveJson, STORAGE_KEYS } from '@/storage/secureStorage';

/**
 * Notifications without a push company: the phone asks the server now and then whether anything is
 * new. Only a code that can ask that one question is kept, never the case ID or passphrase.
 */
export const NEWS_TASK = 'obhijoghub-news';
export const supportsNews = Platform.OS !== 'web';
const CHANNEL = 'updates';
/** Android's shortest allowed wait between background checks. */
const EVERY_MINUTES = 15;
const MAX_CASES = 20;

/** `seen` is the time of the newest update the person was already told about. */
type Watched = { id: string; code: string; seen: number };
type Store = { cases: Watched[]; staff: { seen: number } | null };
type Target = 'case' | 'staff';

const caseMark = (complaintId: string) => bytesToHex(sha256(utf8ToBytes(complaintId.trim().toUpperCase()))).slice(0, 24);
const moment = (value: string | null) => (value ? Date.parse(value) : 0);

async function read(): Promise<Store> {
  return (await readJson<Store>(STORAGE_KEYS.news).catch(() => null)) ?? { cases: [], staff: null };
}

/** Changes run one after another, so a background check cannot undo a switch the person just used. */
let queue: Promise<unknown> = Promise.resolve();
function edit(change: (store: Store) => Store): Promise<void> {
  const next = queue.then(async () => {
    const store = change(await read());
    if (store.cases.length || store.staff) {
      await saveJson(STORAGE_KEYS.news, store, true);
      await BackgroundTask.registerTaskAsync(NEWS_TASK, { minimumInterval: EVERY_MINUTES });
    } else {
      await clearKey(STORAGE_KEYS.news);
      await BackgroundTask.unregisterTaskAsync(NEWS_TASK).catch(() => undefined);
    }
  });
  queue = next.catch(() => undefined);
  return next;
}

/** Android shows the question only after a channel exists. */
export async function askPermission(lang: Lang): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: newsText[lang].channel,
      importance: AndroidImportance.HIGH,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  return current.granted || (await Notifications.requestPermissionsAsync()).granted;
}

export async function isCaseWatched(complaintId: string): Promise<boolean> {
  return supportsNews && (await read()).cases.some((item) => item.id === caseMark(complaintId));
}

export async function watchCase(credentials: Credentials): Promise<void> {
  const { code, latest_at } = await phoneNewsApi.turnOn(credentials);
  const id = caseMark(credentials.complaint_id);
  await edit((store) => ({
    ...store,
    cases: [{ id, code, seen: moment(latest_at) }, ...store.cases.filter((item) => item.id !== id)].slice(0, MAX_CASES),
  }));
}

export async function unwatchCase(complaintId: string): Promise<void> {
  const id = caseMark(complaintId);
  const found = (await read()).cases.find((item) => item.id === id);
  await edit((store) => ({ ...store, cases: store.cases.filter((item) => item.id !== id) }));
  if (found) await phoneNewsApi.turnOff(found.code).catch(() => undefined);
}

export async function isStaffWatched(): Promise<boolean> {
  return supportsNews && (await read()).staff !== null;
}

export async function watchStaff(token: string): Promise<void> {
  const { latest_at } = await phoneNewsApi.staff(token);
  await edit((store) => ({ ...store, staff: { seen: moment(latest_at) } }));
}

export async function unwatchStaff(): Promise<void> {
  await edit((store) => ({ ...store, staff: null }));
}

export async function hasAnyNews(): Promise<boolean> {
  const store = await read();
  return supportsNews && (store.cases.length > 0 || store.staff !== null);
}

export async function turnOffAllNews(): Promise<void> {
  const { cases } = await read();
  await edit(() => ({ cases: [], staff: null }));
  await Notifications.dismissAllNotificationsAsync();
  await Promise.all(cases.map((item) => phoneNewsApi.turnOff(item.code).catch(() => undefined)));
}

async function show(target: Target) {
  const lang = (await readJson<Lang>(STORAGE_KEYS.lang).catch(() => null)) === 'en' ? 'en' : 'bn';
  await Notifications.scheduleNotificationAsync({
    // One per kind: a newer notification replaces the old one.
    identifier: `news-${target}`,
    content: { title: newsText[lang].title, body: newsText[lang][`${target}Body`], data: { target } },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  });
}

const STARTING = [0, 502, 503, 504];

/** A free server can take a minute to wake up, so try again before giving up. */
async function patiently<T>(ask: () => Promise<T>, tries: number): Promise<T> {
  for (let left = tries; ; left -= 1) {
    try {
      return await ask();
    } catch (cause) {
      if (left <= 1 || !(cause instanceof ApiError) || !STARTING.includes(cause.status)) throw cause;
      await new Promise((resolve) => setTimeout(resolve, 20_000));
    }
  }
}

let running: Promise<void> | null = null;

/** Asks once and shows a notification for anything the person has not been told about. */
export function checkNews(tries = 1): Promise<void> {
  running ??= ask(tries).finally(() => {
    running = null;
  });
  return running;
}

async function ask(tries: number) {
  const store = await read();
  if (store.cases.length) {
    const news = await patiently(() => phoneNewsApi.check(store.cases.map((item) => item.code)), tries);
    const latest = new Map(store.cases.map((item, index) => [item.code, news[index]]));
    const isNew = store.cases.some((item) => moment(latest.get(item.code)?.latest_at ?? null) > item.seen);
    if (isNew || news.some((item) => !item.active)) {
      await edit((current) => ({
        ...current,
        cases: current.cases
          .filter((item) => latest.get(item.code)?.active !== false)
          .map((item) => ({ ...item, seen: Math.max(item.seen, moment(latest.get(item.code)?.latest_at ?? null)) })),
      }));
    }
    if (isNew) await show('case');
  }
  if (store.staff) {
    const session = await readJson<StaffSession & { expires_at?: number }>(STORAGE_KEYS.staff);
    if (!session || (session.expires_at ?? 0) <= Date.now()) return;
    const at = moment((await patiently(() => phoneNewsApi.staff(session.token), tries)).latest_at);
    if (at > store.staff.seen) {
      await edit((current) => ({ ...current, staff: current.staff && { seen: at } }));
      await show('staff');
    }
  }
}
