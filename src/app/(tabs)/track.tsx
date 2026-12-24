import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import EmergencyBanner from '@/components/EmergencyBanner';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { caseActions } from '@/api';
import { common } from '@/i18n/common';
import { trackText } from '@/i18n/track.locale';
import { setOpenCase } from '@/storage/openCase';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

export default function TrackScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = trackText[lang];
  const [complaintId, setComplaintId] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [secure, setSecure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function lookup() {
    setError('');
    const credentials = { complaint_id: complaintId.trim().toUpperCase(), passphrase: passphrase.trim() };
    setBusy(true);
    try {
      await caseActions.track(credentials);
      setOpenCase(credentials);
      router.push('/case-detail');
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.title}</Text>
      <Text style={styles.help}>{t.help}</Text>

      <TextField
        label={t.caseId}
        value={complaintId}
        onChangeText={setComplaintId}
        autoCapitalize="characters"
        style={styles.input}
      />
      <TextField
        label={t.passphrase}
        value={passphrase}
        onChangeText={setPassphrase}
        secureTextEntry={secure}
        autoCapitalize="none"
        right={(
          <TextInput.Icon
            icon={secure ? 'eye' : 'eye-off'}
            accessibilityLabel={secure ? common[lang].showSecret : common[lang].hideSecret}
            onPress={() => setSecure(!secure)}
          />
        )}
        style={styles.input}
      />

      <ErrorBanner message={error} />

      <Button
        mode="contained"
        onPress={lookup}
        loading={busy}
        disabled={busy || !complaintId || !passphrase}
        style={styles.submit}
      >
        {busy ? t.looking : t.lookup}
      </Button>

      <EmergencyBanner />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  help: { color: colors.textMuted, marginBottom: 4 },
  input: { marginTop: 2 },
  submit: { marginTop: 10, marginBottom: 12 },
});
