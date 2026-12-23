import React, { useState } from 'react';
import { Alert, BackHandler, StyleSheet } from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import CopyField from '@/components/CopyField';
import ScreenContainer from '@/components/ScreenContainer';
import { useLanguage } from '@/context/LanguageContext';
import { reportText } from '@/i18n/report.locale';
import { colors } from '@/theme/colors';

export default function ReportCreatedScreen() {
  const router = useRouter();
  const { complaint_id, passphrase } = useLocalSearchParams<{ complaint_id: string; passphrase: string }>();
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

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.createdTitle}</Text>

      <CopyField label={t.caseIdLabel} value={complaint_id} />
      <CopyField label={t.passphraseLabel} value={passphrase} />

      <Text style={styles.warning}>{t.passWarning}</Text>

      <Checkbox.Item label={t.savedPass} status={saved ? 'checked' : 'unchecked'} onPress={() => setSaved(!saved)} />

      <Button mode="contained" disabled={!saved} onPress={() => router.replace('/track')} style={styles.submit}>
        {t.trackNow}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  warning: { color: colors.warning, backgroundColor: colors.warningLight, padding: 10, borderRadius: 12 },
  submit: { marginTop: 8 },
});
