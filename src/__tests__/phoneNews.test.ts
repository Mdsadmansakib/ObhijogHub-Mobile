import { ApiError } from '@/api/client';
import { phoneNewsApi } from '@/api/phoneNews';
import * as news from '@/notifications/phoneNews';
import { newsText } from '@/i18n/news.locale';

const mockStore = new Map<string, unknown>();
const mockShown = jest.fn();
const mockRegister = jest.fn();
const mockUnregister = jest.fn();

jest.mock('@/storage/secureStorage', () => ({
  STORAGE_KEYS: { news: 'news', staff: 'staff', lang: 'lang' },
  readJson: async (key: string) => mockStore.get(key) ?? null,
  saveJson: async (key: string, value: unknown) => void mockStore.set(key, value),
  clearKey: async (key: string) => void mockStore.delete(key),
}));
jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: async (request: unknown) => mockShown(request),
  dismissAllNotificationsAsync: async () => undefined,
}));
jest.mock('expo-background-task', () => ({
  registerTaskAsync: async (...args: unknown[]) => mockRegister(...args),
  unregisterTaskAsync: async (...args: unknown[]) => mockUnregister(...args),
}));
jest.mock('@/api/phoneNews', () => ({
  phoneNewsApi: { turnOn: jest.fn(), turnOff: jest.fn(), check: jest.fn(), staff: jest.fn() },
}));

const api = phoneNewsApi as jest.Mocked<typeof phoneNewsApi>;
const one = { complaint_id: 'OBH-1', passphrase: 'secret words' };

beforeEach(() => {
  mockStore.clear();
  jest.resetAllMocks();
  api.turnOff.mockResolvedValue(undefined);
});

describe('phone notifications', () => {
  it('tells about each update once and never names the case', async () => {
    api.turnOn.mockResolvedValue({ code: 'code-1', latest_at: '2026-12-24T10:00:00Z' });
    await news.watchCase(one);
    expect(mockRegister).toHaveBeenCalledWith(news.NEWS_TASK, { minimumInterval: 15 });
    expect(await news.isCaseWatched('obh-1 ')).toBe(true);
    const saved = JSON.stringify([...mockStore]);
    expect(saved).not.toContain('OBH-1');
    expect(saved).not.toContain('secret words');

    api.check.mockResolvedValue([{ active: true, latest_at: '2026-12-24T10:00:00Z' }]);
    await news.checkNews();
    expect(mockShown).not.toHaveBeenCalled();
    api.check.mockResolvedValue([{ active: true, latest_at: '2026-12-24T11:00:00Z' }]);
    await news.checkNews();
    await news.checkNews();
    expect(mockShown).toHaveBeenCalledTimes(1);
    expect(mockShown.mock.calls[0][0].content).toMatchObject({ title: newsText.bn.title, data: { target: 'case' } });
  });

  it('forgets a code the server switched off', async () => {
    api.turnOn.mockResolvedValue({ code: 'code-1', latest_at: null });
    await news.watchCase(one);
    api.check.mockResolvedValue([{ active: false, latest_at: null }]);
    await news.checkNews();
    expect(await news.hasAnyNews()).toBe(false);
    expect(mockUnregister).toHaveBeenCalledTimes(1);
  });

  it('stops everything when all notifications are turned off', async () => {
    api.turnOn.mockResolvedValue({ code: 'code-1', latest_at: null });
    await news.watchCase(one);
    await news.turnOffAllNews();
    expect(api.turnOff).toHaveBeenCalledWith('code-1');
    await news.checkNews();
    expect(api.check).not.toHaveBeenCalled();
  });

  it('checks for staff only while they are signed in', async () => {
    api.staff.mockResolvedValue({ active: true, latest_at: null });
    await news.watchStaff('token');
    api.staff.mockClear();
    await news.checkNews();
    expect(api.staff).not.toHaveBeenCalled();
    mockStore.set('staff', { token: 'token', expires_at: Date.now() + 1000 });
    mockStore.set('lang', 'en');
    api.staff.mockResolvedValue({ active: true, latest_at: '2026-12-24T11:00:00Z' });
    await news.checkNews();
    expect(mockShown.mock.calls[0][0].content.body).toBe(newsText.en.staffBody);
  });

  it('waits for a sleeping server but not after a real refusal', async () => {
    api.turnOn.mockResolvedValue({ code: 'code-1', latest_at: null });
    await news.watchCase(one);
    jest.useFakeTimers();
    api.check.mockRejectedValueOnce(new ApiError(502, '')).mockResolvedValue([{ active: true, latest_at: null }]);
    const done = news.checkNews(4);
    await jest.advanceTimersByTimeAsync(20_000);
    await done;
    jest.useRealTimers();
    expect(api.check).toHaveBeenCalledTimes(2);
    api.check.mockRejectedValue(new ApiError(422, ''));
    await expect(news.checkNews(4)).rejects.toThrow();
    expect(api.check).toHaveBeenCalledTimes(3);
  });
});
