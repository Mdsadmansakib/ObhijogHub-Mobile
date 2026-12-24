import { get, post, put } from './client';
import type {
  AdminCategory,
  AdminStatistics,
  AuditEntry,
  Items,
  LegalRule,
  ModuleKey,
  ReadyCase,
  ServerService,
  SeverityRule,
  StaffRole,
  StaffUnit,
  StaffUserOut,
  SupportEntry,
  SupportKind,
} from './types';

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
  verifyAudit: (token: string) => get<{ intact: boolean }>('/admin/audit/verify', token),
  statistics: (token: string) => get<AdminStatistics>('/admin/statistics', token),
  updateStaff: (
    staffId: string,
    body: { active: boolean; role: StaffRole; unit_id: string | null },
    token: string,
  ) => put<StaffUserOut>(`/admin/staff/${encodeURIComponent(staffId)}`, body, token),
  resetStaff: (staffId: string, password: string, token: string) =>
    post<{ totp_setup_secret_once: string }>(`/admin/staff/${encodeURIComponent(staffId)}/reset`, { password }, token),
  readyToRoute: (token: string) => get<Items<ReadyCase>>('/admin/cases/ready-to-route', token),
  setLegalHold: (caseId: string, legalHold: boolean, token: string) =>
    put<{ legal_hold: boolean }>(`/admin/cases/${encodeURIComponent(caseId)}/legal-hold`, { legal_hold: legalHold }, token),
  categories: (token: string) => get<Items<AdminCategory>>('/admin/categories', token),
  severityRules: (token: string) => get<Items<SeverityRule>>('/admin/severity-rules', token),
  legalRules: (token: string) => get<Items<LegalRule>>('/admin/legal-rules', token),
  createLegalRule: (
    body: Pick<
      LegalRule,
      'category_id' | 'title_en' | 'title_bn' | 'source_url' | 'effective_from' | 'review_date' | 'legal_reviewer_signoff'
    >,
    token: string,
  ) => post<{ id: string; version: number }>('/admin/legal-rules', body, token),
  setLegalRuleActive: (ruleId: string, active: boolean, token: string) =>
    put<{ active: boolean }>(`/admin/legal-rules/${encodeURIComponent(ruleId)}`, { active }, token),
  supportEntries: (token: string) =>
    get<Items<SupportEntry & { active: boolean }>>('/admin/support?limit=100', token),
  unitTargets: (token: string) =>
    get<Items<{ severity: string; minutes: number | null }>>('/admin/unit-response-targets', token),
  updateUnitTarget: (severity: string, minutes: number, token: string) =>
    put<{ minutes: number }>(`/admin/unit-response-targets/${encodeURIComponent(severity)}`, { minutes }, token),
  unitEscalations: (token: string) =>
    get<Items<{ id: string; complaint_id: string; severity: string; level: 1 | 2; escalated_at: string }>>(
      '/admin/unit-escalations',
      token,
    ),
  runUnitEscalations: (token: string) =>
    post<{ overdue: number; newly_escalated: number }>('/admin/unit-escalations/run', {}, token),
  retention: (token: string) => get<{ archive_after_days: number }>('/admin/retention', token),
  updateRetention: (days: number, token: string) =>
    put<{ archive_after_days: number }>('/admin/retention', { archive_after_days: days }, token),
  runRetention: (token: string) => post<{ archived: number }>('/admin/retention/run', {}, token),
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
      kind: SupportKind;
      district: string | null;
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
  modules: (token: string) =>
    get<Items<{ key: ModuleKey; enabled: boolean }> & { services: Record<ServerService, boolean> }>(
      '/admin/modules',
      token,
    ),
  setModule: (key: ModuleKey, enabled: boolean, token: string) =>
    put<unknown>(`/admin/modules/${key}`, { enabled }, token),
  runExposureMonitoringSweep: (token: string) => post<Record<string, unknown>>('/admin/exposure-monitoring/run', {}, token),
};
