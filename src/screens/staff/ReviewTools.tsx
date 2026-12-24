import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Switch, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { adminApi, reviewApi } from '@/api';
import type { CaseFlag, InfoRequest, RelatedCases, ReviewCaseDetail } from '@/api/types';
import ChoiceChips from '@/components/ChoiceChips';
import ConfirmDialog from '@/components/ConfirmDialog';
import ErrorBanner from '@/components/ErrorBanner';
import QueueRow from '@/components/QueueRow';
import Section from '@/components/Section';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { featureText, FLAG_KINDS, flagLabel, type FlagKind } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

type Props = { detail: ReviewCaseDetail; token: string; isAdmin: boolean; onChanged: () => Promise<void> };

/** Questions to the reporter, internal flags, linked cases and the administrator's legal hold. */
export default function ReviewTools({ detail, token, isAdmin, onChanged }: Props) {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = featureText[lang];
  const caseId = detail.id;
  const { busy, error, run } = useAction();
  const [questions, setQuestions] = useState<InfoRequest[]>([]);
  const [flags, setFlags] = useState<CaseFlag[]>([]);
  const [related, setRelated] = useState<RelatedCases | null>(null);
  const [question, setQuestion] = useState('');
  const [flagKind, setFlagKind] = useState<FlagKind>('suspected_misuse');
  const [flagReason, setFlagReason] = useState('');
  const [mainCase, setMainCase] = useState('');
  const [mergeReason, setMergeReason] = useState('');
  const [confirmingMerge, setConfirmingMerge] = useState(false);

  const load = useCallback(async () => {
    const [q, f, r] = await Promise.all([
      reviewApi.infoRequests(caseId, token),
      reviewApi.flags(caseId, token),
      reviewApi.related(caseId, token),
    ]);
    setQuestions(q.items);
    setFlags(f.items);
    setRelated(r);
  }, [caseId, token]);

  useEffect(() => {
     
    run(load);
  }, [load, run]);

  const mergeable = ['Submitted', 'Reviewed', 'Draft ready'].includes(detail.status);

  return (
    <>
      <ErrorBanner message={error} />

      <Section title={t.askReporter} icon="help-circle-outline">
        {questions.map((item) => (
          <View key={item.id}>
            <Text>{item.question}</Text>
            <Text style={styles.muted}>
              {item.answered_at ? `${t.answered}: ${dateTime(item.answered_at, lang)}` : t.waiting}
            </Text>
          </View>
        ))}
        <TextField label={t.question} value={question} onChangeText={setQuestion} multiline maxLength={1000} />
        <Button
          mode="outlined"
          loading={busy}
          disabled={busy || question.trim().length < 5}
          onPress={() =>
            run(async () => {
              await reviewApi.requestInfo(caseId, question.trim(), token);
              setQuestion('');
              await Promise.all([load(), onChanged()]);
            })
          }
        >
          {t.ask}
        </Button>
      </Section>

      <Section title={t.related} icon="link-variant">
        {related?.merged_into ? <Text>{`${t.mergedInto}: ${related.merged_into}`}</Text> : null}
        <Text style={styles.muted}>{related?.items.length ? t.relatedNote : t.relatedNone}</Text>
        {related?.items.map((item) => (
          <QueueRow
            key={item.id}
            title={item.title}
            caption={item.complaint_id}
            severity={item.severity}
            status={item.status}
            onPress={() => router.push({ pathname: '/staff/reviewer-case/[caseId]', params: { caseId: item.id } })}
          />
        ))}
        {mergeable ? (
          <>
            <Text variant="titleSmall">{t.mergeTitle}</Text>
            <TextField label={t.mergeId} value={mainCase} onChangeText={setMainCase} autoCapitalize="characters" />
            <TextField
              label={staffText[lang].reason}
              value={mergeReason}
              onChangeText={setMergeReason}
              maxLength={300}
            />
            <Button
              mode="outlined"
              textColor={colors.critical}
              disabled={busy || mainCase.trim().length < 5 || mergeReason.trim().length < 5}
              onPress={() => setConfirmingMerge(true)}
            >
              {t.merge}
            </Button>
          </>
        ) : null}
      </Section>

      <Section title={t.flags} icon="flag-outline">
        <Text style={styles.muted}>{t.flagsNote}</Text>
        {flags.map((item) => (
          <View key={item.id}>
            <Text style={styles.strong}>{flagLabel(item.kind, lang)}</Text>
            <Text>{item.reason}</Text>
            <Text style={styles.muted}>{dateTime(item.at, lang)}</Text>
          </View>
        ))}
        <ChoiceChips
          value={flagKind}
          onChange={setFlagKind}
          options={FLAG_KINDS.map((value) => ({ value, label: flagLabel(value, lang) }))}
        />
        <TextField label={t.flagReason} value={flagReason} onChangeText={setFlagReason} maxLength={500} />
        <Button
          mode="outlined"
          loading={busy}
          disabled={busy || flagReason.trim().length < 10}
          onPress={() =>
            run(async () => {
              await reviewApi.addFlag(caseId, flagKind, flagReason.trim(), token);
              setFlagReason('');
              await load();
            })
          }
        >
          {t.addFlag}
        </Button>
        {isAdmin ? (
          <>
            <View style={styles.row}>
              <Text variant="titleSmall" style={styles.flex}>
                {t.legalHold}
              </Text>
              <Switch
                value={detail.legal_hold}
                disabled={busy}
                accessibilityLabel={t.legalHold}
                onValueChange={(value) => {
                  void run(async () => {
                    await adminApi.setLegalHold(caseId, value, token);
                    await onChanged();
                  });
                }}
              />
            </View>
            <Text style={styles.muted}>{t.legalHoldNote}</Text>
          </>
        ) : null}
      </Section>

      <ConfirmDialog
        visible={confirmingMerge}
        title={t.mergeTitle}
        body={t.mergeConfirm}
        confirmLabel={t.merge}
        onConfirm={() =>
          run(async () => {
            await reviewApi.merge(caseId, mainCase.trim(), mergeReason.trim(), token);
            await Promise.all([load(), onChanged()]);
          })
        }
        onDismiss={() => setConfirmingMerge(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted, fontSize: 12 },
  strong: { fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  flex: { flex: 1 },
});
