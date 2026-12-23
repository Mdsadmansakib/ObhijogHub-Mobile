import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { errorMessage } from '../../../utils/errorMessage';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function IdentitySection({ credentials, onCaseChanged }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [level, setLevel] = useState<'2' | '3'>('2');
  const [name, setName] = useState('');
  const [representative, setRepresentative] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function startOtp() {
    setBusy(true);
    setError('');
    try {
      const result = await caseActions.startOtp(credentials, phone.trim());
      setChallengeId(result.challenge_id);
      setDevCode(result.development_code);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!challengeId) return;
    setBusy(true);
    setError('');
    try {
      const result = await caseActions.verifyOtp(credentials, challengeId, code.trim());
      setVerified(result.verified);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function upgrade() {
    if (!challengeId) return;
    setBusy(true);
    setError('');
    try {
      await caseActions.upgrade(credentials, {
        challenge_id: challengeId,
        level: level === '2' ? 2 : 3,
        name: name.trim() || null,
        representative: representative.trim() || null,
      });
      onCaseChanged();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text variant="titleSmall">{t.startOtp}</Text>
      <TextField label={t.phone} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Button mode="outlined" onPress={startOtp} loading={busy} disabled={busy || !phone}>
        {t.sendCode}
      </Button>
      {devCode ? <Text style={styles.meta}>{`${t.devCode}: ${devCode}`}</Text> : null}

      {challengeId ? (
        <>
          <TextField label={t.verifyCode} value={code} onChangeText={setCode} keyboardType="number-pad" />
          <Button mode="outlined" onPress={verify} loading={busy} disabled={busy || !code}>
            {t.verify}
          </Button>
        </>
      ) : null}

      {verified ? (
        <>
          <Text variant="titleSmall">{t.upgradeLevel}</Text>
          <ChoiceChips
            value={level}
            onChange={setLevel}
            options={[
              { value: '2', label: t.level2 },
              { value: '3', label: t.level3 },
            ]}
          />
          <TextField label={t.name} value={name} onChangeText={setName} />
          <TextField label={t.representative} value={representative} onChangeText={setRepresentative} />
          <Button mode="contained" onPress={upgrade} loading={busy} disabled={busy}>
            {t.upgrade}
          </Button>
        </>
      ) : null}

      <ErrorBanner message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  meta: { fontSize: 12, color: colors.textMuted },
});
