import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { policeApi } from '@/api';
import type { Message, PoliceCaseDetail } from '@/api/types';
import CopyButton from '@/components/CopyButton';
import CopyText from '@/components/CopyText';
import { common } from '@/i18n/common';
import ChoiceChips from '@/components/ChoiceChips';
import ErrorBanner from '@/components/ErrorBanner';
import Section from '@/components/Section';
import { SeverityChip, StatusPill } from '@/components/StatusChip';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

type Props = { detail: PoliceCaseDetail; token: string; onChanged: () => Promise<void> };

/** Chat, approved draft and history for the assigned officer; reassignment for a supervisor. */
export default function PoliceTools({ detail, token, onChanged }: Props) {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const staff = staffText[lang];
  const { busy, error, run } = useAction();
  const [messages, setMessages] = useState<Message[]>([]);
  const [officers, setOfficers] = useState<{ id: string; email: string }[]>([]);
  const [body, setBody] = useState('');
  const [officerId, setOfficerId] = useState('');
  const [reason, setReason] = useState('');
  const { id, assigned_to_you: mine, can_reassign: canReassign, assigned_staff_id: assignedId } = detail;

  const load = useCallback(async () => {
    const [chat, team] = await Promise.all([
      mine ? policeApi.messages(id, token) : null,
      canReassign ? policeApi.officers(token) : null,
    ]);
    setMessages(chat?.items ?? []);
    setOfficers(team?.items ?? []);
  }, [id, mine, canReassign, token]);

  useEffect(() => {
     
    run(load);
  }, [load, run]);

  const draft = lang === 'bn' ? detail.case?.draft_bn : detail.case?.draft_en;
  const others = officers.filter((officer) => officer.id !== assignedId);

  return (
    <>
      <ErrorBanner message={error} />

      {mine ? (
        <Section title={staff.messages} icon="message-text-outline">
          {messages.map((item) => (
            <View key={item.id}>
              <Text style={styles.muted}>{`${statusLabel(item.sender_role, lang)} \u00b7 ${dateTime(item.at, lang)}`}</Text>
              <Text>{item.body}</Text>
            </View>
          ))}
          <TextField label={staff.messages} value={body} onChangeText={setBody} multiline maxLength={3000} />
          <Button
            mode="outlined"
            loading={busy}
            disabled={busy || !body.trim()}
            onPress={() =>
              run(async () => {
                await policeApi.sendMessage(id, body.trim(), token);
                setBody('');
                await load();
              })
            }
          >
            {staff.send}
          </Button>
        </Section>
      ) : null}

      {draft ? (
        <Section title={t.approvedDraft} icon="file-document-outline">
          <Text selectable>{draft}</Text>
          <CopyButton value={draft} />
        </Section>
      ) : null}

      {detail.case?.same_profile_cases.length ? (
        <Section title={t.sameProfile} icon="account-alert-outline">
          {detail.case.same_profile_cases.map((item) => (
            <View key={item.complaint_id} style={styles.row}>
              <CopyText value={item.complaint_id} label={common[lang].caseId} />
              <SeverityChip severity={item.severity} />
              <StatusPill status={item.status} />
            </View>
          ))}
        </Section>
      ) : null}

      {canReassign && others.length ? (
        <Section title={t.reassign} icon="account-switch-outline">
          <Text style={styles.muted}>{t.reassignNote}</Text>
          <ChoiceChips
            value={officerId}
            onChange={setOfficerId}
            options={others.map((officer) => ({ value: officer.id, label: officer.email }))}
          />
          <TextField label={staff.reason} value={reason} onChangeText={setReason} maxLength={300} />
          <Button
            mode="outlined"
            loading={busy}
            disabled={busy || !officerId || reason.trim().length < 5}
            onPress={() =>
              run(async () => {
                await policeApi.reassign(id, officerId, reason.trim(), token);
                setOfficerId('');
                setReason('');
                await onChanged();
              })
            }
          >
            {t.reassign}
          </Button>
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted, fontSize: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
