import { post } from './client';
import { downloadBinary, downloadToCache } from './download';
import { uploadFile, type PickedFile } from './upload';
import type { Credentials, Evidence, ForensicReport, Items, UploadOptions } from './types';

const path = (id: string) => `/evidence/${encodeURIComponent(id)}`;

export const evidenceApi = {
  upload: (c: Credentials, file: PickedFile, options: UploadOptions) =>
    uploadFile<Evidence>(file, c, { start: '/evidence/uploads', finish: '/evidence/upload' }, options),
  certificate: (c: Credentials) => post<{ complaint_id: string } & Items<Evidence>>('/evidence/certificate', c),
  download: (c: Credentials, item: Evidence) => downloadBinary(`${path(item.evidence_id)}/download`, c, item.filename),
  forensics: (c: Credentials, id: string) => post<ForensicReport>(`${path(id)}/forensics`, c),
  forensicsMap: (c: Credentials, id: string) =>
    downloadToCache(`${path(id)}/forensics/error-map`, c, `${id}-error-map.png`),
  preview: (c: Credentials, id: string) => downloadToCache(`${path(id)}/sanitised`, c, `${id}-preview.png`),
  sanitisedCopy: (c: Credentials, id: string) => downloadBinary(`${path(id)}/sanitised`, c, `${id}-no-location.png`),
  timestampToken: (c: Credentials, id: string) => downloadBinary(`${path(id)}/timestamp`, c, `${id}.tst`),
};
