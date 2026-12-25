import React from 'react';
import { Button } from 'react-native-paper';
import { useLanguage } from '@/context/LanguageContext';
import { useCopy } from '@/hooks/useCopy';
import { common } from '@/i18n/common';

/** Copies a longer text, such as a complaint draft. */
export default function CopyButton({ value }: { value: string }) {
  const { lang } = useLanguage();
  const { copied, copy } = useCopy(value);
  return (
    <Button mode="outlined" icon={copied ? 'check' : 'content-copy'} onPress={copy}>
      {copied ? common[lang].copySuccess : common[lang].copy}
    </Button>
  );
}
