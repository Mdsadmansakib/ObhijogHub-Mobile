import { get, post } from './client';
import { downloadBinary, downloadToCache } from './download';
import type {
  AbuseCategory,
  AbusePrediction,
  AppealDetail,
  AppealSummary,
  CaseFlag,
  DraftInProgress,
  ForensicReport,
  InfoRequest,
  Items,
  Message,
  QueueItem,
  RelatedCases,
  ReviewCaseDetail,
  StaffDraft,
  StaffEvidenceItem,
  WitnessStatementView,
} from './types';

export const reviewApi = {
  queue: (
    token: string,
    params: { limit?: number; offset?: number; q?: string; severity?: string; status?: string; overdue?: boolean } = {},
  ) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    const qs = query.toString();
    return get<{ total: number; items: QueueItem[] }>(`/review/queue${qs ? `?${qs}` : ''}`, token);
  },
  detail: (caseId: string, token: string) =>
    get<ReviewCaseDetail>(`/review/cases/${encodeURIComponent(caseId)}`, token),
  decide: (caseId: string, severity: string, reason: string, categorySlug: string | null, token: string) =>
    post<{ decision_id: string; status: string; severity: string }>(
      `/review/cases/${encodeURIComponent(caseId)}/decision`,
      { severity, reason, category_slug: categorySlug },
      token,
    ),
  categories: (token: string) => get<Items<AbuseCategory>>('/review/categories', token),
  addNote: (caseId: string, body: string, token: string) =>
    post<{ id: string; created_at: string }>(`/review/cases/${encodeURIComponent(caseId)}/notes`, { body }, token),
  notes: (caseId: string, token: string) =>
    get<Items<{ id: string; body: string; at: string }>>(`/review/cases/${encodeURIComponent(caseId)}/notes`, token),
  sendMessage: (caseId: string, body: string, token: string) =>
    post<{ id: string; at: string }>(`/review/cases/${encodeURIComponent(caseId)}/messages`, { body }, token),
  messages: (caseId: string, token: string) =>
    get<Items<Message>>(`/review/cases/${encodeURIComponent(caseId)}/messages`, token),
  witnesses: (caseId: string, token: string) =>
    get<Items<WitnessStatementView>>(`/review/cases/${encodeURIComponent(caseId)}/witnesses`, token),
  drafts: (token: string) => get<{ total: number; items: DraftInProgress[] }>('/review/drafts', token),
  draft: (caseId: string, token: string) =>
    get<{ draft: StaffDraft | null }>(`/review/cases/${encodeURIComponent(caseId)}/draft`, token),
  draftPdf: (caseId: string, token: string) =>
    downloadBinary(`/review/cases/${encodeURIComponent(caseId)}/draft/pdf`, {}, 'draft.pdf', token),
  progressPdf: (caseId: string, token: string) =>
    downloadBinary(`/review/cases/${encodeURIComponent(caseId)}/progress-pdf`, {}, 'progress.pdf', token),
  generateDraft: (caseId: string, token: string) =>
    post<{ version: number; status: string }>(`/review/cases/${encodeURIComponent(caseId)}/draft`, {}, token),
  analyze: (caseId: string, token: string) =>
    post<{ items: AbusePrediction[]; warning: string }>(`/review/cases/${encodeURIComponent(caseId)}/analyze`, {}, token),
  mlStatus: (token: string) => get<{ configured: boolean; [key: string]: unknown }>('/review/ml/status', token),
  predictions: (caseId: string, token: string) =>
    get<Items<AbusePrediction>>(`/review/cases/${encodeURIComponent(caseId)}/predictions`, token),
  reviewPrediction: (caseId: string, predictionId: string, state: 'confirmed' | 'dismissed', token: string) =>
    post<AbusePrediction & { case_status: string; note: string }>(
      `/review/cases/${encodeURIComponent(caseId)}/predictions/${encodeURIComponent(predictionId)}/review`,
      { state },
      token,
    ),
  requestInfo: (caseId: string, question: string, token: string) =>
    post<{ id: string }>(`/review/cases/${encodeURIComponent(caseId)}/request-info`, { question }, token),
  infoRequests: (caseId: string, token: string) =>
    get<Items<InfoRequest>>(`/review/cases/${encodeURIComponent(caseId)}/info-requests`, token),
  addFlag: (caseId: string, kind: string, reason: string, token: string) =>
    post<{ id: string }>(`/review/cases/${encodeURIComponent(caseId)}/flags`, { kind, reason }, token),
  flags: (caseId: string, token: string) =>
    get<Items<CaseFlag>>(`/review/cases/${encodeURIComponent(caseId)}/flags`, token),
  related: (caseId: string, token: string) =>
    get<RelatedCases>(`/review/cases/${encodeURIComponent(caseId)}/related`, token),
  merge: (caseId: string, primaryComplaintId: string, reason: string, token: string) =>
    post<{ status: string; merged_into: string }>(
      `/review/cases/${encodeURIComponent(caseId)}/merge`,
      { primary_complaint_id: primaryComplaintId, reason },
      token,
    ),
  evidence: (caseId: string, token: string) =>
    get<Items<StaffEvidenceItem>>(`/review/cases/${encodeURIComponent(caseId)}/evidence`, token),
  revealEvidence: (caseId: string, evidenceId: string, token: string) =>
    downloadToCache(
      `/review/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/reveal`,
      {},
      `${evidenceId}-revealed.png`,
      token,
    ),
  evidenceForensics: (caseId: string, evidenceId: string, token: string) =>
    get<ForensicReport>(
      `/review/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/forensics`,
      token,
    ),
  evidenceForensicsMap: (caseId: string, evidenceId: string, token: string) =>
    downloadToCache(
      `/review/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}/forensics/error-map`,
      {},
      `${evidenceId}-error-map.png`,
      token,
    ),
  falseReport: (caseId: string, reason: string, token: string) =>
    post<{ finding_id: string; findings_in_30_days: number; account_suspended: boolean; legal_review_flagged: boolean }>(
      `/review/cases/${encodeURIComponent(caseId)}/false-report`,
      { reason, confirmed: true },
      token,
    ),
  appeals: (status: 'pending' | 'upheld' | 'overturned', token: string) =>
    get<Items<AppealSummary>>(`/review/appeals?status=${status}`, token),
  appeal: (appealId: string, token: string) => get<AppealDetail>(`/review/appeals/${encodeURIComponent(appealId)}`, token),
  decideAppeal: (appealId: string, outcome: 'upheld' | 'overturned', reason: string, token: string) =>
    post<{ status: string; findings_in_30_days: number; account_reinstated: boolean }>(
      `/review/appeals/${encodeURIComponent(appealId)}/decision`,
      { outcome, reason },
      token,
    ),
};
