import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import type { ContactChallenge } from '@/api/types';
import CopyField from '@/components/CopyField';
import ErrorBanner from '@/components/ErrorBanner';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { caseText } from '@/i18n/caseWorkspace.locale';
import { colors } from '@/theme/colors';

type Props = {
  kind: 'phone' | 'email';
  start: (value: string) => Promise<ContactChallenge>;
  /** Rejects when the code is wrong. */
  verify: (challengeId: string, code: string) => Promise<unknown>;
};

/** Sends a six-digit code to a phone or email address and checks it. */
export default function ContactCheck({ kind, start, verify }: Props) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const { busy, error, run } = useAction();
  const [value, setValue] = useState('');
  const [challenge, setChallenge] = useState<ContactChallenge | null>(null);
  const [code, setCode] = useState('');

  return (
    <View style={styles.container}>
      <TextField
        label={kind === 'phone' ? t.phone : t.email}
        value={value}
        onChangeText={(next) => {
          setValue(next);
          setChallenge(null);
          setCode('');
        }}
        keyboardType={kind === 'phone' ? 'phone-pad' : 'email-address'}
        autoComplete={kind === 'phone' ? 'tel' : 'email'}
        autoCapitalize="none"
      />
      <Button
        mode="outlined"
        loading={busy}
        disabled={busy || value.trim().length < 5}
        onPress={() => run(async () => setChallenge(await start(value.trim())))}
      >
        {t.sendCode}
      </Button>
      {challenge ? (
        <>
          {challenge.development_code ? (
            <CopyField label={t.devCode} value={challenge.development_code} />
          ) : (
            <Text style={styles.muted}>{t.codeSent}</Text>
          )}
          <TextField
            label={t.verifyCode}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
          />
          <Button
            mode="contained-tonal"
            loading={busy}
            disabled={busy || !/^\d{6}$/.test(code)}
            onPress={() => run(() => verify(challenge.challenge_id, code))}
          >
            {t.verify}
          </Button>
        </>
      ) : null}
      <ErrorBanner message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { fontSize: 12, color: colors.textMuted },
});
