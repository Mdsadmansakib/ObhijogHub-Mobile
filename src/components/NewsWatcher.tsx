import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { checkNews } from '@/notifications/phoneNews';

const EVERY_MS = 60_000;

/** While the app is open it looks for news every minute, and a tapped notification opens the right screen. */
export default function NewsWatcher() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    const check = () => {
      if (AppState.currentState === 'active') checkNews().catch(() => undefined);
    };
    check();
    const timer = setInterval(check, EVERY_MS);
    const subscription = AppState.addEventListener('change', check);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!response) return;
    const staff = response.notification.request.content.data?.target === 'staff';
    void Notifications.clearLastNotificationResponseAsync();
    router.navigate(staff ? '/staff/home' : '/track');
  }, [response, router]);

  return null;
}
