import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { adminApi } from '@/api';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function AdminResponseTargetsScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';
  const [items, setItems] = useState<{ severity: string; minutes: number | null }[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepResult, setSweepResult] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await adminApi.reviewResponseTargets(token);
      setItems(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [token, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function checkOverdue() {
    setSweepBusy(true);
    setError('');
    setSweepResult('');
    try {
      const result = (await adminApi.runEscalationSweep(token)) as { newly_escalated?: number };
      setSweepResult(t.escalationResult(result.newly_escalated ?? 0));
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setSweepBusy(false);
    }
  }

  function minutesFor(severity: string) {
    return Number(draft[severity] ?? items.find((item) => item.severity === severity)?.minutes ?? 0);
  }

  async function save(severity: string) {
    const minutes = minutesFor(severity);
    if (!minutes || minutes < 15 || reason.trim().length < 10) return;
    setBusy(severity);
    setError('');
    try {
      await adminApi.updateReviewResponseTarget(severity, minutes, reason.trim(), token);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScreenContainer>
      <Text style={styles.muted}>{t.responseNote}</Text>
      <ErrorBanner message={error} />
      {items.map((item) => (
        <View key={item.severity} style={styles.row}>
          <Text style={styles.severity}>{statusLabel(item.severity, lang)}</Text>
          <TextField
            style={styles.input}
            label={t.responseMinutes}
            placeholder={item.minutes ? String(item.minutes) : '—'}
            value={draft[item.severity] ?? (item.minutes ? String(item.minutes) : '')}
            onChangeText={(value) => setDraft((current) => ({ ...current, [item.severity]: value }))}
            keyboardType="number-pad"
          />
          <Button
            compact
            mode="outlined"
            loading={busy === item.severity}
            disabled={busy !== null || !(minutesFor(item.severity) >= 15) || reason.trim().length < 10}
            onPress={() => save(item.severity)}
          >
            {t.save}
          </Button>
        </View>
      ))}
      <TextField label={t.reason} value={reason} onChangeText={setReason} style={styles.reasonInput} />
      <Text style={styles.muted}>{t.targetHint}</Text>

      <Button mode="contained" style={styles.sweepButton} onPress={checkOverdue} loading={sweepBusy} disabled={sweepBusy}>
        {t.checkOverdue}
      </Button>
      {sweepResult ? <Text style={styles.success}>{sweepResult}</Text> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  severity: { width: 86, color: colors.text },
  input: { flex: 1 },
  reasonInput: { marginTop: 12 },
  muted: { fontSize: 13, color: colors.textMuted },
  sweepButton: { marginTop: 20 },
  success: { color: colors.success, fontSize: 13, marginTop: 8 },
});
