import React, { createContext, useCallback, useContext } from 'react';
import { citizenApi } from '../api';
import type { CitizenSession } from '../api/types';
import { useStoredSession } from '../hooks/useStoredSession';
import { STORAGE_KEYS } from '../storage/secureStorage';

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
  const { session, loading, expired, setExpired, save, change, end } = useStoredSession<CitizenSession>(
    STORAGE_KEYS.citizen,
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const next = await citizenApi.login(email, password);
      await save(next);
      return next;
    },
    [save],
  );

  const register = useCallback(
    async (email: string, password: string) => {
      const next = await citizenApi.register(email, password);
      await save(next);
      return next;
    },
    [save],
  );

  const logout = useCallback(async () => {
    // Best effort: the phone forgets the sign-in even if the server cannot be reached.
    if (session) await citizenApi.signOut(session.token).catch(() => undefined);
    await end(false);
  }, [session, end]);

  const completeOnboarding = useCallback(
    () => change({ onboarding_required: false, identity_verified: true }),
    [change],
  );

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
