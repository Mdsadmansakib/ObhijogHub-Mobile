import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { policeApi } from '@/api';
import DistrictField from '@/components/DistrictField';
import DownloadButton from '@/components/DownloadButton';
import Section from '@/components/Section';
import SwitchRow from '@/components/SwitchRow';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { districtLabel } from '@/i18n/districts';
import { featureText } from '@/i18n/features.locale';
import { colors } from '@/theme/colors';

type Props = { caseId: string; district: string | null; reference: string | null; token: string };

/** Makes the General Diary application an officer can print and take to a thana. */
export default function GdForm({ caseId, district: reported, reference, token }: Props) {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const [thana, setThana] = useState('');
  const [district, setDistrict] = useState(reported ?? '');
  const [number, setNumber] = useState(reference ?? '');
  const [identity, setIdentity] = useState(false);

  return (
    <Section title={t.gdTitle} icon="file-sign">
      <Text style={styles.muted}>{t.gdNote}</Text>
      <TextField label={t.gdThana} value={thana} onChangeText={setThana} maxLength={80} />
      <DistrictField value={district} onChange={setDistrict} label={t.gdDistrict} />
      <TextField label={t.gdNumber} value={number} onChangeText={setNumber} maxLength={40} />
      <SwitchRow label={t.gdIdentity} note={t.gdIdentityNote} value={identity} onChange={setIdentity} />
      <DownloadButton
        label={t.gdDownload}
        disabled={thana.trim().length < 2 || !district}
        download={() =>
          policeApi.gdApplication(
            caseId,
            {
              thana: thana.trim(),
              district: districtLabel(district, 'bn'),
              include_identity: identity,
              gd_number: number.trim() || undefined,
            },
            token,
          )
        }
      />
    </Section>
  );
}

const styles = StyleSheet.create({ muted: { color: colors.textMuted, fontSize: 12 } });
