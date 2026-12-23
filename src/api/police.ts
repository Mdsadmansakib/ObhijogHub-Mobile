import { get, post } from './client';
import { downloadToCache } from './download';
import type { ForensicReport, Items, StaffEvidenceItem, WitnessStatementView } from './types';

export type PoliceQueueItem = { id: string; complaint_id: string; severity: string; status: string };

export const policeApi = {
  status: (token: string) =>
    get<{ pilot_enabled: boolean; unit_configured: boolean; available_to_you: boolean; note: string }>(
      '/police/status',
      token,
    ),
  queue: (token: string, limit = 20, offset = 0) =>
    get<Items<PoliceQueueItem>>(`/police/queue?limit=${limit}&offset=${offset}`, token),
  claim: (caseId: string, token: string) =>
    post<{ status: string }>(`/police/cases/${encodeURIComponent(caseId)}/claim`, {}, token),
  action: (caseId: string, status: string, reason: string, token: string) =>
    post<{ status: string }>(`/police/cases/${encodeURIComponent(caseId)}/action`, { status, reason }, token),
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
