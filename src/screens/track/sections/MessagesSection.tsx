import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import type { Message } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { dateTime, statusLabel } from '../../../i18n/statusLabels';
import { errorMessage } from '../../../utils/errorMessage';
import TextField from '@/components/TextField';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function MessagesSection({ credentials }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const [items, setItems] = useState<Message[]>([]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await caseActions.messages(credentials);
      setItems(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function send() {
    if (!body.trim()) return;
    setBusy(true);
    setError('');
    try {
      await caseActions.message(credentials, body.trim());
      setBody('');
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      {items.length === 0 ? (
        <Text style={styles.muted}>{t.noMessages}</Text>
      ) : (
        items.map((item) => (
          <View key={item.id} style={[styles.bubble, item.sender_role === 'victim' ? styles.bubbleSelf : styles.bubbleOther]}>
            <Text style={styles.sender}>{statusLabel(item.sender_role, lang)}</Text>
            <Text>{item.body}</Text>
            <Text style={styles.time}>{dateTime(item.at, lang)}</Text>
          </View>
        ))
      )}
      <TextField label={t.sendMessage} value={body} onChangeText={setBody} multiline style={styles.input} />
      <ErrorBanner message={error} />
      <Button mode="contained" onPress={send} loading={busy} disabled={busy || !body.trim()}>
        {t.send}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { color: colors.textMuted },
  bubble: { padding: 10, borderRadius: 10, maxWidth: '90%' },
  bubbleSelf: { backgroundColor: colors.primaryLight, alignSelf: 'flex-end' },
  bubbleOther: { backgroundColor: colors.tealLight, alignSelf: 'flex-start' },
  sender: { fontSize: 12, color: colors.textMuted },
  time: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  input: { marginTop: 4 },
});
