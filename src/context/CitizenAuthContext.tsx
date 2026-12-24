import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { citizenApi, onSessionExpired } from '../api';
import type { CitizenSession } from '../api/types';
import { clearKey, readJson, saveJson, STORAGE_KEYS } from '../storage/secureStorage';

type CitizenAuthState = {
  session: CitizenSession | null;
  loading: boolean;
  expired: boolean;
  acknowledgeExpiry: () => void;
  login: (email: string, password: string) => Promise<CitizenSession>;
  register: (email: string, password: string) => Promise<CitizenSession>;
  logout: () => Promise<void>;
  completeOnboarding: () => void;
};

const CitizenAuthContext = createContext<CitizenAuthState | null>(null);

export function CitizenAuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<CitizenSession | null>(null);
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
    (next: CitizenSession) => {
      clearExpiryTimer();
      expiryTimer.current = setTimeout(() => {
        setSession(null);
        setExpired(true);
        void clearKey(STORAGE_KEYS.citizen);
      }, next.expires_in_seconds * 1000);
    },
    [clearExpiryTimer],
  );

  useEffect(() => {
    (async () => {
      const stored = await readJson<CitizenSession>(STORAGE_KEYS.citizen);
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
          void clearKey(STORAGE_KEYS.citizen);
          return null;
        });
      }),
    [],
  );

  const persist = useCallback(
    async (next: CitizenSession) => {
      setExpired(false);
      setSession(next);
      armExpiryTimer(next);
      await saveJson(STORAGE_KEYS.citizen, next);
    },
    [armExpiryTimer],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const next = await citizenApi.login(email, password);
      await persist(next);
      return next;
    },
    [persist],
  );

  const register = useCallback(
    async (email: string, password: string) => {
      const next = await citizenApi.register(email, password);
      await persist(next);
      return next;
    },
    [persist],
  );

  const logout = useCallback(async () => {
    if (session) {
      try {
        await citizenApi.signOut(session.token);
      } catch {
        // Best effort: still clear the local session even if the server call fails.
      }
    }
    clearExpiryTimer();
    setSession(null);
    setExpired(false);
    await clearKey(STORAGE_KEYS.citizen);
  }, [session, clearExpiryTimer]);

  const completeOnboarding = useCallback(() => {
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, onboarding_required: false, identity_verified: true };
      void saveJson(STORAGE_KEYS.citizen, next);
      return next;
    });
  }, []);

  return (
    <CitizenAuthContext.Provider
      value={{
        session,
        loading,
        expired,
        acknowledgeExpiry: () => setExpired(false),
        login,
        register,
        logout,
        completeOnboarding,
      }}
    >
      {children}
    </CitizenAuthContext.Provider>
  );
}

export function useCitizenAuth() {
  const context = useContext(CitizenAuthContext);
  if (!context) throw new Error('useCitizenAuth must be used within CitizenAuthProvider');
  return context;
}
