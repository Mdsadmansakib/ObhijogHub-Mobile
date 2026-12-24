import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import EmergencyBanner from '@/components/EmergencyBanner';
import Panel from '@/components/Panel';
import Steps from '@/components/Steps';
import { useLanguage } from '@/context/LanguageContext';
import { useModules } from '@/hooks/useModules';
import { useStartReport } from '@/hooks/useStartReport';
import { homeText } from '@/i18n/home.locale';
import { captureText } from '@/i18n/capture.locale';
import { common } from '@/i18n/common';
import { featureText } from '@/i18n/features.locale';
import { vaultText } from '@/i18n/vault.locale';
import { colors, radius } from '@/theme/colors';

export default function HomeScreen() {
  const router = useRouter();
  const { lang, toggle } = useLanguage();
  const t = homeText[lang];
  const ui = common[lang];
  const f = featureText[lang];
  const startReport = useStartReport();
  const modules = useModules();

  const levels = [
    { icon: 'incognito', title: t.anonymousTitle, body: t.anonymousBody },
    { icon: 'lock-outline', title: t.confidentialTitle, body: t.confidentialBody },
    { icon: 'shield-check-outline', title: t.verifiedTitle, body: t.verifiedBody },
  ];

  return (
    <ScreenContainer>
      <View style={styles.brandRow}>
        <View style={styles.flex}>
          <Text variant="headlineSmall">{ui.appName}</Text>
          <Text style={styles.muted}>{ui.tagline}</Text>
        </View>
        <Button mode="outlined" compact icon="translate" onPress={toggle}>
          {ui.switchLang}
        </Button>
      </View>

      <View style={styles.hero}>
        <Text variant="headlineMedium" style={styles.heroTitle}>
          {t.heroTitle}
        </Text>
        <Text variant="bodyMedium" style={styles.heroBody}>
          {t.heroBody}
        </Text>
        <Button mode="contained" onPress={startReport} style={styles.heroAction}>
          {t.reportCta}
        </Button>
        <Button mode="outlined" textColor={colors.aqua} style={styles.heroOutline} onPress={() => router.navigate('/track')}>
          {t.trackCta}
        </Button>
      </View>

      <EmergencyBanner />

      <Panel>
        <Text variant="titleMedium">{f.quickHelp}</Text>
        <Button mode="contained-tonal" icon="lifebuoy" onPress={() => router.navigate('/help-guides')}>
          {f.helpGuides}
        </Button>
        <Button mode="contained-tonal" icon="blur" onPress={() => router.navigate('/capture')}>
          {captureText[lang].open}
        </Button>
        {modules.vault ? (
          <Button mode="contained-tonal" icon="safe" onPress={() => router.navigate('/vault')}>
            {vaultText[lang].title}
          </Button>
        ) : null}
        <Button mode="contained-tonal" icon="text-search" onPress={() => router.navigate('/text-check')}>
          {f.textCheck}
        </Button>
      </Panel>

      <Panel>
        <Text variant="titleMedium">{t.levelsTitle}</Text>
        {levels.map((level) => (
          <View key={level.icon} style={styles.level}>
            <View style={styles.levelIcon}>
              <Icon source={level.icon} size={22} color={colors.teal} />
            </View>
            <View style={styles.flex}>
              <Text variant="titleSmall">{level.title}</Text>
              <Text variant="bodyMedium" style={styles.muted}>
                {level.body}
              </Text>
            </View>
          </View>
        ))}
      </Panel>

      <Panel>
        <Text variant="titleMedium">{t.howTitle}</Text>
        <Steps items={t.howSteps} />
      </Panel>

      <Text style={styles.footerNote}>{ui.prototype}</Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  muted: { color: colors.textMuted },
  hero: { backgroundColor: colors.midnight, borderRadius: radius.panel, padding: 20, gap: 10 },
  heroTitle: { color: '#FFFFFF' },
  heroBody: { color: colors.onMidnight },
  heroAction: { marginTop: 8 },
  heroOutline: { borderColor: colors.aqua },
  level: { flexDirection: 'row', gap: 12, paddingTop: 4 },
  levelIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    backgroundColor: colors.tealLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerNote: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 8 },
});
