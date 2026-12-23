import { post } from './client';
import { downloadBinary } from './download';
import type { CaseOut, Consent, Credentials, Draft, Finding, Items, Message, Notice } from './types';

export const caseActions = {
  track: (c: Credentials) => post<CaseOut>('/cases/track', c),
  startOtp: (c: Credentials, phone: string) =>
    post<{ challenge_id: string; expires_in_seconds: number; development_code: string | null; mode: string }>(
      '/cases/identity/otp/start',
      { ...c, phone },
    ),
  verifyOtp: (c: Credentials, challengeId: string, code: string) =>
    post<{ verified: boolean }>('/cases/identity/otp/verify', { ...c, challenge_id: challengeId, code }),
  upgrade: (
    c: Credentials,
    body: { challenge_id: string; level: 2 | 3; name: string | null; representative: string | null },
  ) => post<{ complaint_id: string; privacy_level: number }>('/cases/identity/upgrade', { ...c, ...body }),
  message: (c: Credentials, body: string) => post<{ id: string; at: string }>('/cases/messages', { ...c, body }),
  messages: (c: Credentials, offset = 0, limit = 20) =>
    post<Items<Message>>(`/cases/messages/list?offset=${offset}&limit=${limit}`, c),
  notifications: (c: Credentials, offset = 0, limit = 20) =>
    post<Items<Notice>>(`/cases/notifications?offset=${offset}&limit=${limit}`, c),
  markRead: (c: Credentials, ids?: string[]) =>
    post<{ marked_read: number }>('/cases/notifications/read', { ...c, notification_ids: ids ?? null }),
  appeal: (c: Credentials, statement: string) =>
    post<{ appeal_id: string; status: string }>('/cases/false-report/appeal', { ...c, statement }),
  appealStatus: (c: Credentials) => post<Finding>('/cases/false-report/status', c),
  reopen: (c: Credentials, reason: string) => post<{ status: string }>('/cases/reopen', { ...c, reason }),
  raiseSeverity: (c: Credentials, severity: string, reason: string) =>
    post<{ severity: string }>('/cases/severity/raise', { ...c, severity, reason }),
  draft: (c: Credentials) => post<Draft>('/cases/draft', c),
  approveDraft: (c: Credentials, textBn: string, textEn: string) =>
    post<{ version: number; approved_at: string }>('/cases/draft/approve', {
      ...c,
      text_bn: textBn,
      text_en: textEn,
    }),
  grantConsent: (c: Credentials, recipientStaffId: string, purpose: string, fields: string) =>
    post<{ consent_id: string; version: number }>('/cases/consent/grant', {
      ...c,
      recipient_staff_id: recipientStaffId,
      purpose,
      fields,
    }),
  revokeConsent: (c: Credentials, consentId: string) =>
    post<{ revoked: boolean }>('/cases/consent/revoke', { ...c, consent_id: consentId }),
  listConsents: (c: Credentials) => post<Items<Consent>>('/cases/consent/list', c),
  reportPack: async (c: Credentials) => downloadBinary('/cases/report-pack', c, `${c.complaint_id}.pdf`),
};
