import { ApiError } from '../api/client';
import { FileProblem } from '../api/upload';
import { evidenceText } from '../i18n/evidence.locale';
import { common } from '../i18n/common';
import type { Lang } from '../context/LanguageContext';

/** A 401 from a sign-in form means wrong details, not an expired session. */
export function loginErrorMessage(error: unknown, lang: Lang): string {
  if (error instanceof ApiError && error.status === 401) return common[lang].invalidLogin;
  return errorMessage(error, lang);
}

/** Turns a thrown value from an API call into a user-facing string. */
export function errorMessage(error: unknown, lang: Lang): string {
  if (error instanceof FileProblem) return evidenceText[lang][`${error.kind}Problem`];
  if (error instanceof ApiError) {
    // A 401 also answers a wrong case, vault or witness code. Only a session can expire.
    if (error.status === 401) return /session/i.test(error.message) ? common[lang].sessionExpired : common[lang].invalidLogin;
    // Sent by the hosting service while a sleeping server wakes up, without a message of our own.
    if (error.status >= 502 && error.status <= 504 && !error.detail) return common[lang].serverStarting;
    if (error.message) return error.message;
    return common[lang].networkError;
  }
  // fetch() reports an unreachable server as a TypeError with untranslated, technical text.
  if (error instanceof TypeError) return common[lang].networkError;
  if (error instanceof Error) return error.message || common[lang].networkError;
  return common[lang].networkError;
}
