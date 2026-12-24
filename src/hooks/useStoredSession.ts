import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { onSessionExpired } from '@/api/client';
import { clearKey, readJson, saveJson } from '@/storage/secureStorage';

type Session = { token: string; expires_in_seconds: number };
export type Stored<T> = T & { expires_at: number };

/** setTimeout fires at once when asked to wait longer than this, about 24 days. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

/** A sign-in kept in the phone's secure storage, so it is still there after the app is closed. */
export function useStoredSession<T extends Session>(key: string) {
  const [session, setSession] = useState<Stored<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const stored = await readJson<Stored<T>>(key).catch(() => null);
      // Sign-ins saved by an older version have no end time; the server decides about those.
      if (active && stored) {
        setSession({ ...stored, expires_at: stored.expires_at ?? Date.now() + stored.expires_in_seconds * 1000 });
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [key]);

  const end = useCallback(
    (hasExpired: boolean) => {
      setSession(null);
      setExpired(hasExpired);
      return clearKey(key).catch(() => undefined);
    },
    [key],
  );

  const token = session?.token;
  const expiresAt = session?.expires_at;
  useEffect(() => {
    if (!expiresAt) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const left = expiresAt - Date.now();
      if (left <= 0) void end(true);
      else timer = setTimeout(check, Math.min(left, LONGEST_TIMER_MS));
    };
    check();
    // Timers stand still while the phone sleeps.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [expiresAt, end]);

  useEffect(
    () =>
      onSessionExpired((refused) => {
        if (refused === token) void end(true);
      }),
    [token, end],
  );

  const save = useCallback(
    async (next: T) => {
      const stored = { ...next, expires_at: Date.now() + next.expires_in_seconds * 1000 };
      setExpired(false);
      setSession(stored);
      await saveJson(key, stored);
    },
    [key],
  );

  const change = useCallback(
    (changes: Partial<T>) =>
      setSession((current) => {
        if (!current) return current;
        const next = { ...current, ...changes };
        void saveJson(key, next);
        return next;
      }),
    [key],
  );

  return { session, loading, expired, setExpired, save, change, end };
}
