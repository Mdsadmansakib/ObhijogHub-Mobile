import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Checkbox, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import ScreenContainer from '@/components/ScreenContainer';
import ChoiceChips from '@/components/ChoiceChips';
import DistrictField from '@/components/DistrictField';
import Panel from '@/components/Panel';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { citizenApi, vaultApi } from '@/api';
import { ApiError } from '@/api/client';
import type { Platform, ReporterRole, SafetySignal } from '@/api/types';
import { useCategories } from '@/hooks/useCategories';
import { count, PLATFORMS, platformLabel } from '@/i18n/features.locale';
import { reportText } from '@/i18n/report.locale';
import { safetySignals } from '@/i18n/safetySignals';
import { useModules } from '@/hooks/useModules';
import { vaultText } from '@/i18n/vault.locale';
import { getOpenVault, getVaultReport, setOpenCase, setVaultReport } from '@/storage/openCase';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

export default function CreateReportScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = reportText[lang];
  const { session } = useCitizenAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState<'self' | 'other' | 'guardian' | 'institution'>('self');
  const [minorInformed, setMinorInformed] = useState(false);
  const [institution, setInstitution] = useState('');
  const modules = useModules();
  const [vaultFiles] = useState(getVaultReport);
  const forMinor = target === 'guardian' || target === 'institution';
  const [abuseType, setAbuseType] = useState('');
  const [platform, setPlatform] = useState<Platform | ''>('');
  const [incidentUrl, setIncidentUrl] = useState('');
  const [abuserUrl, setAbuserUrl] = useState('');
  const [district, setDistrict] = useState('');
  const { categories, label } = useCategories();
  // One key for this form, so a retry after a lost connection never files the report twice.
  const [submissionKey] = useState(() => randomUUID());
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
    if (title.trim().length < 4) {
      setError(t.titleShort);
      return;
    }
    if (description.trim().length < 20) {
      setError(t.descriptionShort);
      return;
    }
    if ([incidentUrl, abuserUrl].some((url) => url.trim() && !/^https?:\/\/\S+$/.test(url.trim()))) {
      setError(t.urlInvalid);
      return;
    }
    if (forMinor && !minorInformed) {
      setError(t.minorInformedNeeded);
      return;
    }
    if (target === 'institution' && institution.trim().length < 2) {
      setError(t.institutionNeeded);
      return;
    }
    setBusy(true);
    try {
      const created = await citizenApi.report(
        {
          title: title.trim(),
          description: description.trim(),
          targeted_person: target === 'self',
          safety_signals: Array.from(signals),
          abuse_type: abuseType || null,
          platform: platform || null,
          incident_url: incidentUrl.trim() || null,
          abuser_profile_url: abuserUrl.trim() || null,
          district: district || null,
          reporter_role: (forMinor ? target : 'self') as ReporterRole,
          minor_informed: forMinor && minorInformed,
          institution_name: target === 'institution' ? institution.trim() : null,
        },
        submissionKey,
        session?.token,
      );
      const credentials = { complaint_id: created.complaint_id, passphrase: created.passphrase };
      setOpenCase(credentials);
      const vault = getOpenVault();
      let filesFailed = false;
      if (vault && vaultFiles.length) {
        // The report itself is safe by now, so a failure here must not look like a failed report.
        filesFailed = await vaultApi.report(vault, credentials, vaultFiles).then(
          () => false,
          () => true,
        );
        if (!filesFailed) setVaultReport([]);
      }
      router.replace({ pathname: '/report-created', params: filesFailed ? { files: 'failed' } : {} });
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 429 ? t.limitReached : errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.title}</Text>
      <Text style={styles.intro}>{t.intro}</Text>
      {vaultFiles.length ? (
        <Text style={styles.notice}>{vaultText[lang].willAdd(count(vaultFiles.length, lang))}</Text>
      ) : null}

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

      {categories.length ? (
        <>
          <Text variant="titleSmall" style={styles.sectionTitle}>
            {t.abuseType}
          </Text>
          <ChoiceChips
            value={abuseType}
            onChange={(value) => setAbuseType(value === abuseType ? '' : value)}
            options={categories.map((item) => ({ value: item.slug, label: label(item.slug) }))}
          />
        </>
      ) : null}

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.platform}
      </Text>
      <ChoiceChips
        value={platform}
        onChange={(value) => setPlatform(value === platform ? '' : value)}
        options={PLATFORMS.map((value) => ({ value, label: platformLabel(value, lang) }))}
      />

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.moreDetails}
      </Text>
      <TextField
        label={t.incidentUrl}
        value={incidentUrl}
        onChangeText={setIncidentUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        maxLength={2000}
      />
      <TextField
        label={t.abuserUrl}
        value={abuserUrl}
        onChangeText={setAbuserUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        maxLength={500}
      />
      <DistrictField value={district} onChange={setDistrict} />

      <Text variant="titleSmall" style={styles.sectionTitle}>
        {t.whoLabel}
      </Text>
      <ChoiceChips
        value={target}
        onChange={setTarget}
        options={[
          { value: 'self', label: t.targetedLabel },
          { value: 'other', label: t.representativeLabel },
          ...(modules.guardian
            ? ([
                { value: 'guardian', label: t.guardianLabel },
                { value: 'institution', label: t.institutionLabel },
              ] as const)
            : []),
        ]}
      />
      {target === 'other' ? <Text style={styles.hint}>{t.representativeHint}</Text> : null}
      {target === 'institution' ? (
        <TextField label={t.institutionName} value={institution} onChangeText={setInstitution} maxLength={200} />
      ) : null}
      {forMinor ? (
        <>
          <Text style={styles.hint}>{t.minorHint}</Text>
          <Checkbox.Item
            label={t.minorInformed}
            status={minorInformed ? 'checked' : 'unchecked'}
            onPress={() => setMinorInformed(!minorInformed)}
          />
        </>
      ) : null}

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
  notice: { color: colors.success, backgroundColor: colors.tealLight, padding: 12, borderRadius: 12 },
});
