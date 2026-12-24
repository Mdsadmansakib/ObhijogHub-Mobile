import type { Credentials, VaultCredentials } from '../api/types';

/**
 * Hands codes and passphrases to the next screen. Route parameters would put them in the address
 * bar and browser history on web, so they stay in memory only.
 */
let current: Credentials | null = null;
let vault: VaultCredentials | null = null;
let vaultReport: string[] = [];

export function setOpenCase(credentials: Credentials | null) {
  current = credentials;
}

export function getOpenCase(): Credentials | null {
  return current;
}

export function setOpenVault(credentials: VaultCredentials | null) {
  vault = credentials;
  vaultReport = [];
}

export function getOpenVault(): VaultCredentials | null {
  return vault;
}

/** The vault files chosen for the report that is about to be written. */
export function setVaultReport(evidenceIds: string[]) {
  vaultReport = evidenceIds;
}

export function getVaultReport(): string[] {
  return vault ? vaultReport : [];
}
