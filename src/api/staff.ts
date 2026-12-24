import { get, post } from './client';
import type { StaffSession, StaffUserOut } from './types';

export const staffApi = {
  login: (email: string, password: string, totpCode: string) =>
    post<StaffSession>('/staff/login', { email, password, totp_code: totpCode }),
  logout: (token: string) => post<{ ok: boolean }>('/staff/logout', {}, token),
  me: (token: string) => get<{ id: string; email: string; role: string }>('/staff/me', token),
  changePassword: (current: string, next: string, totpCode: string, token: string) =>
    post<{ ok: boolean }>(
      '/staff/password',
      { current_password: current, new_password: next, totp_code: totpCode },
      token,
    ),
  sendSupportMessage: (complaintId: string, body: string, token: string) =>
    post<{ sent: boolean }>('/volunteer/messages', { complaint_id: complaintId, body }, token),
  createStaff: (
    body: { email: string; password: string; role: string; unit_id: string | null },
    token: string,
  ) => post<StaffUserOut & { totp_setup_secret_once: string }>('/staff/users', body, token),
  listStaff: (token: string, limit = 20, offset = 0) =>
    get<{ items: StaffUserOut[] }>(`/staff/users?limit=${limit}&offset=${offset}`, token),
};
