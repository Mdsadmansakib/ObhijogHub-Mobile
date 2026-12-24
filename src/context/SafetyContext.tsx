import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import { Button, Icon, Text } from 'react-native-paper';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { safetyText } from '@/i18n/safety.locale';
import { clearPrivateFiles } from '@/storage/privateFiles';
import { readJson, saveJson, STORAGE_KEYS } from '@/storage/secureStorage';
import { colors } from '@/theme/colors';

type Settings = { appLock: boolean; hideScreen: boolean };
type SafetyState = Settings & {
  /** Resolves to false when the phone has no PIN or the person could not be verified. */
  setAppLock: (on: boolean) => Promise<'ok' | 'no_lock' | 'failed'>;
  setHideScreen: (on: boolean) => Promise<void>;
};

const SafetyContext = createContext<SafetyState | null>(null);
/** Long enough to take a picture or choose a file without being asked again. */
const RELOCK_AFTER_MS = 60_000;

async function phoneHasLock() {
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

export function SafetyProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useLanguage();
  const t = safetyText[lang];
  const [settings, setSettings] = useState<Settings | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    clearPrivateFiles();
    (async () => {
      const stored = await readJson<Settings>(STORAGE_KEYS.safety).catch(() => null);
      setLocked(Platform.OS !== 'web' && !!stored?.appLock);
      setSettings({ appLock: !!stored?.appLock, hideScreen: !!stored?.hideScreen });
    })();
  }, []);

  const verify = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: t.prompt }).catch(() => null);
    return result?.success === true;
  }, [t.prompt]);

  const unlock = useCallback(async () => {
    setError('');
    // Without a phone lock there is nothing to check against, and the owner must not be shut out.
    if (!(await phoneHasLock().catch(() => true)) || (await verify())) {
      leftAt.current = null;
      setLocked(false);
    } else setError(t.failed);
  }, [t.failed, verify]);

  const appLock = settings?.appLock ?? false;
  useEffect(() => {
    if (!appLock || Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current ??= Date.now();
      else if (state === 'active') {
        if (leftAt.current !== null && Date.now() - leftAt.current > RELOCK_AFTER_MS) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [appLock]);

  const hideScreen = settings?.hideScreen ?? false;
  useEffect(() => {
    if (!hideScreen || Platform.OS === 'web') return;
    void ScreenCapture.preventScreenCaptureAsync('safety');
    if (Platform.OS === 'ios') void ScreenCapture.enableAppSwitcherProtectionAsync();
    return () => {
      void ScreenCapture.allowScreenCaptureAsync('safety');
      if (Platform.OS === 'ios') void ScreenCapture.disableAppSwitcherProtectionAsync();
    };
  }, [hideScreen]);

  const save = useCallback(async (next: Settings) => {
    await saveJson(STORAGE_KEYS.safety, next);
    setSettings(next);
  }, []);

  const value = useMemo<SafetyState>(
    () => ({
      appLock,
      hideScreen,
      setAppLock: async (on) => {
        if (on && !(await phoneHasLock())) return 'no_lock';
        if ((await phoneHasLock()) && !(await verify())) return 'failed';
        await save({ appLock: on, hideScreen });
        return 'ok';
      },
      setHideScreen: (on) => save({ appLock, hideScreen: on }),
    }),
    [appLock, hideScreen, save, verify],
  );

  if (!settings) return null;
  return (
    <SafetyContext.Provider value={value}>
      {children}
      <Modal visible={locked} animationType="none" onRequestClose={() => undefined} onShow={unlock}>
        <View style={styles.lock}>
          <Icon source="lock-outline" size={48} color={colors.primary} />
          <Text variant="titleLarge">{t.locked}</Text>
          <ErrorBanner message={error} />
          <Button mode="contained" onPress={unlock}>
            {t.unlock}
          </Button>
        </View>
      </Modal>
    </SafetyContext.Provider>
  );
}

export function useSafety() {
  const context = useContext(SafetyContext);
  if (!context) throw new Error('useSafety must be used within SafetyProvider');
  return context;
}

const styles = StyleSheet.create({
  lock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
    backgroundColor: colors.background,
  },
});
