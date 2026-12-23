import { API_PREFIX, API_URL } from '../config';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

type Listener = (token: string) => void;
const expiredListeners = new Set<Listener>();

/** Register a callback fired when a request authenticated with `token` gets a 401. */
export function onSessionExpired(listener: Listener) {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

async function request(
  path: string,
  body?: unknown,
  token?: string,
  method?: string,
  signal?: AbortSignal,
): Promise<Response> {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_URL}${API_PREFIX}${path}`, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers,
    body: multipart ? (body as FormData) : body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    if (response.status === 401 && token) expiredListeners.forEach((listener) => listener(token));
    const data = await response.json().catch(() => ({}));
    const detail = Array.isArray(data.detail)
      ? data.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join(' ')
      : data.detail;
    throw new ApiError(response.status, typeof detail === 'string' && detail ? detail : response.statusText);
  }
  return response;
}

export async function get<T>(path: string, token?: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, undefined, token, 'GET', signal)).json();
}

export async function post<T>(path: string, body: unknown, token?: string, signal?: AbortSignal): Promise<T> {
  const response = await request(path, body, token, 'POST', signal);
  return response.status === 204 ? (undefined as T) : response.json();
}

export async function put<T>(path: string, body: unknown, token?: string, signal?: AbortSignal): Promise<T> {
  const response = await request(path, body, token, 'PUT', signal);
  return response.status === 204 ? (undefined as T) : response.json();
}

/** Returns the raw bytes and content-type of a binary response (PDF, PNG, octet-stream). */
export async function postBinary(
  path: string,
  body: unknown,
  token?: string,
): Promise<{ data: ArrayBuffer; contentType: string; filename?: string }> {
  const response = await request(path, body, token, 'POST');
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  return {
    data: await response.arrayBuffer(),
    contentType: response.headers.get('Content-Type') || 'application/octet-stream',
    filename: match?.[1],
  };
}

export { API_URL, API_PREFIX };
