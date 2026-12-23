import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { citizenApi } from '../../../api';
import type { Witness } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { statusLabel } from '../../../i18n/statusLabels';
import { errorMessage } from '../../../utils/errorMessage';
import CopyField from '../../../components/CopyField';
import TextField from '@/components/TextField';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function WitnessesSection({ credentials, citizenToken }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const [items, setItems] = useState<Witness[]>([]);
  const [label, setLabel] = useState('');
  const [relationship, setRelationship] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!citizenToken) return;
    try {
      const data = await citizenApi.listInvites(credentials.complaint_id, citizenToken);
      setItems(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [citizenToken, credentials.complaint_id, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function invite() {
    if (!citizenToken) return;
    setBusy(true);
    setError('');
    setToken('');
    try {
      const result = await citizenApi.invite(credentials.complaint_id, { label, relationship }, citizenToken);
      setLabel('');
      setRelationship('');
      setToken(result.witness_token);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function cancel(witnessId: string) {
    if (!citizenToken) return;
    setBusy(true);
    setError('');
    try {
      await citizenApi.cancelInvite(credentials.complaint_id, witnessId, citizenToken);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  if (!citizenToken) {
    return <Text style={styles.muted}>{t.signInToManageWitnesses}</Text>;
  }

  return (
    <View style={styles.container}>
      {items.length === 0 ? (
        <Text style={styles.muted}>{t.noWitnesses}</Text>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.label}>{item.label || item.id}</Text>
            <Text style={styles.meta}>{statusLabel(item.status, lang)}</Text>
            {item.status === 'invited' ? (
              <Button compact mode="outlined" onPress={() => cancel(item.id)} loading={busy}>
                {t.cancelInvite}
              </Button>
            ) : null}
          </View>
        ))
      )}

      <Text variant="titleSmall">{t.inviteWitness}</Text>
      <TextField label={t.witnessLabel} value={label} onChangeText={setLabel} />
      <TextField label={t.witnessRelationship} value={relationship} onChangeText={setRelationship} />
      <ErrorBanner message={error} />
      <Button mode="contained" onPress={invite} loading={busy} disabled={busy}>
        {t.invite}
      </Button>
      {token ? (
        <>
          <Text style={styles.warning}>{t.witnessTokenWarning}</Text>
          <CopyField label={t.witnessToken} value={token} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { color: colors.textMuted },
  item: { gap: 2, paddingVertical: 4 },
  warning: { color: colors.warning, fontSize: 13 },
  label: { fontWeight: '600' },
  meta: { fontSize: 12, color: colors.textMuted },
});
