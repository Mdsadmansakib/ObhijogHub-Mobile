import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { checkNews, NEWS_TASK, supportsNews } from './phoneNews';

// The system may start only this file's code, without any screen, so nothing here waits for React.
if (supportsNews) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  TaskManager.defineTask(NEWS_TASK, async () => {
    try {
      await checkNews(4);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}
