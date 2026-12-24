import { useCallback, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { errorMessage } from '@/utils/errorMessage';

/** Runs one request at a time and keeps its error as text to show. Resolves to true on success. */
export function useAction() {
  const { lang } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = useCallback(
    async (work: () => Promise<unknown>) => {
      setBusy(true);
      setError('');
      try {
        await work();
        return true;
      } catch (cause) {
        setError(errorMessage(cause, lang));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [lang],
  );
  return { busy, error, run };
}
