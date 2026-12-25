import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import CopyText from '@/components/CopyText';
import LinkText from '@/components/LinkText';
import { useLanguage } from '@/context/LanguageContext';
import { useCategories } from '@/hooks/useCategories';
import { districtLabel } from '@/i18n/districts';
import { featureText, platformLabel } from '@/i18n/features.locale';
import type { Platform, ReporterRole } from '@/api/types';
import { colors } from '@/theme/colors';

type Props = {
  data: {
    abuse_type?: string | null;
    platform: Platform | null;
    incident_url: string | null;
    abuser_profile_url: string | null;
    district: string | null;
    reporter_role?: ReporterRole;
    institution_name?: string | null;
  };
  /** Staff see links as text to copy, so one tap cannot tell an abuser that someone is looking. */
  plainLinks?: boolean;
};

/** Optional details given with a report. Renders nothing when none were given. */
export default function CaseFacts({ data, plainLinks }: Props) {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const { label } = useCategories();
  const tags = [
    data.abuse_type ? label(data.abuse_type) : '',
    data.platform ? platformLabel(data.platform, lang) : '',
    data.district ? districtLabel(data.district, lang) : '',
    data.reporter_role === 'guardian' ? t.reportedByGuardian : '',
    data.reporter_role === 'institution' ? `${t.reportedByInstitution}: ${data.institution_name ?? ''}` : '',
  ].filter(Boolean);
  const links = [
    [t.postLink, data.incident_url],
    [t.abuserLink, data.abuser_profile_url],
  ].filter((entry): entry is [string, string] => !!entry[1]);
  if (!tags.length && !links.length) return null;

  return (
    <View style={styles.container}>
      {tags.length ? <Text style={styles.muted}>{tags.join(' \u00b7 ')}</Text> : null}
      {links.map(([name, url]) => (
        <View key={name}>
          <Text style={styles.muted}>{name}</Text>
          {plainLinks ? <CopyText value={url} label={name} /> : <LinkText url={url} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  muted: { color: colors.textMuted, fontSize: 13 },
});
