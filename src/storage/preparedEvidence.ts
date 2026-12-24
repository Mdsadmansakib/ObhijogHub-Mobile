import { deleteCachedFile } from '@/storage/privateFiles';
import type { PickedFile } from '@/api/upload';

export type PreparedEvidence = { file: PickedFile; sha256: string; sourceUrl: string };

/**
 * An approved screenshot waiting for a case. It stays in memory until it is uploaded or
 * discarded, so a person can prepare it before they have reported anything.
 */
let current: PreparedEvidence | null = null;

export function setPreparedEvidence(prepared: PreparedEvidence) {
  clearPreparedEvidence();
  current = prepared;
}

export function getPreparedEvidence(): PreparedEvidence | null {
  return current;
}

export function clearPreparedEvidence() {
  if (current) deleteCachedFile(current.file.uri);
  current = null;
}
