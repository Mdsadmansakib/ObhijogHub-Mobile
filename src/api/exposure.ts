import { get, post, put } from './client';
import type {
  DomainDashboard,
  DomainRegistered,
  ExposureAlertItem,
  ExposureResult,
  Items,
  MonitoredDomainItem,
  MonitoredEmailItem,
} from './types';

export const exposureApi = {
  checkEmail: (email: string, confirmed: boolean, save: boolean, token: string) =>
    post<ExposureResult>('/exposure/email/check', { email, confirmed_authorized: confirmed, save_result: save }, token),
  listMonitoring: (token: string) =>
    get<{ items: MonitoredEmailItem[]; monitoring_authorized: boolean }>('/exposure/email/monitoring', token),
  enableMonitoring: (email: string, token: string) =>
    post<{ id: string; status: string; monitoring_authorized: boolean; warning: string | null }>(
      '/exposure/email/monitoring',
      { email, confirmed_authorized: true },
      token,
    ),
  setMonitoringStatus: (id: string, status: 'active' | 'paused' | 'disabled', token: string) =>
    put<{ id: string; status: string }>(`/exposure/email/monitoring/${encodeURIComponent(id)}`, { status }, token),
  deleteMonitoring: (id: string, token: string) =>
    post<void>(`/exposure/email/monitoring/${encodeURIComponent(id)}/delete`, {}, token),
  listAlerts: (token: string) => get<Items<ExposureAlertItem>>('/exposure/alerts', token),
  listDomains: (token: string) => get<Items<MonitoredDomainItem>>('/exposure/domains', token),
  createDomain: (domain: string, token: string) => post<DomainRegistered>('/exposure/domains', { domain }, token),
  regenerateDomainToken: (id: string, token: string) =>
    post<{ verification_token: string; verification_record_value: string; warning: string }>(
      `/exposure/domains/${encodeURIComponent(id)}/regenerate-token`,
      {},
      token,
    ),
  verifyDomain: (id: string, token: string) =>
    post<MonitoredDomainItem & { verified: boolean }>(`/exposure/domains/${encodeURIComponent(id)}/verify`, {}, token),
  domainDashboard: (id: string, token: string) =>
    get<DomainDashboard>(`/exposure/domains/${encodeURIComponent(id)}`, token),
};
