import { post } from './client';
import type { PickedFile } from './evidence';
import type { WitnessEvidence, WitnessInvitationView } from './types';

export const witnessApi = {
  invitation: (token: string) => post<WitnessInvitationView>('/witness/invitation', { token }),
  submitStatement: (body: {
    token: string;
    statement: string;
    contact: string;
    contact_consent: boolean;
    truth_attested: boolean;
  }) => post<{ submitted: boolean; contact_consent: boolean; truth_attested: boolean }>('/witness/statement', body),
  uploadEvidence: (token: string, file: PickedFile, approved: boolean, sourceUrl?: string) => {
    const form = new FormData();
    form.append('token', token);
    form.append('approved', approved ? 'true' : 'false');
    if (sourceUrl) form.append('source_url', sourceUrl);
    form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
    return post<WitnessEvidence & { duplicate: boolean }>('/witness/evidence', form);
  },
};
