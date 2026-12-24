import * as Crypto from 'expo-crypto';
import { get } from './client';
import type { VisitorCheck } from './types';

const PASSWORD_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 10000;

async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export const securityApi = {
  /** The server looks up the address this request comes from. */
  visitorCheck: () => withTimeout((signal) => get<VisitorCheck>('/security/visitor-check', undefined, signal)),

  /**
   * How often a password appears in known breaches. Only the first 5 characters of its SHA-1
   * hash leave the phone, and they go to Have I Been Pwned, not to our server.
   */
  async passwordBreachCount(password: string): Promise<number> {
    const hash = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA1, password)).toUpperCase();
    const suffix = hash.slice(5);
    return withTimeout(async (signal) => {
      const response = await fetch(PASSWORD_RANGE_URL + hash.slice(0, 5), {
        headers: { 'Add-Padding': 'true' },
        cache: 'no-store',
        signal,
      });
      if (!response.ok) throw new Error(`Password check returned ${response.status}`);
      for (const line of (await response.text()).split('\n')) {
        const [candidate, count] = line.trim().split(':');
        // Padding entries have a count of 0, which is also the "not found" answer.
        if (candidate === suffix) return Number(count) || 0;
      }
      return 0;
    });
  },
};
