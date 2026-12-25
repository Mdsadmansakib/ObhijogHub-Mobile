import { post } from './client';
import { deviceId } from './device';
import { downloadBinary, downloadToCache } from './download';
import { uploadFile, type PickedFile } from './upload';
import type { Credentials, Evidence, Items, UploadOptions, VaultCredentials } from './types';

export type VaultContents = Items<Evidence> & { used_bytes: number; max_bytes: number; max_files: number };

const path = (id: string) => `/vault/${encodeURIComponent(id)}`;

export const vaultApi = {
  create: async () =>
    post<VaultCredentials & { warning: string }>('/vault', {}, undefined, undefined, {
      'X-Device-ID': await deviceId(),
    }),
  open: (v: VaultCredentials) => post<VaultContents>('/vault/open', v),
  upload: (v: VaultCredentials, file: PickedFile, options: UploadOptions) =>
    uploadFile<Evidence>(file, v, { start: '/vault/uploads', finish: '/vault/upload' }, options),
  report: (v: VaultCredentials, c: Credentials, evidenceIds: string[]) =>
    post<{ moved: number }>('/vault/report', {
      ...v,
      complaint_id: c.complaint_id,
      case_passphrase: c.passphrase,
      evidence_ids: evidenceIds,
    }),
  accessCard: (v: VaultCredentials) => downloadBinary('/vault/access-card', v, `${v.vault_code}-sign-in.pdf`),
  preview: (v: VaultCredentials, id: string) => downloadToCache(`${path(id)}/preview`, v, `${id}-preview.png`),
  download: (v: VaultCredentials, item: Evidence) =>
    downloadBinary(`${path(item.evidence_id)}/download`, v, item.filename),
  deleteItem: (v: VaultCredentials, id: string) => post<void>(`${path(id)}/delete`, v),
  delete: (v: VaultCredentials) => post<void>('/vault/delete', v),
};
