import { createHash } from 'crypto';
import { ApiError } from '@/api/client';
import { checkFile, FileProblem, uploadFile } from '@/api/upload';
import { errorMessage } from '@/utils/errorMessage';

jest.mock('expo-file-system', () => ({
  FileMode: { ReadOnly: 'r' },
  File: class {
    open() {
      const content = (globalThis as unknown as { fileBytes: Uint8Array }).fileBytes;
      return {
        size: content.length,
        offset: 0,
        async readBytes(length: number) {
          return content.slice(this.offset, this.offset + length);
        },
        close: () => undefined,
      };
    }
  },
}));

const PART = 1024;
const file = { uri: 'file:///x.jpg', name: 'x.jpg', type: 'image/jpeg' };
const paths = { start: '/evidence/uploads', finish: '/evidence/upload' };
const content = Uint8Array.from({ length: 2500 }, (_, index) => index % 251);
const sha = createHash('sha256').update(content).digest('hex');
const answer = (status: number, body: unknown) =>
  ({
    ok: status < 300,
    status,
    statusText: '',
    headers: new Headers(),
    json: async () => body,
  }) as unknown as Response;

function server({ received = 0, dropPart = -1, wrongOffset = false } = {}) {
  const stored: number[] = Array.from(content.slice(0, received));
  let parts = 0;
  const calls: string[] = [];
  globalThis.fetch = jest.fn(async (url: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(url);
    calls.push(`${init.method} ${pathname.replace('/api/v1', '')}`);
    if (pathname.endsWith('/evidence/uploads')) {
      expect(JSON.parse(init.body as string)).toEqual({ complaint_id: 'C', passphrase: 'P', size: 2500, sha256: sha });
      return answer(201, { upload_id: 'u1', received, part_bytes: PART });
    }
    if (pathname.endsWith('/uploads/u1')) {
      const body = init.body as Uint8Array;
      const offset = Number(searchParams.get('offset'));
      if (parts++ === dropPart) {
        if (wrongOffset) stored.push(...body);
        throw new TypeError('Network request failed');
      }
      if (offset !== stored.length) return answer(409, { detail: { received: stored.length } });
      stored.push(...body);
      return answer(200, { received: stored.length });
    }
    expect(stored).toEqual(Array.from(content));
    return answer(201, { sha256: sha });
  }) as unknown as typeof fetch;
  return calls;
}

const send = (onProgress?: (value: number) => void) =>
  uploadFile<{ sha256: string }>(file, { complaint_id: 'C', passphrase: 'P' }, paths, { approved: true, onProgress });

beforeEach(() => {
  (globalThis as unknown as { fileBytes: Uint8Array }).fileBytes = content;
});

describe('upload in parts', () => {
  it('sends every part once and reports progress', async () => {
    const calls = server();
    const progress: number[] = [];
    const result = await send((value) => progress.push(value));
    expect(result).toEqual({ sha256: sha, local_sha256: sha });
    expect(calls.filter((call) => call.startsWith('PUT'))).toHaveLength(3);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
  });
  it('continues from what the server already has', async () => {
    const calls = server({ received: 2048 });
    await send();
    expect(calls.filter((call) => call.startsWith('PUT'))).toHaveLength(1);
  });
  it('sends a part again after a lost connection', async () => {
    server({ dropPart: 1 });
    await expect(send()).resolves.toMatchObject({ sha256: sha });
  });
  it('does not repeat a part whose answer was lost', async () => {
    server({ dropPart: 1, wrongOffset: true });
    await expect(send()).resolves.toMatchObject({ sha256: sha });
  });
  it('refuses wrong, empty and oversized files before sending', () => {
    expect(() => checkFile('image/heic', 10)).toThrow(FileProblem);
    expect(() => checkFile('image/png', 0)).toThrow(FileProblem);
    expect(() => checkFile('image/png', 26 * 1024 * 1024)).toThrow(FileProblem);
    expect(() => checkFile('video/mp4', 99 * 1024 * 1024)).not.toThrow();
  });
});

describe('error texts', () => {
  it('explains each kind of failure', () => {
    expect(errorMessage(new ApiError(0, ''), 'en')).toMatch(/connection failed/i);
    expect(errorMessage(new ApiError(401, 'Invalid case credentials'), 'en')).toMatch(/not correct/i);
    expect(errorMessage(new ApiError(401, 'Staff session expired'), 'en')).toMatch(/session expired/i);
    expect(errorMessage(new FileProblem('size'), 'bn')).toMatch(/বড়/);
  });
});
