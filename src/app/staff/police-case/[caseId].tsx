import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Chip, Text } from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import CopyField from '@/components/CopyField';
import CopyText from '@/components/CopyText';
import DownloadButton from '@/components/DownloadButton';
import SwitchRow from '@/components/SwitchRow';
import { common } from '@/i18n/common';
import CaseFacts from '@/components/CaseFacts';
import ChoiceChips from '@/components/ChoiceChips';
import LoadingView from '@/components/LoadingView';
import GdForm from '@/screens/staff/GdForm';
import PoliceTools from '@/screens/staff/PoliceTools';
import { featureText } from '@/i18n/features.locale';
import TextField from '@/components/TextField';
import Section from '@/components/Section';
import ConfirmDialog from '@/components/ConfirmDialog';
import Panel from '@/components/Panel';
import { SeverityChip, StatusPill } from '@/components/StatusChip';
import ErrorBanner from '@/components/ErrorBanner';
import EvidenceFacts from '@/components/EvidenceFacts';
import { evidenceText } from '@/i18n/evidence.locale';
import ForensicsPanel from '@/components/ForensicsPanel';
import { policeApi } from '@/api';
import { ApiError } from '@/api/client';
import type { ClosureReason, PoliceCaseDetail, StaffEvidenceItem, WitnessStatementView } from '@/api/types';
import { useEvidenceReveal } from '@/hooks/useEvidenceReveal';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { serverText } from '@/i18n/serverText';
import { trackText } from '@/i18n/track.locale';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

const NEXT_STATUS: Record<string, string> = {
  Claimed: 'Investigation started',
  'Investigation started': 'Platform request sent',
  'Platform request sent': 'Action taken',
  'Action taken': 'Closed',
};

const identityLabel: Record<string, { bn: string; en: string }> = {
  name: { bn: 'নাম', en: 'Name' },
  phone: { bn: 'ফোন', en: 'Phone' },
};

export default function PoliceCaseDetailScreen() {
  const { caseId } = useLocalSearchParams<{ caseId: string }>();
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';

  const [evidence, setEvidence] = useState<StaffEvidenceItem[]>([]);
  const [witnesses, setWitnesses] = useState<WitnessStatementView[]>([]);
  const { revealed, reveal, hide } = useEvidenceReveal();
  const [contacts, setContacts] = useState<Record<string, string>>({});
  const [identity, setIdentity] = useState<Record<string, string> | null>(null);
  const [detail, setDetail] = useState<PoliceCaseDetail | null>(null);
  const [closureReasons, setClosureReasons] = useState<ClosureReason[]>([]);
  const [endEarly, setEndEarly] = useState(false);
  const [reasonCode, setReasonCode] = useState('');
  const [reference, setReference] = useState('');
  const f = featureText[lang];
  const [reason, setReason] = useState('');
  const [contactFor, setContactFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const next = await policeApi.detail(caseId, token);
      setDetail(next);
      if (!next.assigned_to_you) {
        setEvidence([]);
        setWitnesses([]);
        return;
      }
      const [evidenceData, witnessData, reasonData] = await Promise.all([
        policeApi.evidence(caseId, token),
        policeApi.witnesses(caseId, token),
        policeApi.closureReasons(token),
      ]);
      setClosureReasons(reasonData.items);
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

  const following = detail?.assigned_to_you ? NEXT_STATUS[detail.status] : undefined;
  // A withdrawn or unprovable case can be closed at any step.
  const nextStatus = following && endEarly ? 'Closed' : following;
  const reasons = following === 'Closed' ? closureReasons : closureReasons.filter((item) => item.no_action);
  const canAdvance = reason.trim().length >= 5 && (nextStatus !== 'Closed' || !!reasonCode);

  async function claim() {
    setBusy(true);
    setError('');
    try {
      await policeApi.claim(caseId, token);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function advance() {
    if (!nextStatus || !canAdvance) return;
    setBusy(true);
    setError('');
    try {
      await policeApi.action(
        caseId,
        {
          status: nextStatus,
          reason: reason.trim(),
          external_reference: nextStatus === 'Action taken' && reference.trim() ? reference.trim() : undefined,
          reason_code: nextStatus === 'Closed' ? reasonCode : undefined,
        },
        token,
      );
      setReason('');
      setReasonCode('');
      setEndEarly(false);
      await load();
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

  if (!detail) {
    if (!error) return <LoadingView />;
    return (
      <ScreenContainer>
        <ErrorBanner message={error} />
        <Button mode="outlined" onPress={load}>
          {t.retry}
        </Button>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <CopyField label={common[lang].caseId} value={detail.complaint_id} />
      <View style={styles.chips}>
        <SeverityChip severity={detail.severity} />
        <StatusPill status={detail.status} />
      </View>
      <Text style={styles.muted}>{t.pilotNotice}</Text>
      <ErrorBanner message={error} />

      {detail.case ? null : (
        <Text>{detail.status === 'Sent to unit' ? f.claimFirst : f.otherOfficer}</Text>
      )}
      {detail.status === 'Sent to unit' ? (
        <Button mode="contained" onPress={claim} loading={busy} disabled={busy}>
          {t.claim}
        </Button>
      ) : null}

      {detail.case ? (
        <Panel>
          <Text variant="titleMedium">{f.caseAccount}</Text>
          <Text variant="titleSmall">{detail.case.title}</Text>
          <Text>{detail.case.description}</Text>
          <CaseFacts data={detail.case} plainLinks />
          {detail.external_reference ? (
            <CopyText value={detail.external_reference} label={f.reference}>
              {`${f.reference}: ${detail.external_reference}`}
            </CopyText>
          ) : null}
        </Panel>
      ) : null}

      {nextStatus ? (
        <Panel>
          <Text variant="titleMedium">{`${t.nextStep}: ${statusLabel(nextStatus, lang)}`}</Text>
          {following !== 'Closed' ? (
            <SwitchRow
              label={f.endEarly}
              note={f.endEarlyNote}
              value={endEarly}
              disabled={busy}
              onChange={(on) => {
                setEndEarly(on);
                setReasonCode('');
              }}
            />
          ) : null}
          <TextField label={t.reason} value={reason} onChangeText={setReason} />
          {nextStatus === 'Action taken' ? (
            <TextField label={f.reference} value={reference} onChangeText={setReference} maxLength={100} />
          ) : null}
          {nextStatus === 'Closed' ? (
            <>
              <Text variant="titleSmall">{f.closureReason}</Text>
              <ChoiceChips
                value={reasonCode}
                onChange={setReasonCode}
                options={reasons.map((item) => ({ value: item.code, label: item.name[lang] }))}
              />
            </>
          ) : null}
          <Button mode="contained" onPress={advance} loading={busy} disabled={busy || !canAdvance}>
            {t.action}
          </Button>
        </Panel>
      ) : null}

      {detail.case ? (
        <>
          <Section title={trackText[lang].timeline} icon="timeline-clock-outline">
            {detail.case.events.map((event, index) => (
              <View key={`${event.at}-${index}`}>
                <Text variant="titleSmall">{statusLabel(event.status, lang)}</Text>
                <Text style={styles.muted}>{`${dateTime(event.at, lang)} \u00b7 ${serverText(event.reason, lang)}`}</Text>
              </View>
            ))}
          </Section>
          <GdForm
            caseId={caseId}
            district={detail.case.district}
            reference={detail.external_reference}
            token={token}
          />
          <DownloadButton label={common[lang].evidencePdf} download={() => policeApi.reportPack(caseId, token)} />
          <DownloadButton label={common[lang].progressPdf} download={() => policeApi.progressPdf(caseId, token)} />
        </>
      ) : null}

      {detail.can_reassign || detail.case ? (
        <PoliceTools detail={detail} token={token} onChanged={load} />
      ) : null}

      {detail.case ? (
        <>
      <Section title={t.identity} icon="shield-account-outline">
        <View style={styles.sectionBody}>
          <Text style={styles.muted}>{t.identityNote}</Text>
          {identity ? (
            <>
              {Object.entries(identity).map(([key, value]) => (
                <CopyField key={key} label={identityLabel[key]?.[lang] ?? key} value={value} />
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
              <CopyText value={item.sha256} label="SHA-256">{`SHA-256 ${item.sha256}`}</CopyText>
              <EvidenceFacts item={item} />
              {item.possibly_explicit ? <Text style={styles.muted}>{evidenceText[lang].sensitive}</Text> : null}
              {item.derivative_available ? (
                revealed[item.id] ? (
                  <>
                    <Image source={{ uri: revealed[item.id] }} style={styles.evidenceImage} resizeMode="contain" accessibilityLabel={evidenceText[lang].picture} />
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
                  <CopyField label={t.contact} value={contacts[item.id]} />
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

        </>
      ) : null}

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
  chips: { flexDirection: 'row', gap: 8 },
  chip: { alignSelf: 'flex-start' },
  note: { fontSize: 13, color: colors.text },
  evidenceItem: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  evidenceName: { fontWeight: '600', fontSize: 13 },
  evidenceImage: { width: '100%', height: 220, borderRadius: 8, backgroundColor: colors.border },
  witnessItem: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
});
