import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Button, Checkbox, Text } from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { witnessApi } from '@/api';
import type { PickedFile } from '@/api/evidence';
import type { WitnessInvitationView } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { witnessText } from '@/i18n/witness.locale';
import { statusLabel, dateTime } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function WitnessStatementScreen() {
  const { token: tokenParam } = useLocalSearchParams<{ token?: string }>();
  const { lang } = useLanguage();
  const t = witnessText[lang];
  const [token, setToken] = useState(tokenParam ?? '');
  const [invitation, setInvitation] = useState<WitnessInvitationView | null>(null);
  const [statement, setStatement] = useState('');
  const [contact, setContact] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [truthAttested, setTruthAttested] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function open() {
    setBusy(true);
    setError('');
    try {
      const data = await witnessApi.invitation(token.trim());
      setInvitation(data);
      setSubmitted(data.status === 'submitted');
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function submitStatement() {
    setBusy(true);
    setError('');
    try {
      await witnessApi.submitStatement({
        token: token.trim(),
        statement: statement.trim(),
        contact: contact.trim(),
        contact_consent: contactConsent,
        truth_attested: truthAttested,
      });
      setSubmitted(true);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function pickFile() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.granted) {
      const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        setPicked({ uri: asset.uri, name: asset.fileName || 'evidence.jpg', type: asset.mimeType || 'image/jpeg' });
        return;
      }
    }
    const docResult = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'video/*', 'audio/*'] });
    if (!docResult.canceled && docResult.assets?.[0]) {
      const asset = docResult.assets[0];
      setPicked({ uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/octet-stream' });
    }
  }

  async function uploadEvidence() {
    if (!picked || !approved) return;
    setBusy(true);
    setError('');
    try {
      await witnessApi.uploadEvidence(token.trim(), picked, approved);
      setPicked(null);
      setApproved(false);
      await open();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <Text style={styles.intro}>{t.intro}</Text>

      <TextField label={t.tokenLabel} value={token} onChangeText={setToken} autoCapitalize="none" />
      <Button mode="contained" onPress={open} loading={busy} disabled={busy || !token.trim()}>
        {t.open}
      </Button>

      <ErrorBanner message={error} />

      {invitation ? (
        <View style={styles.card}>
          <Text style={styles.label}>{t.caseTitle}</Text>
          <Text style={styles.value}>{invitation.case_title || '\u2014'}</Text>
          <Text style={styles.label}>{t.status}</Text>
          <Text style={styles.value}>{statusLabel(invitation.status, lang)}</Text>
          <Text style={styles.label}>{t.expiresAt}</Text>
          <Text style={styles.value}>{dateTime(invitation.expires_at, lang)}</Text>
          {invitation.guidance ? (
            <>
              <Text style={styles.label}>{t.guidance}</Text>
              <Text style={styles.value}>{invitation.guidance}</Text>
            </>
          ) : null}

          {submitted ? (
            <Text style={styles.success}>{t.submitted}</Text>
          ) : (
            <View style={styles.form}>
              <TextField
                label={t.statement}
                value={statement}
                onChangeText={setStatement}
                multiline
                numberOfLines={6}
                placeholder={t.statementHint}
              />
              <TextField label={t.contact} value={contact} onChangeText={setContact} />
              <Checkbox.Item
                label={t.contactConsent}
                status={contactConsent ? 'checked' : 'unchecked'}
                onPress={() => setContactConsent(!contactConsent)}
              />
              <Checkbox.Item
                label={t.truthAttested}
                status={truthAttested ? 'checked' : 'unchecked'}
                onPress={() => setTruthAttested(!truthAttested)}
              />
              <Button
                mode="contained"
                onPress={submitStatement}
                loading={busy}
                disabled={busy || statement.trim().length < 20 || !truthAttested}
              >
                {t.submit}
              </Button>
            </View>
          )}

          {invitation.can_upload_evidence ? (
            <View style={styles.form}>
              <Text variant="titleSmall">{t.uploadEvidence}</Text>
              {picked ? <Text style={styles.value}>{picked.name}</Text> : null}
              <Button mode="outlined" onPress={pickFile}>
                {t.pickFile}
              </Button>
              <Checkbox.Item
                label={t.approveUpload}
                status={approved ? 'checked' : 'unchecked'}
                onPress={() => setApproved(!approved)}
              />
              <Button mode="contained" onPress={uploadEvidence} loading={busy} disabled={busy || !picked || !approved}>
                {t.upload}
              </Button>
            </View>
          ) : (
            <Text style={styles.muted}>{t.cannotUpload}</Text>
          )}
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, gap: 4, borderWidth: 1, borderColor: colors.border },
  label: { fontSize: 12, color: colors.textMuted, marginTop: 6 },
  value: { fontSize: 14 },
  success: { color: colors.success, fontWeight: '700', marginTop: 8 },
  form: { gap: 8, marginTop: 10 },
  muted: { color: colors.textMuted, marginTop: 8 },
});
