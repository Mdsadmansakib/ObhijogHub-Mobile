import React from 'react';
import { HelperText } from 'react-native-paper';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { captureText } from '@/i18n/capture.locale';

/** Empty is fine: the link is optional. The server applies the same rule. */
export function isSourceUrl(value: string): boolean {
  const url = value.trim();
  return !url || /^https?:\/\/\S+$/.test(url);
}

/** Where the evidence was found, such as a post or profile link. */
export default function SourceUrlField({ value, onChangeText }: { value: string; onChangeText: (value: string) => void }) {
  const { lang } = useLanguage();
  const t = captureText[lang];
  const valid = isSourceUrl(value);
  return (
    <>
      <TextField
        label={t.sourceUrl}
        value={value}
        onChangeText={onChangeText}
        placeholder="https://"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={2000}
        error={!valid}
      />
      {valid ? null : <HelperText type="error">{t.badUrl}</HelperText>}
    </>
  );
}
