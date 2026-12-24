import { get, post } from './client';
import type { Credentials } from './types';

export type News = { active: boolean; latest_at: string | null };

/** The phone's own notifications. A code can only ask whether its case has something new. */
export const phoneNewsApi = {
  turnOn: (c: Credentials) => post<{ code: string; latest_at: string | null }>('/cases/notifications/phone', c),
  turnOff: (code: string) => post<void>('/notifications/phone/off', { code }),
  check: (codes: string[]) => post<News[]>('/notifications/phone/check', { codes }),
  staff: (token: string) => get<News>('/staff/notifications/latest', token),
};
