export type Credentials = { complaint_id: string; passphrase: string };

export type Created = { complaint_id: string; passphrase: string; warning: string };

export type EventOut = { status: string; at: string; reason: string };

export type CaseOut = {
  complaint_id: string;
  title: string;
  description: string;
  status: string;
  severity: string;
  privacy_level: number;
  created_at: string;
  assigned_officer_id: string | null;
  events: EventOut[];
};

export type CitizenSession = {
  token: string;
  email: string;
  expires_in_seconds: number;
  onboarding_required: boolean;
};

export type StaffSession = { token: string; role: StaffRole; expires_in_seconds: number };

export type StaffRole = 'reviewer' | 'officer' | 'supervisor' | 'administrator';

export type Extraction = {
  document_id: string;
  extracted_nid: string | null;
  extracted_name: string | null;
  extracted_date_of_birth: string | null;
  ocr_status: 'candidate_found' | 'manual_confirmation_required';
  warning: string;
};

export type SupportEntry = {
  code: string;
  name_en: string;
  name_bn: string;
  phone: string | null;
  url: string | null;
  source_url: string;
  last_verified_at: string;
};

export type LegalReference = {
  category_slug: string;
  title_en: string;
  title_bn: string;
  source_url: string;
};

export type WitnessEvidence = {
  evidence_id: string;
  filename: string;
  media_type: string;
  size: number;
  sha256: string;
  uploader_role: string;
  local_sealed_at: string;
  timestamp_status: string;
  integrity_failed: boolean;
};

export type WitnessInvitationView = {
  status: 'pending' | 'submitted' | 'cancelled' | string;
  complaint_id: string | null;
  case_title: string | null;
  case_status: string | null;
  case_updated_at: string | null;
  expires_at: string;
  submitted_at: string | null;
  can_upload_evidence: boolean;
  evidence: WitnessEvidence[];
  guidance?: string;
};

export type Witness = {
  id: string;
  status: string;
  label: string | null;
  relationship: string | null;
  expires_at: string;
  created_at: string;
  submitted_at: string | null;
};

export type InvitationToken = { id: string; witness_token: string; expires_at: string; warning: string };

export type Message = { id: string; sender_role: string; body: string; at: string };

export type Notice = { id: string; text: string; at: string; read: boolean };

export type Evidence = {
  evidence_id: string;
  filename: string;
  media_type?: string;
  sha256: string;
  size: number;
  uploader_role?: string;
  local_sealed_at?: string;
  trusted_timestamp?: string | null;
  timestamp_status: string;
  malware_scan_status?: string;
  integrity_failed: boolean;
  forensics_available?: boolean;
  sanitised_copy_available?: boolean;
  duplicate?: boolean;
};

export type Draft = {
  version: number;
  text_bn: string;
  text_en: string;
  approved: boolean;
  disclaimer: string;
};

export type Consent = {
  id: string;
  version: number;
  recipient_staff_id: string;
  purpose: string;
  fields: string;
  granted_at: string;
  revoked: boolean;
};

export type Finding = {
  finding: { status: string; created_at: string } | null;
  appeal: { status: string; submitted_at: string; decided_at: string | null } | null;
};

export type Items<T> = { items: T[] };

export type SafetySignal =
  | 'threat_to_life'
  | 'sextortion'
  | 'intimate_image'
  | 'sexual_deepfake'
  | 'under_18'
  | 'self_harm'
  | 'repeated_harassment'
  | 'doxxing'
  | 'account_hacking';

export const SAFETY_SIGNALS: SafetySignal[] = [
  'threat_to_life',
  'sextortion',
  'intimate_image',
  'sexual_deepfake',
  'under_18',
  'self_harm',
  'repeated_harassment',
  'doxxing',
  'account_hacking',
];

export type ForensicReason = { code: string; weight: number; en: string; bn: string };
export type ForensicModelCheck = { status: string; score?: number; note_en?: string; note_bn?: string };
export type ForensicReport = {
  evidence_id: string;
  applicable: boolean;
  risk: {
    score: number;
    level: 'few_signs' | 'some_signs' | 'notable_signs' | 'not_checked';
    label_en: string;
    label_bn: string;
  } | null;
  reasons: ForensicReason[];
  checks?: {
    error_level?: unknown;
    reverse_search?: {
      services: { name: string; url: string }[];
      steps_en: string[];
      steps_bn: string[];
      note_en: string;
      note_bn: string;
    };
    face_swap?: ForensicModelCheck;
    ai_generated?: ForensicModelCheck;
    voice_clone?: ForensicModelCheck;
    voice_guidance?: { steps_en: string[]; steps_bn: string[] };
  };
  summary_en: string;
  summary_bn: string;
  disclaimer_en: string;
  disclaimer_bn: string;
};

export type ExposureBreach = {
  name: string;
  exposed_categories: string[];
  breach_date: string | null;
  verified: boolean | null;
  reference_url: string | null;
};

export type ExposureResult = {
  breach_count: number;
  breaches: ExposureBreach[];
  exposed_fields: string[];
  attribution: string;
  attribution_url: string;
};

export type MonitoredEmailItem = {
  id: string;
  email: string;
  status: 'active' | 'paused' | 'disabled';
  last_checked_at: string | null;
  next_check_at: string | null;
  check_frequency_minutes: number;
};

export type ExposureAlertItem = { id: string; text: string; created_at: string; read: boolean };

export type MonitoredDomainItem = {
  id: string;
  domain: string;
  status: 'pending' | 'verified' | 'failed';
  monitoring_enabled: boolean;
  verified_at: string | null;
  last_checked_at: string | null;
  next_check_at: string | null;
};

export type DomainRegistered = MonitoredDomainItem & {
  verification_token: string;
  verification_host: string;
  verification_record_type: string;
  verification_record_value: string;
  warning: string;
};

export type DomainDashboard = MonitoredDomainItem & { provider_authorized: boolean; note: string };

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export type ChatReply = {
  reply: string;
  source: string;
  crisis: boolean;
  actions: { label_en: string; label_bn: string; url?: string; phone?: string }[];
  removed_personal_details: boolean;
  provider: string | null;
};

// ---- Staff-facing (reviewer / police / admin) types ----

export type ReviewClock = {
  review_due_at?: string | null;
  review_overdue?: boolean;
  review_escalated_at?: string | null;
};

export type QueueItem = ReviewClock & {
  id: string;
  complaint_id: string;
  title: string;
  severity: string;
  status: string;
  created_at: string;
};

export type ReviewDecisionOut = { severity: string; reason: string; category_id: string | null; at: string };

export type ReviewCaseDetail = ReviewClock & {
  id: string;
  complaint_id: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  targeted_person: boolean;
  safety_signals: string[];
  privacy_level: number;
  citizen_linked: boolean;
  false_report_recorded: boolean;
  decisions: ReviewDecisionOut[];
};

export type WitnessStatementView = {
  id: string;
  status: string;
  label: string | null;
  relationship: string | null;
  statement: string | null;
  contact_consent: boolean;
  truth_attested: boolean;
  submitted_at: string | null;
};

export type AbuseCategory = { slug: string; name_en: string; name_bn: string };

export type AbusePrediction = {
  id: string;
  label: string;
  confidence: number;
  provider: string;
  model_version: string;
  analyzed_at?: string;
  evidence_reference?: string | null;
  review_state: 'pending' | 'confirmed' | 'dismissed';
};

export type StaffEvidenceItem = {
  id: string;
  filename: string;
  sha256: string;
  uploader_role: string;
  derivative_available: boolean;
  forensics_available: boolean;
  integrity_failed?: boolean;
};

export type AppealSummary = {
  id: string;
  complaint_id: string | null;
  case_id: string | null;
  finding_created_at?: string | null;
  finding_status: string | null;
  status: string;
  submitted_at: string;
  decided_at: string | null;
};

export type AppealDetail = AppealSummary & {
  statement: string;
  finding_reason: string | null;
  decision_reason?: string | null;
};

export type StaffUnit = { id: string; name: string; pilot_enabled: boolean };
export type StaffUserOut = { id: string; email: string; role: StaffRole; unit_id: string | null; active: boolean };
export type AuditEntry = { id: string; action: string; actor_id: string; entity_id: string; at: string; entry_hash: string };
export type AnalyticsOut = { status: Record<string, number>; severity: Record<string, number>; note: string };
