import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, List, Text } from 'react-native-paper';
import { Redirect } from 'expo-router';
import CopyText from '@/components/CopyText';
import DownloadButton from '@/components/DownloadButton';
import ScreenContainer from '@/components/ScreenContainer';
import LoadingView from '@/components/LoadingView';
import Section from '@/components/Section';
import ErrorBanner from '@/components/ErrorBanner';
import { SeverityChip, StatusPill } from '@/components/StatusChip';
import { caseActions } from '@/api';
import type { CaseOut, Credentials } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { common } from '@/i18n/common';
import { caseText } from '@/i18n/caseWorkspace.locale';
import { trackText } from '@/i18n/track.locale';
import { serverText } from '@/i18n/serverText';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';
import MessagesSection from '@/screens/track/sections/MessagesSection';
import EvidenceSection from '@/screens/track/sections/EvidenceSection';
import DraftSection from '@/screens/track/sections/DraftSection';
import ConsentSection from '@/screens/track/sections/ConsentSection';
import NextStepsSection from '@/screens/track/sections/NextStepsSection';
import CaseFacts from '@/components/CaseFacts';
import { getOpenCase } from '@/storage/openCase';
import { featureText } from '@/i18n/features.locale';
import WitnessesSection from '@/screens/track/sections/WitnessesSection';
import IdentitySection from '@/screens/track/sections/IdentitySection';
import ActionsSection from '@/screens/track/sections/ActionsSection';
import NotificationsSection from '@/screens/track/sections/NotificationsSection';

export default function CaseDetailScreen() {
  // Stable identity: the sections refetch (and drop unsaved edits) whenever this object changes.
  const [credentials] = useState(getOpenCase);
  return credentials ? <CaseDetail credentials={credentials} /> : <Redirect href="/track" />;
}

function CaseDetail({ credentials }: { credentials: Credentials }) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const tt = trackText[lang];
  const [data, setData] = useState<CaseOut | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>('next');

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await caseActions.track(credentials));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  if (!data && !error) return <LoadingView />;
  if (!data) {
    return (
      <ScreenContainer>
        <ErrorBanner message={error} />
        <Button mode="outlined" onPress={load}>
          {common[lang].retry}
        </Button>
      </ScreenContainer>
    );
  }

  const sectionProps = { credentials, caseData: data, onCaseChanged: load };

  return (
    <ScreenContainer>
      <CopyText value={data.complaint_id} label={common[lang].caseId} />
      <Text variant="headlineSmall">{data.title}</Text>
      <View style={styles.chipsRow}>
        <SeverityChip severity={data.severity} />
        <StatusPill status={data.status} />
        <Text style={styles.meta}>{`${tt.privacy}: ${data.privacy_level}`}</Text>
      </View>
      <Text variant="bodyMedium" style={styles.description}>
        {data.description}
      </Text>
      <CaseFacts data={data} />
      <ErrorBanner message={error} />

      <Section
        title={featureText[lang].nextSteps}
        icon="compass-outline"
        expanded={expanded === 'next'}
        onPress={() => setExpanded(expanded === 'next' ? null : 'next')}
      >
        <NextStepsSection {...sectionProps} onReply={() => setExpanded('messages')} />
      </Section>

      <Section
        title={tt.timeline}
        icon="timeline-clock-outline"
        expanded={expanded === 'timeline'}
        onPress={() => setExpanded(expanded === 'timeline' ? null : 'timeline')}
      >
        {data.events.map((event, index) => (
          <List.Item
            key={`${event.at}-${index}`}
            title={statusLabel(event.status, lang)}
            description={`${dateTime(event.at, lang)}${event.reason ? ` \u2014 ${serverText(event.reason, lang)}` : ''}`}
            titleNumberOfLines={2}
            descriptionNumberOfLines={6}
            style={styles.event}
          />
        ))}
        <DownloadButton label={common[lang].progressPdf} download={() => caseActions.progressPdf(credentials)} />
      </Section>

      <Section
        title={t.messages}
        icon="message-text-outline"
        expanded={expanded === 'messages'}
        onPress={() => setExpanded(expanded === 'messages' ? null : 'messages')}
      >
        <MessagesSection {...sectionProps} />
      </Section>

      <Section
        title={lang === 'bn' ? 'বিজ্ঞপ্তি' : 'Notifications'}
        icon="bell-outline"
        expanded={expanded === 'notifications'}
        onPress={() => setExpanded(expanded === 'notifications' ? null : 'notifications')}
      >
        <NotificationsSection {...sectionProps} />
      </Section>

      <Section
        title={t.evidence}
        icon="paperclip"
        expanded={expanded === 'evidence'}
        onPress={() => setExpanded(expanded === 'evidence' ? null : 'evidence')}
      >
        <EvidenceSection {...sectionProps} />
      </Section>

      <Section
        title={t.draft}
        icon="file-document-outline"
        expanded={expanded === 'draft'}
        onPress={() => setExpanded(expanded === 'draft' ? null : 'draft')}
      >
        <DraftSection {...sectionProps} />
      </Section>

      <Section
        title={t.witnesses}
        icon="account-eye-outline"
        expanded={expanded === 'witnesses'}
        onPress={() => setExpanded(expanded === 'witnesses' ? null : 'witnesses')}
      >
        <WitnessesSection {...sectionProps} />
      </Section>

      <Section
        title={t.consent}
        icon="handshake-outline"
        expanded={expanded === 'consent'}
        onPress={() => setExpanded(expanded === 'consent' ? null : 'consent')}
      >
        <ConsentSection {...sectionProps} />
      </Section>

      {data.privacy_level < 3 ? (
        <Section
          title={t.identity}
          icon="shield-account-outline"
          expanded={expanded === 'identity'}
          onPress={() => setExpanded(expanded === 'identity' ? null : 'identity')}
        >
          <IdentitySection {...sectionProps} />
        </Section>
      ) : null}

      <Section
        title={t.actions}
        icon="dots-horizontal-circle-outline"
        expanded={expanded === 'actions'}
        onPress={() => setExpanded(expanded === 'actions' ? null : 'actions')}
      >
        <ActionsSection {...sectionProps} />
      </Section>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  chipsRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginVertical: 6, flexWrap: 'wrap' },
  event: { paddingVertical: 2, paddingRight: 0 },
  meta: { fontSize: 12, color: colors.textMuted },
  description: { color: colors.text, marginBottom: 4 },
});
