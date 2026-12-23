import { get, post, put } from './client';
import type { AnalyticsOut, AuditEntry, Items, StaffUnit } from './types';

export const adminApi = {
  units: (token: string, limit = 20, offset = 0) =>
    get<Items<StaffUnit>>(`/admin/units?limit=${limit}&offset=${offset}`, token),
  createUnit: (name: string, pilotEnabled: boolean, token: string) =>
    post<StaffUnit>('/admin/units', { name, pilot_enabled: pilotEnabled }, token),
  routeCase: (caseId: string, unitId: string, reason: string, token: string) =>
    post<{ status: string; unit_id: string; notice: string }>(
      `/admin/cases/${encodeURIComponent(caseId)}/route`,
      { unit_id: unitId, reason },
      token,
    ),
  audit: (token: string, limit = 20, offset = 0) =>
    get<Items<AuditEntry>>(`/admin/audit?limit=${limit}&offset=${offset}`, token),
  analytics: (token: string) => get<AnalyticsOut>('/admin/analytics', token),
  reviewResponseTargets: (token: string) =>
    get<{ items: { severity: string; minutes: number | null }[]; note: string }>(
      '/admin/review-response-targets',
      token,
    ),
  updateReviewResponseTarget: (severity: string, minutes: number, reason: string, token: string) =>
    put<{ severity: string; minutes: number }>(
      `/admin/review-response-targets/${encodeURIComponent(severity)}`,
      { minutes, reason },
      token,
    ),
  runEscalationSweep: (token: string) => post<Record<string, unknown>>('/admin/review-escalations/run', {}, token),
  upsertSupportEntry: (
    code: string,
    body: {
      name_en: string;
      name_bn: string;
      phone: string | null;
      url: string | null;
      source_url: string;
      last_verified_at: string;
      active: boolean;
    },
    token: string,
  ) => put<{ id: string; code: string }>(`/admin/support/${encodeURIComponent(code)}`, body, token),
  upsertSeverityRule: (signal: string, severity: string, active: boolean, token: string) =>
    put<{ id: string; version: number }>(`/admin/severity-rules/${encodeURIComponent(signal)}`, { severity, active }, token),
  upsertCategory: (slug: string, nameEn: string, nameBn: string, active: boolean, token: string) =>
    put<{ id: string; slug: string }>(`/admin/categories/${encodeURIComponent(slug)}`, {
      name_en: nameEn,
      name_bn: nameBn,
      active,
    }, token),
  runExposureMonitoringSweep: (token: string) => post<Record<string, unknown>>('/admin/exposure-monitoring/run', {}, token),
};
