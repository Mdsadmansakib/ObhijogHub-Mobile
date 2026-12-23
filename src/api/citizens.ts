import { get, post } from './client';
import type { CitizenSession, Extraction, Created, InvitationToken, Witness } from './types';

type ConfirmedProfile = {
  document_id: string;
  confirmed_nid: string;
  full_name: string;
  phone: string;
  date_of_birth: string;
  district: string;
};

type ReportInput = {
  title: string;
  description: string;
  targeted_person: boolean;
  safety_signals: string[];
};

export function witnessPath(complaintId: string) {
  return `/citizens/cases/${encodeURIComponent(complaintId)}/witnesses`;
}

export const citizenApi = {
  register: (email: string, password: string) =>
    post<CitizenSession>('/citizens/register', { email, password }),
  login: (email: string, password: string) =>
    post<CitizenSession>('/citizens/login', { email, password }),
  signOut: (token: string) => post<void>('/citizens/logout', {}, token),
  me: (token: string) =>
    get<{ email: string; onboarding_required: boolean; active: boolean }>('/citizens/me', token),
  extract: (document: FormData, token: string) =>
    post<Extraction>('/citizens/onboarding/nid/extract', document, token),
  confirm: (profile: ConfirmedProfile, token: string) =>
    post<{ onboarding_required: boolean; verified: boolean }>('/citizens/onboarding/complete', profile, token),
  report: (body: ReportInput, token: string) => post<Created>('/citizens/cases', body, token),
  invite: (complaintId: string, body: { label: string; relationship: string }, token: string) =>
    post<InvitationToken>(witnessPath(complaintId), body, token),
  listInvites: (complaintId: string, token: string) =>
    get<{ items: Witness[] }>(witnessPath(complaintId), token),
  cancelInvite: (complaintId: string, witnessId: string, token: string) =>
    post<Witness>(`${witnessPath(complaintId)}/${encodeURIComponent(witnessId)}/cancel`, {}, token),
};
