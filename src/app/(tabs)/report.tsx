import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import EmergencyBanner from '@/components/EmergencyBanner';
import LoadingView from '@/components/LoadingView';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import Steps from '@/components/Steps';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useStartReport } from '@/hooks/useStartReport';
import { homeText } from '@/i18n/home.locale';
import { colors } from '@/theme/colors';

/**
 * Landing page for the "Report" tab. It must not redirect on focus: pressing back from the pushed
 * screen refocuses this tab, which would push it straight back again and trap the user.
 */
export default function ReportScreen() {
  const { lang } = useLanguage();
  const t = homeText[lang];
  const { session, loading } = useCitizenAuth();
  const startReport = useStartReport();

  if (loading) return <LoadingView />;

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.reportCta}</Text>
      <Panel>
        <Text variant="titleMedium">{t.howTitle}</Text>
        <Steps items={t.howSteps} />
        <View style={styles.action}>
          <Button mode="contained" onPress={startReport}>
            {session?.onboarding_required ? t.verifyFirst : t.reportCta}
          </Button>
          <Text style={styles.note}>{session ? t.linkedNote : t.noAccountNote}</Text>
        </View>
      </Panel>
      <EmergencyBanner />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  action: { marginTop: 6, gap: 8 },
  note: { color: colors.textMuted, fontSize: 13 },
});
