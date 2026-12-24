import { API_PREFIX, API_URL } from '../config';

export class ApiError extends Error {
  /** Status 0 means the server could not be reached. `detail` is the server's answer when it is not text. */
  constructor(readonly status: number, message: string, readonly detail?: unknown) {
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
  extraHeaders?: Record<string, string>,
): Promise<Response> {
  const headers = new Headers(extraHeaders);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body instanceof Uint8Array) {
    payload = body as Uint8Array<ArrayBuffer>;
    headers.set('Content-Type', 'application/octet-stream');
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers.set('Content-Type', 'application/json');
  }
  let response: Response;
  try {
    response = await fetch(`${API_URL}${API_PREFIX}${path}`, {
      method: method || (body === undefined ? 'GET' : 'POST'),
      headers,
      body: payload,
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new ApiError(0, '');
  }
  if (!response.ok) {
    if (response.status === 401 && token) expiredListeners.forEach((listener) => listener(token));
    const data = await response.json().catch(() => ({}));
    const detail = Array.isArray(data.detail)
      ? data.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join(' ')
      : data.detail;
    throw new ApiError(response.status, typeof detail === 'string' && detail ? detail : response.statusText, detail);
  }
  return response;
}

export async function get<T>(path: string, token?: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, undefined, token, 'GET', signal)).json();
}

export async function post<T>(
  path: string,
  body: unknown,
  token?: string,
  signal?: AbortSignal,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const response = await request(path, body, token, 'POST', signal, extraHeaders);
  return response.status === 204 ? (undefined as T) : response.json();
}

export async function put<T>(path: string, body: unknown, token?: string, signal?: AbortSignal): Promise<T> {
  const response = await request(path, body, token, 'PUT', signal);
  return response.status === 204 ? (undefined as T) : response.json();
}

export async function putBytes<T>(path: string, bytes: Uint8Array<ArrayBuffer>): Promise<T> {
  return (await request(path, bytes, undefined, 'PUT')).json();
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
