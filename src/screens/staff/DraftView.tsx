import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import type { StaffDraft } from '@/api/types';
import CopyButton from '@/components/CopyButton';
import DownloadButton from '@/components/DownloadButton';
import Section from '@/components/Section';
import { useLanguage } from '@/context/LanguageContext';
import { common } from '@/i18n/common';
import { draftsText } from '@/i18n/drafts.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

/** The newest complaint draft, read only: staff cannot change or approve it. */
export default function DraftView({ draft, download }: { draft: StaffDraft; download: () => Promise<boolean> }) {
  const { lang } = useLanguage();
  const t = draftsText[lang];
  const text = lang === 'bn' ? draft.text_bn : draft.text_en;
  return (
    <Section title={t.draft} icon="file-document-outline">
      <View style={styles.body}>
        <Text style={draft.approved_at ? styles.approved : styles.muted}>
          {draft.approved_at ? `${t.approvedAt}: ${dateTime(draft.approved_at, lang)}` : t.waiting}
        </Text>
        {draft.state === 'needs_phone' ? <Text style={styles.muted}>{t.needs_phoneNote}</Text> : null}
        <Text selectable>{text}</Text>
        <CopyButton value={text} />
        <DownloadButton label={common[lang].draftPdf} download={download} />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10 },
  muted: { color: colors.textMuted },
  approved: { color: colors.success, fontWeight: '700' },
});
