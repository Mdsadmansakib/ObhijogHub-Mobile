import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { staffApi } from '@/api';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { colors } from '@/theme/colors';

export default function VolunteerPanel({ token }: { token: string }) {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const { busy, error, run } = useAction();
  const [complaintId, setComplaintId] = useState('');
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);

  async function send() {
    setSent(false);
    const done = await run(() => staffApi.sendSupportMessage(complaintId.trim(), body.trim(), token));
    if (!done) return;
    setComplaintId('');
    setBody('');
    setSent(true);
  }

  return (
    <Panel>
      <Text>{t.volunteerIntro}</Text>
      <Text style={styles.warning}>{t.volunteerWarning}</Text>
      <TextField
        label={t.volunteerCase}
        value={complaintId}
        onChangeText={setComplaintId}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <TextField label={t.volunteerMessage} value={body} onChangeText={setBody} multiline maxLength={1000} />
      <ErrorBanner message={error} />
      <Button
        mode="contained"
        onPress={send}
        loading={busy}
        disabled={busy || complaintId.trim().length < 5 || body.trim().length < 5}
      >
        {staffText[lang].send}
      </Button>
      {sent ? <Text style={styles.success}>{t.volunteerSent}</Text> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  warning: { color: colors.warning, fontSize: 13 },
  success: { color: colors.success, fontWeight: '700' },
});
