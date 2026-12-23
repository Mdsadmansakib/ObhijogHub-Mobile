import { post } from './client';
import { downloadBinary } from './download';
import type { Credentials, Evidence, ForensicReport, Items } from './types';

export type PickedFile = { uri: string; name: string; type: string };

function evidenceForm(credentials: Credentials, file: PickedFile, approved: boolean, sourceUrl?: string) {
  const form = new FormData();
  form.append('complaint_id', credentials.complaint_id);
  form.append('passphrase', credentials.passphrase);
  form.append('approved', approved ? 'true' : 'false');
  if (sourceUrl) form.append('source_url', sourceUrl);
  // React Native's FormData accepts this { uri, name, type } shape for file parts.
  form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
  return form;
}

const path = (id: string) => `/evidence/${encodeURIComponent(id)}`;

export const evidenceApi = {
  upload: (credentials: Credentials, file: PickedFile, approved: boolean, sourceUrl?: string) =>
    post<Evidence>('/evidence/upload', evidenceForm(credentials, file, approved, sourceUrl)),
  certificate: (c: Credentials) => post<{ complaint_id: string } & Items<Evidence>>('/evidence/certificate', c),
  download: (c: Credentials, item: Evidence) => downloadBinary(`${path(item.evidence_id)}/download`, c, item.filename),
  forensics: (c: Credentials, id: string) => post<ForensicReport>(`${path(id)}/forensics`, c),
  forensicsMap: (c: Credentials, id: string) =>
    downloadBinary(`${path(id)}/forensics/error-map`, c, `${id}-error-map.png`),
  sanitisedCopy: (c: Credentials, id: string) => downloadBinary(`${path(id)}/sanitised`, c, `${id}-no-location.png`),
};
