import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useLocalSearchParams, useRouter } from 'expo-router';
import CopyText from '@/components/CopyText';
import { common } from '@/i18n/common';
import ScreenContainer from '@/components/ScreenContainer';
import LoadingView from '@/components/LoadingView';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { reviewApi } from '@/api';
import type { AppealDetail } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function AppealDetailScreen() {
  const { appealId } = useLocalSearchParams<{ appealId: string }>();
  const router = useRouter();
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';

  const [appeal, setAppeal] = useState<AppealDetail | null>(null);
  const [outcome, setOutcome] = useState<'upheld' | 'overturned'>('upheld');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setError('');
    try {
      setAppeal(await reviewApi.appeal(appealId, token));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [appealId, token, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  if (!appeal) {
    if (!error) return <LoadingView />;
    return (
      <ScreenContainer>
        <ErrorBanner message={error} />
        <Button mode="outlined" onPress={load}>
          {t.retry}
        </Button>
      </ScreenContainer>
    );
  }

  async function decide() {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await reviewApi.decideAppeal(appealId, outcome, reason.trim(), token);
      setSaved(true);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      {appeal.complaint_id ? <CopyText value={appeal.complaint_id} label={common[lang].caseId} /> : null}
      <Text variant="headlineSmall">{t.appeal}</Text>
      <Text style={styles.muted}>{dateTime(appeal.submitted_at, lang)}</Text>

      <ErrorBanner message={error} />

      <Text style={styles.heading}>{t.statement}</Text>
      <Text style={styles.body}>{appeal.statement}</Text>

      {appeal.finding_reason ? (
        <>
          <Text style={styles.heading}>{t.originalFinding}</Text>
          <Text style={styles.body}>{appeal.finding_reason}</Text>
        </>
      ) : null}

      {appeal.status === 'pending' ? (
        <View style={styles.form}>
          <Text style={styles.heading}>{t.outcome}</Text>
          <ChoiceChips
            value={outcome}
            onChange={setOutcome}
            options={[
              { value: 'upheld', label: t.uphold },
              { value: 'overturned', label: t.overturn },
            ]}
          />
          <TextField label={t.appealReason} value={reason} onChangeText={setReason} multiline />
          <Text style={styles.muted}>{t.appealHint}</Text>
          <Button mode="contained" onPress={decide} loading={busy} disabled={busy || reason.trim().length < 20}>
            {t.decideAppeal}
          </Button>
          {saved ? <Text style={styles.success}>{t.appealSaved}</Text> : null}
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.heading}>{t.status}</Text>
          <Text style={styles.body}>{statusLabel(appeal.status, lang)}</Text>
          {appeal.decision_reason ? <Text style={styles.body}>{appeal.decision_reason}</Text> : null}
        </View>
      )}

      {appeal.case_id ? (
        <Button
          mode="outlined"
          onPress={() => router.push({ pathname: '/staff/reviewer-case/[caseId]', params: { caseId: appeal.case_id! } })}
        >
          {t.reviewCase}
        </Button>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted, fontSize: 12, marginBottom: 8 },
  heading: { fontWeight: '700', marginTop: 10 },
  body: { fontSize: 14, color: colors.text, marginTop: 2 },
  form: { marginTop: 16, gap: 8 },
  success: { color: colors.success, fontSize: 13 },
});
