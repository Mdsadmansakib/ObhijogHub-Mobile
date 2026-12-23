import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import { ApiError } from '../../../api/client';
import type { Draft } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { errorMessage } from '../../../utils/errorMessage';
import TextField from '@/components/TextField';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function DraftSection({ credentials }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [textBn, setTextBn] = useState('');
  const [textEn, setTextEn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await caseActions.draft(credentials);
      setDraft(data);
      setTextBn(data.text_bn);
      setTextEn(data.text_en);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        setDraft(null);
        return;
      }
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function approve() {
    setBusy(true);
    setError('');
    try {
      await caseActions.approveDraft(credentials, textBn.trim(), textEn.trim());
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  if (!draft) {
    return error ? <ErrorBanner message={error} /> : <Text style={styles.muted}>{t.noDraft}</Text>;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.disclaimer}>{draft.disclaimer}</Text>
      {draft.approved ? <Text style={styles.approved}>{t.approved}</Text> : null}
      <TextField
        label="বাংলা"
        value={textBn}
        onChangeText={setTextBn}
        multiline
        numberOfLines={8}
        editable={!draft.approved}
      />
      <TextField
        label="English"
        value={textEn}
        onChangeText={setTextEn}
        multiline
        numberOfLines={8}
        editable={!draft.approved}
      />
      <ErrorBanner message={error} />
      {!draft.approved ? (
        <Button mode="contained" onPress={approve} loading={busy} disabled={busy}>
          {t.approveDraft}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { color: colors.textMuted },
  disclaimer: { fontSize: 12, color: colors.textMuted },
  approved: { color: colors.success, fontWeight: '700' },
});
