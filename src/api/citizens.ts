import { get, post } from './client';
import { deviceId } from './device';
import type { CitizenSession, ContactChallenge, Created, Extraction, ReportInput } from './types';

type ConfirmedProfile = {
  document_id: string;
  confirmed_nid: string;
  full_name: string;
  phone: string;
  date_of_birth: string;
  district: string;
};

export const citizenApi = {
  register: (email: string, password: string) =>
    post<CitizenSession>('/citizens/register', { email, password }),
  login: (email: string, password: string) =>
    post<CitizenSession>('/citizens/login', { email, password }),
  signOut: (token: string) => post<void>('/citizens/logout', {}, token),
  me: (token: string) =>
    get<{
      email: string;
      onboarding_required: boolean;
      identity_verified: boolean;
      active: boolean;
      phone_verified: boolean;
      national_id_enabled: boolean;
    }>('/citizens/me', token),
  startPhone: (phone: string, token: string) => post<ContactChallenge>('/citizens/phone/start', { phone }, token),
  verifyPhone: (challengeId: string, code: string, token: string) =>
    post<{ phone_verified: boolean }>('/citizens/phone/verify', { challenge_id: challengeId, code }, token),
  extract: (document: FormData, token: string) =>
    post<Extraction>('/citizens/onboarding/nid/extract', document, token),
  confirm: (profile: ConfirmedProfile, token: string) =>
    post<{ onboarding_required: boolean; verified: boolean }>('/citizens/onboarding/complete', profile, token),
  /** Works with or without an account. Reuse `submissionKey` when retrying the same report. */
  report: async (body: ReportInput, submissionKey: string, token?: string) =>
    post<Created>(token ? '/citizens/cases' : '/cases/anonymous', body, token, undefined, {
      'X-Device-ID': await deviceId(),
      'Idempotency-Key': submissionKey,
    }),
};
