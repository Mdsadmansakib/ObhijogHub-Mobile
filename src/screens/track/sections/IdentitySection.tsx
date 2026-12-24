import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { errorMessage } from '../../../utils/errorMessage';
import ChoiceChips from '@/components/ChoiceChips';
import ContactCheck from '@/components/ContactCheck';
import TextField from '@/components/TextField';
import ErrorBanner from '../../../components/ErrorBanner';
import type { SectionProps } from './types';

export default function IdentitySection({ credentials, onCaseChanged }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  /** Set once the phone is verified; the upgrade uses it as proof. */
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [level, setLevel] = useState<'2' | '3'>('2');
  const [name, setName] = useState('');
  const [representative, setRepresentative] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
      {challengeId ? null : (
        <ContactCheck
          kind="phone"
          start={(phone) => caseActions.startOtp(credentials, phone)}
          verify={async (id, code) => {
            await caseActions.verifyOtp(credentials, id, code);
            setChallengeId(id);
          }}
        />
      )}

      {challengeId ? (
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
});
