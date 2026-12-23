import { ApiError } from '../api/client';
import { common } from '../i18n/common';
import type { Lang } from '../context/LanguageContext';

/** A 401 from a sign-in form means wrong details, not an expired session. */
export function loginErrorMessage(error: unknown, lang: Lang): string {
  if (error instanceof ApiError && error.status === 401) return common[lang].invalidLogin;
  return errorMessage(error, lang);
}

/** Turns a thrown value from an API call into a user-facing string. */
export function errorMessage(error: unknown, lang: Lang): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return common[lang].sessionExpired;
    if (error.message) return error.message;
    return common[lang].networkError;
  }
  // fetch() reports an unreachable server as a TypeError with untranslated, technical text.
  if (error instanceof TypeError) return common[lang].networkError;
  if (error instanceof Error) return error.message || common[lang].networkError;
  return common[lang].networkError;
}
