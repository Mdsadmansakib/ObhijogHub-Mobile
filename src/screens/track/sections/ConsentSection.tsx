import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import type { Consent } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { errorMessage } from '../../../utils/errorMessage';
import { featureText } from '../../../i18n/features.locale';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function ConsentSection({ credentials, caseData }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const f = featureText[lang];
  const officer = caseData.assigned_officer_id;
  const verified = caseData.privacy_level >= 2;
  const [fields, setFields] = useState<'phone' | 'phone,name'>('phone');
  const [purpose, setPurpose] = useState('');
  const [items, setItems] = useState<Consent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await caseActions.listConsents(credentials);
      setItems(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function grant() {
    if (!officer) return;
    setBusy('grant');
    setError('');
    try {
      await caseActions.grantConsent(credentials, officer, purpose.trim(), fields);
      setPurpose('');
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(null);
    }
  }

  async function revoke(id: string) {
    setBusy(id);
    setError('');
    try {
      await caseActions.revokeConsent(credentials, id);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.container}>
      {items.length === 0 ? (
        <Text style={styles.muted}>{t.noConsent}</Text>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.purpose}>{item.purpose}</Text>
            <Text style={styles.meta}>{`${item.fields} \u2022 v${item.version}`}</Text>
            {!item.revoked ? (
              <Button compact mode="outlined" loading={busy === item.id} onPress={() => revoke(item.id)}>
                {t.revoke}
              </Button>
            ) : (
              <Text style={styles.revoked}>{t.revoked}</Text>
            )}
          </View>
        ))
      )}
      <ErrorBanner message={error} />

      <Text variant="titleSmall">{f.grantConsent}</Text>
      {officer && verified ? (
        <>
          <Text style={styles.meta}>{f.grantNote}</Text>
          <ChoiceChips
            value={fields}
            onChange={setFields}
            options={[
              { value: 'phone' as const, label: f.phoneOnly },
              ...(caseData.privacy_level >= 3 ? [{ value: 'phone,name' as const, label: f.phoneAndName }] : []),
            ]}
          />
          <TextField label={f.purpose} value={purpose} onChangeText={setPurpose} maxLength={300} />
          <Button mode="outlined" onPress={grant} loading={busy === 'grant'} disabled={!!busy || purpose.trim().length < 10}>
            {f.grantConsent}
          </Button>
        </>
      ) : (
        <Text style={styles.muted}>{officer ? f.grantNeedsPhone : f.grantNeedsOfficer}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { color: colors.textMuted },
  item: { gap: 2, paddingVertical: 4 },
  purpose: { fontWeight: '600' },
  meta: { fontSize: 12, color: colors.textMuted },
  revoked: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
});
