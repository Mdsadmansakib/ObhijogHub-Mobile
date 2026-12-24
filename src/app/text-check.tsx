import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { publicApi } from '@/api';
import type { TextCheck } from '@/api/types';
import ChoiceChips from '@/components/ChoiceChips';
import EmergencyBanner from '@/components/EmergencyBanner';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useCategories } from '@/hooks/useCategories';
import { useModules } from '@/hooks/useModules';
import { useStartReport } from '@/hooks/useStartReport';
import { featureText } from '@/i18n/features.locale';
import { homeText } from '@/i18n/home.locale';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

export default function TextCheckScreen() {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const { label } = useCategories();
  const startReport = useStartReport();
  const [text, setText] = useState('');
  const [result, setResult] = useState<TextCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const modules = useModules();
  const [mode, setMode] = useState<'received' | 'sending'>('received');
  const sending = mode === 'sending' && !!modules.think_again;

  async function check() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await publicApi.checkText(text.trim()));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      {modules.think_again ? (
        <ChoiceChips
          value={mode}
          onChange={(value) => {
            setMode(value);
            setResult(null);
          }}
          options={[
            { value: 'received', label: t.received },
            { value: 'sending', label: t.sending },
          ]}
        />
      ) : null}
      <Text>{sending ? t.sendIntro : t.textIntro}</Text>
      <Text style={styles.muted}>{t.textPrivacy}</Text>
      <TextField
        label={t.textLabel}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setResult(null);
        }}
        multiline
        numberOfLines={5}
        maxLength={5000}
      />
      <Button mode="contained" onPress={check} loading={busy} disabled={busy || text.trim().length < 3}>
        {t.textRun}
      </Button>
      <ErrorBanner message={error} />

      {result?.self_harm_support ? (
        <>
          <Text style={styles.urgent}>{result.self_harm_support[lang]}</Text>
          <EmergencyBanner />
        </>
      ) : null}

      {result ? (
        <Panel>
          {sending && result.suggestions.length ? (
            <>
              <Text variant="titleMedium">{t.thinkTitle}</Text>
              <Text>{t.thinkBody}</Text>
            </>
          ) : null}
          {result.suggestions.length ? (
            <>
              <Text variant="titleMedium">{t.textFound}</Text>
              {result.suggestions.map((item) => (
                <Text key={item.label}>{label(item.label)}</Text>
              ))}
            </>
          ) : (
            <Text>{sending ? t.sendClear : t.textNone}</Text>
          )}
          {result.personal_data.length ? (
            <Text>{`${t.personalData}: ${result.personal_data.map((kind) => t[kind]).join(', ')}`}</Text>
          ) : null}
          <Text style={styles.muted}>{t.textLimit}</Text>
          {sending ? (
            <Button mode="outlined" onPress={() => { setText(''); setResult(null); }}>
              {t.rewrite}
            </Button>
          ) : (
            <Button mode="outlined" onPress={startReport}>
              {homeText[lang].reportCta}
            </Button>
          )}
        </Panel>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted, fontSize: 13 },
  urgent: { color: colors.critical, backgroundColor: colors.criticalLight, padding: 12, borderRadius: 12 },
});
