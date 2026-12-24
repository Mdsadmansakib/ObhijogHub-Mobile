import { post } from './client';
import { uploadFile, type PickedFile } from './upload';
import type { UploadOptions, WitnessEvidence, WitnessInvitationView } from './types';

export const witnessApi = {
  invitation: (token: string) => post<WitnessInvitationView>('/witness/invitation', { token }),
  submitStatement: (body: {
    token: string;
    statement: string;
    contact: string;
    contact_consent: boolean;
    truth_attested: boolean;
  }) => post<{ submitted: boolean; contact_consent: boolean; truth_attested: boolean }>('/witness/statement', body),
  uploadEvidence: (token: string, file: PickedFile, options: UploadOptions) =>
    uploadFile<WitnessEvidence & { duplicate: boolean }>(
      file,
      { token },
      { start: '/witness/uploads', finish: '/witness/evidence' },
      options,
    ),
};
