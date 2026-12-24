import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Checkbox, Chip, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import EmergencyBanner from '@/components/EmergencyBanner';
import TextField from '@/components/TextField';
import IpCheck from '@/components/IpCheck';
import PasswordCheck from '@/components/PasswordCheck';
import Section from '@/components/Section';
import ErrorBanner from '@/components/ErrorBanner';
import { exposureApi } from '@/api';
import type {
  DomainRegistered,
  ExposureAlertItem,
  ExposureResult,
  MonitoredDomainItem,
  MonitoredEmailItem,
} from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { common } from '@/i18n/common';
import { exposureText } from '@/i18n/exposure.locale';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function ExposureScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = exposureText[lang];
  const { session } = useCitizenAuth();

  // Follow the signed-in address until the user types something else.
  const [typedEmail, setEmail] = useState<string | null>(null);
  const email = typedEmail ?? session?.email ?? '';
  const [confirmed, setConfirmed] = useState(false);
  const [saveResult, setSaveResult] = useState(false);
  const [result, setResult] = useState<ExposureResult | null>(null);

  const [monitoring, setMonitoring] = useState<MonitoredEmailItem[]>([]);
  const [alerts, setAlerts] = useState<ExposureAlertItem[]>([]);
  const [domains, setDomains] = useState<MonitoredDomainItem[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [registeredDomain, setRegisteredDomain] = useState<DomainRegistered | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refreshLists = useCallback(async () => {
    if (!session) return;
    try {
      const [monitoringData, alertsData, domainsData] = await Promise.all([
        exposureApi.listMonitoring(session.token),
        exposureApi.listAlerts(session.token),
        exposureApi.listDomains(session.token),
      ]);
      setMonitoring(monitoringData.items);
      setAlerts(alertsData.items);
      setDomains(domainsData.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [session, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    refreshLists();
  }, [refreshLists]);

  if (!session) {
    return (
      <ScreenContainer>
        <Text variant="headlineSmall">{t.nav}</Text>
        <Text style={styles.intro}>{t.intro}</Text>
        <Button mode="contained" onPress={() => router.navigate({ pathname: '/citizen-auth', params: { intent: 'exposure' } })}>
          {common[lang].signIn}
        </Button>
        <PasswordCheck />
        <IpCheck />
        <EmergencyBanner />
      </ScreenContainer>
    );
  }

  async function checkEmail() {
    if (!confirmed || !session) return;
    setBusy(true);
    setError('');
    try {
      setResult(await exposureApi.checkEmail(email.trim(), confirmed, saveResult, session.token));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function enableMonitoring() {
    if (!confirmed || !session) return;
    setBusy(true);
    setError('');
    try {
      await exposureApi.enableMonitoring(email.trim(), session.token);
      await refreshLists();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function toggleMonitoring(item: MonitoredEmailItem) {
    if (!session) return;
    const next = item.status === 'active' ? 'paused' : 'active';
    try {
      await exposureApi.setMonitoringStatus(item.id, next, session.token);
      await refreshLists();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  async function removeMonitoring(id: string) {
    if (!session) return;
    try {
      await exposureApi.deleteMonitoring(id, session.token);
      await refreshLists();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  async function addDomain() {
    if (!session || !newDomain.trim()) return;
    setBusy(true);
    setError('');
    try {
      const registered = await exposureApi.createDomain(newDomain.trim(), session.token);
      setRegisteredDomain(registered);
      setNewDomain('');
      await refreshLists();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function verifyDomain(id: string) {
    if (!session) return;
    try {
      await exposureApi.verifyDomain(id, session.token);
      await refreshLists();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.nav}</Text>
      <Text style={styles.intro}>{t.intro}</Text>

      <TextField
        label={t.emailLabel}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Checkbox.Item
        label={t.confirmOwnership}
        status={confirmed ? 'checked' : 'unchecked'}
        onPress={() => setConfirmed(!confirmed)}
      />
      <Checkbox.Item
        label={t.saveResult}
        status={saveResult ? 'checked' : 'unchecked'}
        onPress={() => setSaveResult(!saveResult)}
      />
      <ErrorBanner message={error} />
      <Button mode="contained" onPress={checkEmail} loading={busy} disabled={busy || !confirmed || !email.trim()}>
        {t.check}
      </Button>

      {result ? (
        <View style={styles.resultCard}>
          <Text variant="titleMedium">{`${t.breachCount}: ${result.breach_count}`}</Text>
          {result.breach_count === 0 ? (
            <Text style={styles.muted}>{t.noBreaches}</Text>
          ) : (
            result.breaches.map((breach, index) => (
              <View key={`${breach.name}-${index}`} style={styles.breachItem}>
                <Text style={styles.breachName}>{breach.name}</Text>
                <View style={styles.chipsRow}>
                  {breach.exposed_categories.map((category) => (
                    <Chip key={category} compact style={styles.chip}>
                      {category}
                    </Chip>
                  ))}
                </View>
              </View>
            ))
          )}
          <Text style={styles.attribution}>{result.attribution}</Text>
        </View>
      ) : null}

      <PasswordCheck />
      <IpCheck />

      <Section title={t.monitoring} icon="radar">
        <View style={styles.sectionBody}>
          <Button mode="outlined" onPress={enableMonitoring} disabled={!confirmed || !email.trim()}>
            {t.enableMonitoring}
          </Button>
          {monitoring.length === 0 ? (
            <Text style={styles.muted}>{t.noMonitoring}</Text>
          ) : (
            monitoring.map((item) => (
              <View key={item.id} style={styles.listRow}>
                <Text style={styles.flex}>{item.email}</Text>
                <Button compact mode="text" onPress={() => toggleMonitoring(item)}>
                  {item.status === 'active' ? t.pause : t.resume}
                </Button>
                <Button compact mode="text" onPress={() => removeMonitoring(item.id)}>
                  {t.remove}
                </Button>
              </View>
            ))
          )}
        </View>
      </Section>

      <Section title={t.alerts} icon="bell-outline">
        <View style={styles.sectionBody}>
          {alerts.length === 0 ? (
            <Text style={styles.muted}>{t.noAlerts}</Text>
          ) : (
            alerts.map((alert) => <Text key={alert.id}>{alert.text}</Text>)
          )}
        </View>
      </Section>

      <Section title={t.domains} icon="web">
        <View style={styles.sectionBody}>
          {domains.length === 0 ? (
            <Text style={styles.muted}>{t.noDomains}</Text>
          ) : (
            domains.map((domain) => (
              <View key={domain.id} style={styles.listRow}>
                <Text style={styles.flex}>{domain.domain}</Text>
                <Text style={styles.muted}>{domain.status}</Text>
                {domain.status === 'pending' ? (
                  <Button compact mode="text" onPress={() => verifyDomain(domain.id)}>
                    {t.verify}
                  </Button>
                ) : null}
              </View>
            ))
          )}
          <TextField label={t.domainLabel} value={newDomain} onChangeText={setNewDomain} />
          <Button mode="outlined" onPress={addDomain} loading={busy} disabled={busy || !newDomain.trim()}>
            {t.add}
          </Button>
          {registeredDomain ? (
            <View style={styles.resultCard}>
              <Text style={styles.muted}>{t.verifyHint}</Text>
              <Text selectable style={styles.mono}>{`TXT @ \u2192 ${registeredDomain.verification_record_value}`}</Text>
            </View>
          ) : null}
        </View>
      </Section>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { color: colors.textMuted },
  resultCard: { backgroundColor: colors.primaryLight, borderRadius: 10, padding: 12, gap: 6, marginTop: 8 },
  muted: { color: colors.textMuted },
  breachItem: { gap: 4 },
  breachName: { fontWeight: '700' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {},
  attribution: { fontSize: 11, color: colors.textMuted, marginTop: 6 },
  sectionBody: { gap: 10 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flex: { flex: 1 },
  mono: { fontFamily: 'monospace', fontSize: 12 },
});
