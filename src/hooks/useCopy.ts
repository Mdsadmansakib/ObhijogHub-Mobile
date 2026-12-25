import { useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';

const SHOWN_MS = 2500;

/** Copies `value` and says so for a moment. */
export function useCopy(value: string) {
  const [copiedValue, setCopiedValue] = useState<string | null>(null);

  useEffect(() => {
    if (copiedValue === null) return;
    const timer = setTimeout(() => setCopiedValue(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [copiedValue]);

  return {
    copied: copiedValue === value,
    copy: async () => {
      await Clipboard.setStringAsync(value);
      setCopiedValue(value);
    },
  };
}
