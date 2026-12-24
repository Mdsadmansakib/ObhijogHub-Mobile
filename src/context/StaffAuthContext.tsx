import React, { createContext, useCallback, useContext } from 'react';
import { staffApi } from '../api';
import type { StaffSession } from '../api/types';
import { useStoredSession } from '../hooks/useStoredSession';
import { STORAGE_KEYS } from '../storage/secureStorage';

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
  const { session, loading, expired, setExpired, save, end } = useStoredSession<StaffSession>(STORAGE_KEYS.staff);

  const login = useCallback(
    async (email: string, password: string, totpCode: string) => {
      const next = await staffApi.login(email, password, totpCode);
      await save(next);
      return next;
    },
    [save],
  );

  const logout = useCallback(async () => {
    // Best effort: the phone forgets the sign-in even if the server cannot be reached.
    if (session) await staffApi.logout(session.token).catch(() => undefined);
    await end(false);
  }, [session, end]);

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
