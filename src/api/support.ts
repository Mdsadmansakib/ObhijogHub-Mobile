import { get, post } from './client';
import type { Items, LegalReference, SupportEntry } from './types';

export const publicApi = {
  directory: (signal?: AbortSignal) => get<Items<SupportEntry>>('/support/directory', undefined, signal),
  legalReferences: (signal?: AbortSignal) =>
    get<Items<LegalReference>>('/support/legal-references', undefined, signal),
};

export const assistantApi = {
  status: () => get<{ ai_enabled: boolean; providers: string[] }>('/assistant/status'),
  chat: (messages: { role: 'user' | 'assistant'; content: string }[], lang: 'bn' | 'en') =>
    post<import('./types').ChatReply>('/assistant/chat', { messages, lang }),
};
