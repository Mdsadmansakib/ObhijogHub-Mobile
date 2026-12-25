import { get, post } from './client';
import { downloadBinary, downloadToCache } from './download';
import type {
  ClosureReason,
  ForensicReport,
  Items,
  Message,
  PoliceCaseDetail,
  StaffEvidenceItem,
  StaffRole,
  WitnessStatementView,
} from './types';

export type PoliceQueueItem = {
  id: string;
  complaint_id: string;
  severity: string;
  status: string;
  assigned_to_you: boolean;
  claim_due_at: string | null;
  claim_overdue: boolean;
  escalation_level: 0 | 1 | 2;
};

export const policeApi = {
  status: (token: string) =>
    get<{ pilot_enabled: boolean; unit_configured: boolean; available_to_you: boolean; note: string }>(
      '/police/status',
      token,
    ),
  queue: (token: string, closed = false) =>
    get<Items<PoliceQueueItem>>(`/police/queue?limit=50&closed=${closed}`, token),
  claim: (caseId: string, token: string) =>
    post<{ status: string }>(`/police/cases/${encodeURIComponent(caseId)}/claim`, {}, token),
  action: (
    caseId: string,
    body: { status: string; reason: string; external_reference?: string; reason_code?: string },
    token: string,
  ) => post<{ status: string }>(`/police/cases/${encodeURIComponent(caseId)}/action`, body, token),
  detail: (caseId: string, token: string) =>
    get<PoliceCaseDetail>(`/police/cases/${encodeURIComponent(caseId)}`, token),
  progressPdf: (caseId: string, token: string) =>
    downloadBinary(`/police/cases/${encodeURIComponent(caseId)}/progress-pdf`, {}, 'progress.pdf', token),
  reportPack: (caseId: string, token: string) =>
    downloadBinary(`/police/cases/${encodeURIComponent(caseId)}/report-pack`, {}, 'case.pdf', token),
  gdApplication: (
    caseId: string,
    body: { thana: string; district: string; include_identity: boolean; gd_number?: string },
    token: string,
  ) => downloadBinary(`/police/cases/${encodeURIComponent(caseId)}/gd-application`, body, 'GD.pdf', token),
  closureReasons: (token: string) => get<Items<ClosureReason>>('/police/closure-reasons', token),
  messages: (caseId: string, token: string) =>
    get<Items<Message>>(`/police/cases/${encodeURIComponent(caseId)}/messages`, token),
  sendMessage: (caseId: string, body: string, token: string) =>
    post<{ id: string; at: string }>(`/police/cases/${encodeURIComponent(caseId)}/messages`, { body }, token),
  officers: (token: string) =>
    get<Items<{ id: string; email: string; role: StaffRole }>>('/police/officers', token),
  reassign: (caseId: string, staffId: string, reason: string, token: string) =>
    post<{ assigned_staff_id: string }>(
      `/police/cases/${encodeURIComponent(caseId)}/reassign`,
      { staff_id: staffId, reason },
      token,
    ),
  identity: (caseId: string, token: string) =>
    post<Record<string, unknown>>(`/police/cases/${encodeURIComponent(caseId)}/identity`, {}, token),
  evidence: (caseId: string, token: string) =>
    get<Items<StaffEvidenceItem>>(`/police/cases/${encodeURIComponent(caseId)}/evidence`, token),
  revealEvidence: (caseId: string, evidenceId: string, token: string) =>
    downloadToCache(
      `/police/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/reveal`,
      {},
      `${evidenceId}-revealed.png`,
      token,
    ),
  evidenceForensics: (caseId: string, evidenceId: string, token: string) =>
    get<ForensicReport>(
      `/police/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/forensics`,
      token,
    ),
  evidenceForensicsMap: (caseId: string, evidenceId: string, token: string) =>
    downloadToCache(
      `/police/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/forensics/error-map`,
      {},
      `${evidenceId}-error-map.png`,
      token,
    ),
  witnesses: (caseId: string, token: string) =>
    get<Items<WitnessStatementView>>(`/police/cases/${encodeURIComponent(caseId)}/witnesses`, token),
  witnessContact: (caseId: string, witnessId: string, token: string) =>
    post<{ contact: string; consent: boolean }>(
      `/police/cases/${encodeURIComponent(caseId)}/witnesses/${encodeURIComponent(witnessId)}/contact`,
      {},
      token,
    ),
};
