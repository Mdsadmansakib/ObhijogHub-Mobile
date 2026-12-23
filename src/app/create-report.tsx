import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import Panel from '@/components/Panel';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { citizenApi } from '@/api';
import type { SafetySignal } from '@/api/types';
import { reportText } from '@/i18n/report.locale';
import { safetySignals } from '@/i18n/safetySignals';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

export default function CreateReportScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = reportText[lang];
  const { session } = useCitizenAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targeted, setTargeted] = useState(false);
  const [signals, setSignals] = useState<Set<SafetySignal>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function toggleSignal(value: SafetySignal) {
    setSignals((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  async function submit() {
    setError('');
    if (!session) return;
    if (title.trim().length < 4) {
      setError(t.titleShort);
      return;
    }
    if (description.trim().length < 20) {
      setError(t.descriptionShort);
      return;
    }
    if (!targeted) {
      setError(t.targetedRequired);
      return;
    }
    setBusy(true);
    try {
      const created = await citizenApi.report(
        {
          title: title.trim(),
          description: description.trim(),
          targeted_person: targeted,
          safety_signals: Array.from(signals),
        },
        session.token,
      );
      router.replace({ pathname: '/report-created', params: created });
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.title}</Text>
      <Text style={styles.intro}>{t.intro}</Text>

      <TextField
        label={t.titleLabel}
        value={title}
        onChangeText={setTitle}
        maxLength={180}
        style={styles.input}
      />
      <Text style={styles.hint}>{t.titleHint}</Text>

      <TextField
        label={t.descriptionLabel}
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={6}
        maxLength={5000}
        style={styles.input}
      />
      <Text style={styles.hint}>{t.descriptionHint}</Text>

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.safetyConcerns}
      </Text>
      <Panel style={styles.list}>
        {safetySignals.map(([value, bn, en]) => (
          <Checkbox.Item
            key={value}
            label={lang === 'bn' ? bn : en}
            status={signals.has(value) ? 'checked' : 'unchecked'}
            onPress={() => toggleSignal(value)}
          />
        ))}
      </Panel>
      <Text style={styles.hint}>{t.safetyHint}</Text>

      <Panel style={styles.list}>
        <Checkbox.Item
          label={t.targetedLabel}
          status={targeted ? 'checked' : 'unchecked'}
          onPress={() => setTargeted(!targeted)}
        />
      </Panel>

      <ErrorBanner message={error} />

      <Button mode="contained" onPress={submit} loading={busy} disabled={busy} style={styles.submit}>
        {busy ? t.saving : t.submit}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { color: colors.textMuted, marginBottom: 4 },
  input: { marginTop: 2 },
  hint: { color: colors.textMuted, fontSize: 12 },
  sectionTitle: { marginTop: 10 },
  list: { padding: 0, paddingVertical: 4, gap: 0 },
  submit: { marginTop: 10 },
});
