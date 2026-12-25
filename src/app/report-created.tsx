import React, { useState } from 'react';
import { Alert, BackHandler, StyleSheet } from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { caseActions } from '@/api';
import CopyField from '@/components/CopyField';
import DownloadButton from '@/components/DownloadButton';
import ScreenContainer from '@/components/ScreenContainer';
import { useLanguage } from '@/context/LanguageContext';
import { common } from '@/i18n/common';
import { reportText } from '@/i18n/report.locale';
import { vaultText } from '@/i18n/vault.locale';
import { getOpenCase } from '@/storage/openCase';
import { colors } from '@/theme/colors';

export default function ReportCreatedScreen() {
  const router = useRouter();
  const { files } = useLocalSearchParams<{ files?: string }>();
  const [created] = useState(getOpenCase);
  const { lang } = useLanguage();
  const t = reportText[lang];
  const [saved, setSaved] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (saved) return false;
        Alert.alert(t.passWarning);
        return true;
      });
      return () => subscription.remove();
    }, [saved, t.passWarning]),
  );

  if (!created) return <Redirect href="/track" />;
  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.createdTitle}</Text>

      <CopyField label={t.caseIdLabel} value={created.complaint_id} />
      <CopyField label={t.passphraseLabel} value={created.passphrase} />

      <DownloadButton mode="contained" label={common[lang].accessPdf} download={() => caseActions.accessCard(created)} />
      <Text style={styles.note}>{common[lang].accessPdfNote}</Text>

      <Text style={styles.warning}>{t.passWarning}</Text>
      {files === 'failed' ? <Text style={styles.warning}>{vaultText[lang].notMoved}</Text> : null}

      <Checkbox.Item label={t.savedPass} status={saved ? 'checked' : 'unchecked'} onPress={() => setSaved(!saved)} />

      <Button mode="contained" disabled={!saved} onPress={() => router.replace('/track')} style={styles.submit}>
        {t.trackNow}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  note: { color: colors.textMuted, fontSize: 13 },
  warning: { color: colors.warning, backgroundColor: colors.warningLight, padding: 10, borderRadius: 12 },
  submit: { marginTop: 8 },
});
