import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Switch, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { caseActions } from '@/api';
import type { NextSteps } from '@/api/types';
import ErrorBanner from '@/components/ErrorBanner';
import LinkText from '@/components/LinkText';
import Steps from '@/components/Steps';
import { useLanguage } from '@/context/LanguageContext';
import { common } from '@/i18n/common';
import { featureText } from '@/i18n/features.locale';
import { colors, radius } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';
import type { SectionProps } from './types';

export default function NextStepsSection({ credentials, onReply }: SectionProps & { onReply: () => void }) {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = featureText[lang];
  const [data, setData] = useState<NextSteps | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await caseActions.nextSteps(credentials));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function setTraining(granted: boolean) {
    setBusy(true);
    setError('');
    try {
      const result = await caseActions.trainingConsent(credentials, granted);
      setData((current) => current && { ...current, training_consent: result.training_consent });
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return error ? (
      <>
        <ErrorBanner message={error} />
        <Button mode="outlined" onPress={load}>
          {common[lang].retry}
        </Button>
      </>
    ) : (
      <Text style={styles.muted}>{common[lang].loading}</Text>
    );
  }

  return (
    <View style={styles.container}>
      <ErrorBanner message={error} />
      {data.self_harm_support ? <Text style={styles.urgent}>{data.self_harm_support[lang]}</Text> : null}
      {data.raised_automatically ? <Text style={styles.question}>{t.raisedAutomatically}</Text> : null}
      {data.merged ? <Text>{t.mergedNote}</Text> : null}

      {data.questions.length ? (
        <View style={styles.question}>
          <Text variant="titleSmall">{t.questions}</Text>
          {data.questions.map((item) => (
            <Text key={item.id}>{item.question}</Text>
          ))}
          <Button mode="contained" onPress={onReply}>
            {t.reply}
          </Button>
        </View>
      ) : null}

      {data.safety_plan.length ? (
        <>
          <Text variant="titleSmall">{t.safetyPlan}</Text>
          <Steps items={data.safety_plan.map((step) => step[lang])} />
        </>
      ) : null}

      {data.tip ? <Text>{data.tip[lang]}</Text> : null}

      {data.channels.length ? (
        <>
          <Text variant="titleSmall">{t.whereToGo}</Text>
          {data.channels.map((channel) => (
            <View key={channel.code} style={styles.channel}>
              <Text style={styles.name}>{lang === 'bn' ? channel.name_bn : channel.name_en}</Text>
              {channel.phone ? (
                <Button
                  mode="contained-tonal"
                  icon="phone"
                  onPress={() => Linking.openURL(`tel:${channel.phone}`)}
                >
                  {channel.phone}
                </Button>
              ) : null}
              {channel.url ? <LinkText url={channel.url} /> : null}
            </View>
          ))}
        </>
      ) : null}

      {data.platform_guide ? (
        <>
          <Text variant="titleSmall">{t.reportOn(data.platform_guide.name)}</Text>
          <Steps items={data.platform_guide.steps.map((step) => step[lang])} />
          <LinkText url={data.platform_guide.url} label={t.openHelpPage} />
        </>
      ) : null}
      <Button mode="outlined" onPress={() => router.push('/help-guides')}>
        {t.moreGuides}
      </Button>

      <View style={styles.row}>
        <Text variant="titleSmall" style={styles.flex}>
          {t.trainingConsent}
        </Text>
        <Switch
          value={data.training_consent}
          onValueChange={setTraining}
          disabled={busy}
          accessibilityLabel={t.trainingConsent}
        />
      </View>
      <Text style={styles.muted}>{t.trainingNote}</Text>
      <Text style={styles.muted}>{data.disclaimer[lang]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  channel: { gap: 4 },
  name: { fontWeight: '600' },
  muted: { color: colors.textMuted, fontSize: 12 },
  urgent: { color: colors.critical, backgroundColor: colors.criticalLight, padding: 12, borderRadius: radius.control },
  question: { backgroundColor: colors.warningLight, borderRadius: radius.control, padding: 12, gap: 8 },
});
