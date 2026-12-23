import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import type { Consent } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { errorMessage } from '../../../utils/errorMessage';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function ConsentSection({ credentials }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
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
