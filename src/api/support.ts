import { get, post } from './client';
import type {
  AbuseCategory,
  AccountRecovery,
  Items,
  LegalReference,
  ModuleStates,
  PlatformGuide,
  PublicStatistics,
  Rights,
  SupportEntry,
  SupportKind,
  TextCheck,
} from './types';

export const publicApi = {
  directory: (signal?: AbortSignal, filters: { district?: string; kind?: SupportKind | '' } = {}) => {
    const query = new URLSearchParams();
    if (filters.district) query.set('district', filters.district);
    if (filters.kind) query.set('kind', filters.kind);
    const qs = query.toString();
    return get<Items<SupportEntry>>(`/support/directory${qs ? `?${qs}` : ''}`, undefined, signal);
  },
  categories: () => get<Items<AbuseCategory>>('/support/categories'),
  guides: () => get<Items<PlatformGuide>>('/support/guides'),
  accountRecovery: () => get<AccountRecovery>('/support/account-recovery'),
  rights: () => get<Rights>('/support/rights'),
  checkText: (text: string) => post<TextCheck>('/analysis/text', { text }),
  modules: () => get<ModuleStates>('/modules'),
  statistics: () => get<PublicStatistics>('/public/statistics'),
  legalReferences: (signal?: AbortSignal) =>
    get<Items<LegalReference>>('/support/legal-references', undefined, signal),
};

export const assistantApi = {
  status: () => get<{ ai_enabled: boolean; providers: string[] }>('/assistant/status'),
  chat: (messages: { role: 'user' | 'assistant'; content: string }[], lang: 'bn' | 'en') =>
    post<import('./types').ChatReply>('/assistant/chat', { messages, lang }),
};
