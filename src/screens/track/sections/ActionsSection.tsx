import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import type { Finding } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { statusLabel } from '../../../i18n/statusLabels';
import { errorMessage } from '../../../utils/errorMessage';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import SwitchRow from '@/components/SwitchRow';
import { evidenceText } from '@/i18n/evidence.locale';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function ActionsSection({ credentials, onCaseChanged }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncover, setUncover] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [severity, setSeverity] = useState<'Medium' | 'High' | 'Critical'>('High');
  const [severityReason, setSeverityReason] = useState('');
  const [appealStatement, setAppealStatement] = useState('');
  const [finding, setFinding] = useState<Finding | null>(null);

  const loadFinding = useCallback(async () => {
    try {
      setFinding(await caseActions.appealStatus(credentials));
    } catch {
      // No finding/appeal yet is expected for most cases; ignore silently.
    }
  }, [credentials]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    loadFinding();
  }, [loadFinding]);

  async function downloadPack() {
    setBusy(true);
    setError('');
    try {
      await caseActions.reportPack(credentials, uncover);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function reopen() {
    setBusy(true);
    setError('');
    try {
      await caseActions.reopen(credentials, reopenReason.trim());
      setReopenReason('');
      onCaseChanged();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function raise() {
    setBusy(true);
    setError('');
    try {
      await caseActions.raiseSeverity(credentials, severity, severityReason.trim());
      setSeverityReason('');
      onCaseChanged();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function appeal() {
    setBusy(true);
    setError('');
    try {
      await caseActions.appeal(credentials, appealStatement.trim());
      setAppealStatement('');
      await loadFinding();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <ErrorBanner message={error} />
      <SwitchRow
        label={evidenceText[lang].uncoverPdf}
        note={evidenceText[lang].uncoverPdfNote}
        value={uncover}
        onChange={setUncover}
        disabled={busy}
      />
      <Button mode="contained" onPress={downloadPack} loading={busy} disabled={busy}>
        {t.downloadPack}
      </Button>

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.raiseSeverity}
      </Text>
      <ChoiceChips
        value={severity}
        onChange={setSeverity}
        options={[
          { value: 'Medium', label: statusLabel('Medium', lang) },
          { value: 'High', label: statusLabel('High', lang) },
          { value: 'Critical', label: statusLabel('Critical', lang) },
        ]}
      />
      <TextField label={t.reason} value={severityReason} onChangeText={setSeverityReason} />
      <Button mode="outlined" onPress={raise} loading={busy} disabled={busy || severityReason.trim().length < 5}>
        {t.raise}
      </Button>

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.reopenCase}
      </Text>
      <TextField label={t.reason} value={reopenReason} onChangeText={setReopenReason} />
      <Button mode="outlined" onPress={reopen} loading={busy} disabled={busy || reopenReason.trim().length < 5}>
        {t.reopen}
      </Button>

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.appeal}
      </Text>
      {finding?.appeal ? (
        <Text style={styles.meta}>{`${t.appealStatus}: ${statusLabel(finding.appeal.status, lang)}`}</Text>
      ) : null}
      <TextField
        label={t.appealStatement}
        value={appealStatement}
        onChangeText={setAppealStatement}
        multiline
        numberOfLines={4}
      />
      <Text style={styles.meta}>{t.appealHint}</Text>
      <Button mode="outlined" onPress={appeal} loading={busy} disabled={busy || appealStatement.trim().length < 50}>
        {t.submitAppeal}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  sectionTitle: { marginTop: 14 },
  meta: { fontSize: 12, color: colors.textMuted },
});
