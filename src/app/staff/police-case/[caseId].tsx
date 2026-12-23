import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Chip, Text } from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import Section from '@/components/Section';
import ConfirmDialog from '@/components/ConfirmDialog';
import Panel from '@/components/Panel';
import { StatusPill } from '@/components/StatusChip';
import ErrorBanner from '@/components/ErrorBanner';
import ForensicsPanel from '@/components/ForensicsPanel';
import { policeApi } from '@/api';
import { ApiError } from '@/api/client';
import type { StaffEvidenceItem, WitnessStatementView } from '@/api/types';
import { useEvidenceReveal } from '@/hooks/useEvidenceReveal';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

const NEXT_STATUS: Record<string, string> = {
  Claimed: 'Investigation started',
  'Investigation started': 'Platform request sent',
  'Platform request sent': 'Action taken',
  'Action taken': 'Closed',
};

export default function PoliceCaseDetailScreen() {
  const { caseId, complaintId, caseStatus } = useLocalSearchParams<{
    caseId: string;
    complaintId?: string;
    caseStatus?: string;
  }>();
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';

  const [evidence, setEvidence] = useState<StaffEvidenceItem[]>([]);
  const [witnesses, setWitnesses] = useState<WitnessStatementView[]>([]);
  const { revealed, reveal, hide } = useEvidenceReveal();
  const [contacts, setContacts] = useState<Record<string, string>>({});
  const [identity, setIdentity] = useState<Record<string, string> | null>(null);
  const [status, setStatus] = useState<string | null>(caseStatus ?? null);
  const [reason, setReason] = useState('');
  const [contactFor, setContactFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [evidenceData, witnessData] = await Promise.all([
        policeApi.evidence(caseId, token),
        policeApi.witnesses(caseId, token),
      ]);
      setEvidence(evidenceData.items);
      setWitnesses(witnessData.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [caseId, token, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function claim() {
    setBusy(true);
    setError('');
    try {
      const result = await policeApi.claim(caseId, token);
      setStatus(result.status);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function advance() {
    const next = status ? NEXT_STATUS[status] : NEXT_STATUS.Claimed;
    if (!next || reason.trim().length < 5) return;
    setBusy(true);
    setError('');
    try {
      const result = await policeApi.action(caseId, next, reason.trim(), token);
      setStatus(result.status);
      setReason('');
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function revealIdentity() {
    setBusy(true);
    setError('');
    try {
      setIdentity(await policeApi.identity(caseId, token) as Record<string, string>);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function revealContact(witnessId: string) {
    setBusy(true);
    setError('');
    try {
      const result = await policeApi.witnessContact(caseId, witnessId, token);
      setContacts((current) => ({ ...current, [witnessId]: result.contact }));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function revealItem(item: StaffEvidenceItem) {
    setBusy(true);
    setError('');
    try {
      reveal(item.id, await policeApi.revealEvidence(caseId, item.id, token));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  // Without a known status (opened from a bare link) offer both steps and let the server decide.
  const canClaim = !status || status === 'Sent to unit';
  const nextStatus = status ? NEXT_STATUS[status] : NEXT_STATUS.Claimed;

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{complaintId ?? caseId}</Text>
      {status ? <StatusPill status={status} /> : null}
      <Text style={styles.muted}>{t.pilotNotice}</Text>
      <ErrorBanner message={error} />

      {canClaim ? (
        <Button mode="contained" onPress={claim} loading={busy} disabled={busy}>
          {t.claim}
        </Button>
      ) : null}

      {nextStatus && status !== 'Sent to unit' ? (
        <Panel>
          <Text variant="titleMedium">{`${t.nextStep}: ${statusLabel(nextStatus, lang)}`}</Text>
          <TextField label={t.reason} value={reason} onChangeText={setReason} />
          <Button mode="contained" onPress={advance} loading={busy} disabled={busy || reason.trim().length < 5}>
            {t.action}
          </Button>
        </Panel>
      ) : null}

      <Section title={t.identity} icon="shield-account-outline">
        <View style={styles.sectionBody}>
          <Text style={styles.muted}>{t.identityNote}</Text>
          {identity ? (
            <>
              {Object.entries(identity).map(([key, value]) => (
                <Text key={key} style={styles.credential}>{`${key}: ${value}`}</Text>
              ))}
              <Button mode="text" compact onPress={() => setIdentity(null)}>
                {t.hide}
              </Button>
            </>
          ) : (
            <Button mode="outlined" onPress={revealIdentity} loading={busy} disabled={busy}>
              {t.showIdentity}
            </Button>
          )}
        </View>
      </Section>

      <Section title={t.evidence} icon="paperclip">
        <View style={styles.sectionBody}>
          <Text style={styles.muted}>{t.evidenceNote}</Text>
          {evidence.length === 0 ? <Text style={styles.muted}>{t.noEvidence}</Text> : null}
          {evidence.map((item) => (
            <View key={item.id} style={styles.evidenceItem}>
              <Text style={styles.evidenceName}>{item.filename}</Text>
              {item.uploader_role ? <Chip compact style={styles.chip}>{statusLabel(item.uploader_role, lang)}</Chip> : null}
              <Text style={styles.muted}>SHA-256 {item.sha256}</Text>
              {item.derivative_available ? (
                revealed[item.id] ? (
                  <>
                    <Image source={{ uri: revealed[item.id] }} style={styles.evidenceImage} resizeMode="contain" />
                    <Button mode="text" compact onPress={() => hide(item.id)}>
                      {t.hideEvidence}
                    </Button>
                  </>
                ) : (
                  <Button mode="outlined" onPress={() => revealItem(item)} loading={busy} disabled={busy}>
                    {t.reveal}
                  </Button>
                )
              ) : (
                <Text style={styles.muted}>{t.unavailable}</Text>
              )}
              {item.forensics_available ? (
                <ForensicsPanel
                  load={() => policeApi.evidenceForensics(caseId, item.id, token)}
                  loadMap={() => policeApi.evidenceForensicsMap(caseId, item.id, token)}
                />
              ) : null}
            </View>
          ))}
        </View>
      </Section>

      <Section title={t.witnesses} icon="account-eye-outline">
        <View style={styles.sectionBody}>
          {witnesses.length === 0 ? <Text style={styles.muted}>{t.noWitnesses}</Text> : null}
          {witnesses.map((item) => (
            <View key={item.id} style={styles.witnessItem}>
              <Text style={styles.evidenceName}>{item.label || item.relationship || item.id}</Text>
              {item.statement ? <Text style={styles.note}>{item.statement}</Text> : null}
              {item.contact_consent ? (
                contacts[item.id] ? (
                  <Text style={styles.credential}>{contacts[item.id]}</Text>
                ) : (
                  <Button mode="text" compact onPress={() => setContactFor(item.id)} disabled={busy}>
                    {t.contact}
                  </Button>
                )
              ) : null}
            </View>
          ))}
        </View>
      </Section>

      <ConfirmDialog
        visible={contactFor !== null}
        title={t.contact}
        body={t.contactConfirm}
        confirmLabel={t.confirm}
        onConfirm={() => contactFor && revealContact(contactFor)}
        onDismiss={() => setContactFor(null)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionBody: { gap: 10 },
  muted: { fontSize: 12, color: colors.textMuted, marginVertical: 4 },
  chip: { alignSelf: 'flex-start' },
  note: { fontSize: 13, color: colors.text },
  credential: { fontSize: 13, color: colors.text, backgroundColor: colors.primaryLight, padding: 6, borderRadius: 6 },
  evidenceItem: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  evidenceName: { fontWeight: '600', fontSize: 13 },
  evidenceImage: { width: '100%', height: 220, borderRadius: 8, backgroundColor: colors.border },
  witnessItem: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
});
