import { useCallback } from 'react';
import { BackHandler, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { setOpenCase, setOpenVault } from '@/storage/openCase';
import { clearPreparedEvidence } from '@/storage/preparedEvidence';
import { clearPrivateFiles } from '@/storage/privateFiles';

const NEUTRAL_SITE = 'https://www.google.com';

/** Forgets the open case and vault, deletes temporary files and leaves for an ordinary website. */
export function useQuickExit() {
  const router = useRouter();
  return useCallback(async () => {
    setOpenCase(null);
    setOpenVault(null);
    clearPreparedEvidence();
    clearPrivateFiles();
    if (Platform.OS !== 'web') void Notifications.dismissAllNotificationsAsync();
    if (Platform.OS === 'web') {
      window.location.replace(NEUTRAL_SITE);
      return;
    }
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
    await Linking.openURL(NEUTRAL_SITE).catch(() => undefined);
    if (Platform.OS === 'android') BackHandler.exitApp();
  }, [router]);
}
