import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import CopyText from '@/components/CopyText';
import { common } from '@/i18n/common';
import { adminApi } from '@/api';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import { SeverityChip } from '@/components/StatusChip';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useAction } from '@/hooks/useAction';
import { count, featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

type Escalation = Awaited<ReturnType<typeof adminApi.unitEscalations>>['items'][number];

export default function AdminAutomationScreen() {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const s = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';
  const { busy, error, run } = useAction();
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [days, setDays] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    const [unitTargets, open, retention] = await Promise.all([
      adminApi.unitTargets(token),
      adminApi.unitEscalations(token),
      adminApi.retention(token),
    ]);
    setTargets(Object.fromEntries(unitTargets.items.map((item) => [item.severity, item.minutes?.toString() ?? ''])));
    setEscalations(open.items);
    setDays(retention.archive_after_days.toString());
  }, [token]);

  useEffect(() => {
     
    run(load);
  }, [load, run]);

  const within = (value: string, low: number, high: number) =>
    /^\d+$/.test(value) && Number(value) >= low && Number(value) <= high;

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {notice ? <Text style={styles.success}>{notice}</Text> : null}

      <Panel>
        <Text variant="titleMedium">{t.unitTargets}</Text>
        <Text style={styles.muted}>{t.unitTargetsNote}</Text>
        {Object.entries(targets).map(([severity, minutes]) => (
          <View key={severity} style={styles.row}>
            <TextField
              dense
              style={styles.flex}
              label={`${statusLabel(severity, lang)} (${s.responseMinutes})`}
              value={minutes}
              keyboardType="number-pad"
              onChangeText={(value) => setTargets((current) => ({ ...current, [severity]: value }))}
            />
            <Button
              compact
              mode="outlined"
              disabled={busy || !within(minutes, 15, 10080)}
              accessibilityLabel={`${s.save}: ${statusLabel(severity, lang)}`}
              onPress={() => run(() => adminApi.updateUnitTarget(severity, Number(minutes), token))}
            >
              {s.save}
            </Button>
          </View>
        ))}
      </Panel>

      <Panel>
        <Text variant="titleMedium">{t.unitEscalations}</Text>
        {escalations.length === 0 ? <Text style={styles.muted}>{t.noEscalations}</Text> : null}
        {escalations.map((item) => (
          <View key={item.id} style={styles.item}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <CopyText value={item.complaint_id} label={common[lang].caseId} />
              </View>
              <SeverityChip severity={item.severity} />
            </View>
            <Text style={styles.alert}>{item.level === 2 ? t.escalatedDistrict : t.escalatedSupervisor}</Text>
            <Text style={styles.muted}>{dateTime(item.escalated_at, lang)}</Text>
          </View>
        ))}
        <Button
          mode="outlined"
          disabled={busy}
          onPress={() =>
            run(async () => {
              const result = await adminApi.runUnitEscalations(token);
              setNotice(t.escalated(count(result.newly_escalated, lang)));
              await load();
            })
          }
        >
          {t.runNow}
        </Button>
      </Panel>

      <Panel>
        <Text variant="titleMedium">{t.retention}</Text>
        <Text style={styles.muted}>{t.retentionNote}</Text>
        <View style={styles.row}>
          <TextField
            dense
            style={styles.flex}
            label={t.retentionDays}
            value={days}
            onChangeText={setDays}
            keyboardType="number-pad"
          />
          <Button
            compact
            mode="outlined"
            disabled={busy || !within(days, 30, 3650)}
            accessibilityLabel={`${s.save}: ${t.retention}`}
            onPress={() => run(() => adminApi.updateRetention(Number(days), token))}
          >
            {s.save}
          </Button>
        </View>
        <Button
          mode="outlined"
          disabled={busy}
          onPress={() =>
            run(async () => {
              const result = await adminApi.runRetention(token);
              setNotice(t.archived(count(result.archived, lang)));
            })
          }
        >
          {t.runNow}
        </Button>
      </Panel>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  item: { gap: 2, paddingVertical: 4 },
  muted: { color: colors.textMuted, fontSize: 12 },
  alert: { color: colors.critical, fontWeight: '700', fontSize: 13 },
  success: { color: colors.success, fontWeight: '700' },
});
