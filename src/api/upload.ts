import { Platform } from 'react-native';
import { File, FileMode } from 'expo-file-system';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { ApiError, post, putBytes } from './client';
import type { UploadOptions } from './types';

export type PickedFile = { uri: string; name: string; type: string };

type Bytes = Uint8Array<ArrayBuffer>;
type Source = { size: number; read: (offset: number, length: number) => Promise<Bytes>; close: () => void };
type Started = { upload_id: string; received: number; part_bytes: number };

const HASH_CHUNK = 1024 * 1024;
const RETRY_DELAYS_MS = [1000, 2000, 4000];
const MB = 1024 * 1024;

/** The same types and sizes the server accepts, so a wrong file is refused before it is sent. */
const LIMITS: Record<string, number> = {
  'image/png': 25 * MB,
  'image/jpeg': 25 * MB,
  'application/pdf': 25 * MB,
  'video/mp4': 100 * MB,
  'audio/mpeg': 25 * MB,
  'audio/wav': 25 * MB,
  'audio/x-wav': 25 * MB,
  'audio/ogg': 25 * MB,
  'audio/mp4': 25 * MB,
  'audio/x-m4a': 25 * MB,
};

export class FileProblem extends Error {
  constructor(readonly kind: 'type' | 'size' | 'empty') {
    super(kind);
  }
}

export function checkFile(type: string, size: number) {
  const limit = LIMITS[type];
  if (!limit) throw new FileProblem('type');
  if (!size) throw new FileProblem('empty');
  if (size > limit) throw new FileProblem('size');
}

async function openFile(file: PickedFile): Promise<Source> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(file.uri)).blob();
    return {
      size: blob.size,
      read: async (offset, length) => new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer()),
      close: () => undefined,
    };
  }
  const handle = new File(file.uri).open(FileMode.ReadOnly);
  return {
    size: handle.size ?? 0,
    read: (offset, length) => {
      handle.offset = offset;
      return handle.readBytes(length);
    },
    close: () => handle.close(),
  };
}

/** Reads one piece at a time, so a long video does not fill the memory of a small phone. */
async function hashFile(source: Source): Promise<string> {
  const hash = sha256.create();
  for (let offset = 0; offset < source.size; offset += HASH_CHUNK) {
    hash.update(await source.read(offset, HASH_CHUNK));
  }
  return bytesToHex(hash.digest());
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends one part. After a lost connection it tries again, and the server says where to continue. */
async function sendPart(started: Started, offset: number, part: Bytes): Promise<number> {
  for (let attempt = 0; ; attempt++) {
    try {
      const path = `/uploads/${encodeURIComponent(started.upload_id)}?offset=${offset}`;
      return (await putBytes<{ received: number }>(path, part)).received;
    } catch (cause) {
      if (!(cause instanceof ApiError)) throw cause;
      const position = (cause.detail as { received?: number } | undefined)?.received;
      if (cause.status === 409 && position !== undefined) return position;
      const temporary = cause.status === 0 || cause.status >= 500;
      if (!temporary || attempt >= RETRY_DELAYS_MS.length) throw cause;
      await pause(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Sends a file in parts, then asks the server to seal it. The server recognises the same file, so
 * pressing upload again after a failure continues instead of starting over.
 */
export async function uploadFile<T>(
  file: PickedFile,
  owner: Record<string, string>,
  paths: { start: string; finish: string },
  { approved, sourceUrl, camera, onProgress }: UploadOptions,
): Promise<T & { local_sha256: string }> {
  const source = await openFile(file);
  try {
    checkFile(file.type, source.size);
    const sha = await hashFile(source);
    const started = await post<Started>(paths.start, { ...owner, size: source.size, sha256: sha });
    let sent = started.received;
    onProgress?.(sent / source.size);
    while (sent < source.size) {
      const length = Math.min(started.part_bytes, source.size - sent);
      sent = await sendPart(started, sent, await source.read(sent, length));
      onProgress?.(sent / source.size);
    }
    const form = new FormData();
    Object.entries(owner).forEach(([key, value]) => form.append(key, value));
    form.append('upload_id', started.upload_id);
    form.append('filename', file.name);
    form.append('media_type', file.type);
    form.append('approved', approved ? 'true' : 'false');
    if (sourceUrl) form.append('source_url', sourceUrl);
    if (camera) form.append('camera', JSON.stringify(camera));
    return { ...(await post<T>(paths.finish, form)), local_sha256: sha };
  } finally {
    source.close();
  }
}
