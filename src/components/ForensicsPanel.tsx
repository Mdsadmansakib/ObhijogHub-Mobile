import React, { useEffect, useState } from 'react';
import { Image, Linking, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import * as Clipboard from 'expo-clipboard';
import { deleteCachedFile } from '@/storage/privateFiles';
import { ApiError } from '@/api/client';
import type { ForensicModelCheck, ForensicReport } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { staffText } from '@/i18n/staff.locale';
import { colors } from '@/theme/colors';

type Props = {
  load: () => Promise<ForensicReport>;
  loadMap: () => Promise<string>;
};

function modelNote(check: ForensicModelCheck, bn: boolean) {
  return (bn ? check.note_bn : check.note_en) || check.status;
}

const riskColor: Record<string, string> = {
  few_signs: colors.success,
  some_signs: colors.warning,
  notable_signs: colors.critical,
  not_checked: colors.textMuted,
};

/** Signs of manipulation with reasons. Never shows a real-or-fake verdict. */
export default function ForensicsPanel({ load, loadMap }: Props) {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const bn = lang === 'bn';
  const [report, setReport] = useState<ForensicReport | null>(null);
  const [mapUri, setMapUri] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showOther, setShowOther] = useState(false);

  useEffect(() => () => { if (mapUri) deleteCachedFile(mapUri); }, [mapUri]);

  async function check() {
    setBusy(true);
    setError('');
    try {
      setReport(await load());
    } catch (cause) {
      setError(cause instanceof ApiError && cause.message ? cause.message : t.forensicsFailed);
    } finally {
      setBusy(false);
    }
  }

  function hideMap() {
    if (mapUri) deleteCachedFile(mapUri);
    setMapUri('');
  }

  async function showMap() {
    setBusy(true);
    setError('');
    try {
      const uri = await loadMap();
      hideMap();
      setMapUri(uri);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.message ? cause.message : t.forensicsFailed);
    } finally {
      setBusy(false);
    }
  }

  async function copySummary(summary: string) {
    await Clipboard.setStringAsync(summary);
    setCopied(true);
  }

  if (!report) {
    return (
      <View style={styles.panel}>
        <Button mode="outlined" onPress={check} loading={busy} disabled={busy}>
          {busy ? t.checking : t.check}
        </Button>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    );
  }

  if (!report.applicable || !report.risk) {
    return (
      <View style={styles.panel}>
        <Text style={styles.muted}>{t.notApplicable}</Text>
      </View>
    );
  }

  const summary = bn ? report.summary_bn : report.summary_en;
  const other = bn ? report.summary_en : report.summary_bn;
  const checks = report.checks || {};
  const search = checks.reverse_search;
  const voiceSteps = checks.voice_guidance;
  const models: [string, ForensicModelCheck | undefined][] = [
    [t.faceSwap, checks.face_swap],
    [t.aiGenerated, checks.ai_generated],
    [t.voiceClone, checks.voice_clone],
  ];

  return (
    <View style={styles.panel}>
      <View style={styles.riskRow}>
        <Text style={[styles.riskLabel, { color: riskColor[report.risk.level] }]}>
          {bn ? report.risk.label_bn : report.risk.label_en}
        </Text>
        {report.risk.level !== 'not_checked' ? (
          <Text style={styles.muted}>
            {t.score} {report.risk.score}/100
          </Text>
        ) : null}
      </View>

      <Text style={styles.heading}>{t.reasons}</Text>
      {report.reasons.map((reason) => (
        <Text key={reason.code} style={styles.listItem}>
          {'\u2022 '}
          {bn ? reason.bn : reason.en}
        </Text>
      ))}

      <Text style={styles.heading}>{t.summary}</Text>
      <Text style={styles.summary}>{summary}</Text>
      <Button mode="text" compact onPress={() => copySummary(summary)}>
        {copied ? t.copied : t.copySummary}
      </Button>
      <Button mode="text" compact onPress={() => setShowOther(!showOther)}>
        {t.otherSummary}
      </Button>
      {showOther ? <Text style={styles.summary}>{other}</Text> : null}

      {models.some(([, check]) => check) ? (
        <>
          <Text style={styles.heading}>{t.models}</Text>
          {models
            .filter(([, check]) => check)
            .map(([name, check]) => (
              <Text key={name} style={styles.listItem}>
                {name}: {modelNote(check!, bn)}
              </Text>
            ))}
        </>
      ) : null}

      {voiceSteps ? (
        <>
          <Text style={styles.heading}>{t.nextSteps}</Text>
          {(bn ? voiceSteps.steps_bn : voiceSteps.steps_en).map((step, index) => (
            <Text key={step} style={styles.listItem}>
              {index + 1}. {step}
            </Text>
          ))}
        </>
      ) : null}

      {search ? (
        <>
          <Text style={styles.heading}>{t.nextSteps}</Text>
          {(bn ? search.steps_bn : search.steps_en).map((step, index) => (
            <Text key={step} style={styles.listItem}>
              {index + 1}. {step}
            </Text>
          ))}
          {search.services.map((service) => (
            <Text key={service.url} style={styles.link} onPress={() => Linking.openURL(service.url)}>
              {service.name}
            </Text>
          ))}
          <Text style={styles.muted}>{bn ? search.note_bn : search.note_en}</Text>
        </>
      ) : null}

      {checks.error_level ? (
        mapUri ? (
          <>
            <Image source={{ uri: mapUri }} style={styles.mapImage} resizeMode="contain" accessibilityLabel={t.map} />
            <Text style={styles.muted}>{t.mapNote}</Text>
            <Button mode="text" compact onPress={hideMap}>
              {t.hideMap}
            </Button>
          </>
        ) : (
          <Button mode="outlined" onPress={showMap} loading={busy} disabled={busy}>
            {t.map}
          </Button>
        )
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.background, borderRadius: 8, padding: 10, gap: 4, marginTop: 6 },
  riskRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  riskLabel: { fontWeight: '700' },
  heading: { fontWeight: '700', marginTop: 8, fontSize: 13 },
  listItem: { fontSize: 13, color: colors.text },
  summary: { fontSize: 13, color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted },
  link: { fontSize: 13, color: colors.primary, textDecorationLine: 'underline' },
  mapImage: { width: '100%', height: 200, borderRadius: 8, backgroundColor: colors.border, marginTop: 4 },
  error: { color: colors.critical, fontSize: 12 },
});
