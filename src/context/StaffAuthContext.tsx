import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onSessionExpired, staffApi } from '../api';
import type { StaffSession } from '../api/types';
import { clearKey, readJson, saveJson, STORAGE_KEYS } from '../storage/secureStorage';

type StaffAuthState = {
  session: StaffSession | null;
  loading: boolean;
  expired: boolean;
  acknowledgeExpiry: () => void;
  login: (email: string, password: string, totpCode: string) => Promise<StaffSession>;
  logout: () => Promise<void>;
};

const StaffAuthContext = createContext<StaffAuthState | null>(null);

export function StaffAuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const expiryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimer.current) {
      clearTimeout(expiryTimer.current);
      expiryTimer.current = null;
    }
  }, []);

  const armExpiryTimer = useCallback(
    (next: StaffSession) => {
      clearExpiryTimer();
      expiryTimer.current = setTimeout(() => {
        setSession(null);
        setExpired(true);
        void clearKey(STORAGE_KEYS.staff);
      }, next.expires_in_seconds * 1000);
    },
    [clearExpiryTimer],
  );

  useEffect(() => {
    (async () => {
      const stored = await readJson<StaffSession>(STORAGE_KEYS.staff);
      if (stored) {
        setSession(stored);
        armExpiryTimer(stored);
      }
      setLoading(false);
    })();
    return clearExpiryTimer;
  }, [armExpiryTimer, clearExpiryTimer]);

  useEffect(
    () =>
      onSessionExpired((token) => {
        setSession((current) => {
          if (current?.token !== token) return current;
          setExpired(true);
          void clearKey(STORAGE_KEYS.staff);
          return null;
        });
      }),
    [],
  );

  const login = useCallback(
    async (email: string, password: string, totpCode: string) => {
      const next = await staffApi.login(email, password, totpCode);
      setExpired(false);
      setSession(next);
      armExpiryTimer(next);
      await saveJson(STORAGE_KEYS.staff, next);
      return next;
    },
    [armExpiryTimer],
  );

  const logout = useCallback(async () => {
    if (session) {
      try {
        await staffApi.logout(session.token);
      } catch {
        // Best effort.
      }
    }
    clearExpiryTimer();
    setSession(null);
    setExpired(false);
    await clearKey(STORAGE_KEYS.staff);
  }, [session, clearExpiryTimer]);

  return (
    <StaffAuthContext.Provider
      value={{ session, loading, expired, acknowledgeExpiry: () => setExpired(false), login, logout }}
    >
      {children}
    </StaffAuthContext.Provider>
  );
}

export function useStaffAuth() {
  const context = useContext(StaffAuthContext);
  if (!context) throw new Error('useStaffAuth must be used within StaffAuthProvider');
  return context;
}
