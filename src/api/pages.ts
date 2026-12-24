import { get, post } from './client';
import type { Items } from './types';

export type ConnectedPage = {
  id: string;
  name: string;
  auto_hide: boolean;
  last_scan_at: string | null;
  last_error: string | null;
  pile_on: boolean;
};
export type PageComment = {
  id: string;
  text: string;
  label: string;
  confidence: number;
  hidden: boolean;
  at: string;
};

const path = (id: string) => `/pages/${encodeURIComponent(id)}`;

export const pagesApi = {
  list: (token: string) => get<Items<ConnectedPage> & { available: boolean }>('/pages', token),
  connect: (token: string) => post<{ url: string }>('/pages/connect', {}, token),
  setAutoHide: (id: string, autoHide: boolean, token: string) =>
    post<ConnectedPage>(`${path(id)}/settings`, { auto_hide: autoHide }, token),
  scan: (id: string, token: string) => post<ConnectedPage & { found: number }>(`${path(id)}/scan`, {}, token),
  disconnect: (id: string, token: string) => post<void>(`${path(id)}/disconnect`, {}, token),
  comments: (id: string, token: string) => get<Items<PageComment>>(`${path(id)}/comments`, token),
  setHidden: (id: string, commentId: string, hidden: boolean, token: string) =>
    post<{ hidden: boolean }>(`${path(id)}/comments/${encodeURIComponent(commentId)}`, { hidden }, token),
};
