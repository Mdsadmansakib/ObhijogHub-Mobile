import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Chip, Divider, Text } from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import LoadingView from '@/components/LoadingView';
import ChoiceChips from '@/components/ChoiceChips';
import TextField from '@/components/TextField';
import Section from '@/components/Section';
import ConfirmDialog from '@/components/ConfirmDialog';
import ErrorBanner from '@/components/ErrorBanner';
import CopyText from '@/components/CopyText';
import DownloadButton from '@/components/DownloadButton';
import { common } from '@/i18n/common';
import CaseFacts from '@/components/CaseFacts';
import DraftView from '@/screens/staff/DraftView';
import ReviewTools from '@/screens/staff/ReviewTools';
import { useCategories } from '@/hooks/useCategories';
import { featureText } from '@/i18n/features.locale';
import EvidenceFacts from '@/components/EvidenceFacts';
import { evidenceText } from '@/i18n/evidence.locale';
import ForensicsPanel from '@/components/ForensicsPanel';
import { SeverityChip, StatusPill } from '@/components/StatusChip';
import { reviewApi } from '@/api';
import type { AbusePrediction, Message, ReviewCaseDetail, StaffDraft, StaffEvidenceItem, WitnessStatementView } from '@/api/types';
import { useEvidenceReveal } from '@/hooks/useEvidenceReveal';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { signalList } from '@/i18n/safetySignals';
import { staffText } from '@/i18n/staff.locale';
import { dateTime, statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function ReviewerCaseDetailScreen() {
  const { caseId } = useLocalSearchParams<{ caseId: string }>();
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';

  const [detail, setDetail] = useState<ReviewCaseDetail | null>(null);
  const [notes, setNotes] = useState<{ id: string; body: string; at: string }[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [predictions, setPredictions] = useState<AbusePrediction[]>([]);
  const [evidence, setEvidence] = useState<StaffEvidenceItem[]>([]);
  const [witnesses, setWitnesses] = useState<WitnessStatementView[]>([]);
  const [draft, setDraft] = useState<StaffDraft | null>(null);
  const { revealed, reveal, hide } = useEvidenceReveal();
  const [newNote, setNewNote] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [severity, setSeverity] = useState('Medium');
  const [category, setCategory] = useState('');
  const { categories, label } = useCategories();
  const f = featureText[lang];
  const [decisionReason, setDecisionReason] = useState('');
  const [error, setError] = useState('');
  const [confirmingFalse, setConfirmingFalse] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setError('');
    try {
      const [d, n, m, p, e, w, current] = await Promise.all([
        reviewApi.detail(caseId, token),
        reviewApi.notes(caseId, token),
        reviewApi.messages(caseId, token),
        reviewApi.predictions(caseId, token),
        reviewApi.evidence(caseId, token),
        reviewApi.witnesses(caseId, token),
        reviewApi.draft(caseId, token),
      ]);
      setDetail(d);
      setSeverity(d.severity);
      setCategory((current) => current || d.current_type || '');
      setNotes(n.items);
      setMessages(m.items);
      setPredictions(p.items);
      setEvidence(e.items);
      setWitnesses(w.items);
      setDraft(current.draft);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [caseId, token, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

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

  const reported = signalList(detail.safety_signals, lang);
  const automatic = signalList(detail.ai_signals, lang);

  async function decide() {
    setBusy(true);
    setError('');
    try {
      await reviewApi.decide(caseId, severity, decisionReason.trim(), category || null, token);
      setDecisionReason('');
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function addNote() {
    if (!newNote.trim()) return;
    setBusy(true);
    try {
      await reviewApi.addNote(caseId, newNote.trim(), token);
      setNewNote('');
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage() {
    if (!newMessage.trim()) return;
    setBusy(true);
    try {
      await reviewApi.sendMessage(caseId, newMessage.trim(), token);
      setNewMessage('');
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function analyze() {
    setBusy(true);
    setError('');
    try {
      const result = await reviewApi.analyze(caseId, token);
      setPredictions(result.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function reviewPrediction(predictionId: string, state: 'confirmed' | 'dismissed') {
    try {
      await reviewApi.reviewPrediction(caseId, predictionId, state, token);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  async function generateDraft() {
    setBusy(true);
    setError('');
    try {
      await reviewApi.generateDraft(caseId, token);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function flagFalseReport() {
    setBusy(true);
    setError('');
    try {
      await reviewApi.falseReport(caseId, decisionReason.trim(), token);
      await load();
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
      reveal(item.id, await reviewApi.revealEvidence(caseId, item.id, token));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <CopyText value={detail.complaint_id} label={common[lang].caseId} />
      <Text variant="headlineSmall">{detail.title}</Text>
      <View style={styles.chipsRow}>
        <SeverityChip severity={detail.severity} />
        <StatusPill status={detail.status} />
      </View>
      <Text style={styles.description}>{detail.description}</Text>
      <CaseFacts data={{ ...detail, abuse_type: detail.current_type }} plainLinks />
      {reported ? <Text style={styles.muted}>{`${f.signals} (${f.signalsReporter}): ${reported}`}</Text> : null}
      {automatic ? <Text style={styles.muted}>{`${f.signals} (${f.signalsAi}): ${automatic}`}</Text> : null}
      {detail.status === 'Submitted' ? (
        <Text style={styles.clock}>
          {detail.review_due_at ? `${t.due}: ${dateTime(detail.review_due_at, lang)}` : t.noTarget}
          {detail.review_overdue ? ` \u00b7 ${t.overdue}` : ''}
          {detail.review_escalated_at ? ` \u00b7 ${t.escalated}` : ''}
        </Text>
      ) : null}

      <ErrorBanner message={error} />
      <DownloadButton label={common[lang].progressPdf} download={() => reviewApi.progressPdf(caseId, token)} />

      <Section title={t.decision} icon="gavel">
        <View style={styles.sectionBody}>
          <ChoiceChips
            value={severity}
            onChange={setSeverity}
            options={['Low', 'Medium', 'High', 'Critical'].map((value) => ({ value, label: statusLabel(value, lang) }))}
          />
          <Text variant="titleSmall">{f.category}</Text>
          <ChoiceChips
            value={category}
            onChange={(value) => setCategory(value === category ? '' : value)}
            options={categories.map((item) => ({ value: item.slug, label: label(item.slug) }))}
          />
          <TextField label={t.reason} value={decisionReason} onChangeText={setDecisionReason} />
          <Button mode="contained" onPress={decide} loading={busy} disabled={busy || decisionReason.trim().length < 5}>
            {t.confirm}
          </Button>
          <Button mode="outlined" onPress={generateDraft} loading={busy} disabled={busy}>
            {t.generateDraft}
          </Button>
          <Divider style={styles.divider} />
          <Text style={styles.muted}>{t.falseReportHint}</Text>
          <Button
            mode="outlined"
            textColor={colors.critical}
            onPress={() => setConfirmingFalse(true)}
            disabled={busy || decisionReason.trim().length < 20}
          >
            {t.falseReport}
          </Button>
        </View>
      </Section>

      {draft ? <DraftView draft={draft} download={() => reviewApi.draftPdf(caseId, token)} /> : null}

      <Section title={t.predictions} icon="creation-outline">
        <View style={styles.sectionBody}>
          <Button mode="outlined" onPress={analyze} loading={busy} disabled={busy}>
            {t.analyze}
          </Button>
          {predictions.map((prediction) => (
            <View key={prediction.id} style={styles.predictionRow}>
              <Text style={styles.predictionLabel}>{`${label(prediction.label)} (${Math.round(prediction.confidence * 100)}%)`}</Text>
              <View style={styles.row}>
                <Chip compact>{statusLabel(prediction.review_state, lang)}</Chip>
                {prediction.review_state === 'pending' ? (
                  <>
                    <Button compact mode="text" onPress={() => reviewPrediction(prediction.id, 'confirmed')}>
                      {t.confirmed}
                    </Button>
                    <Button compact mode="text" onPress={() => reviewPrediction(prediction.id, 'dismissed')}>
                      {t.dismissed}
                    </Button>
                  </>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      </Section>

      <Section title={t.evidence} icon="paperclip">
        <View style={styles.sectionBody}>
          <Text style={styles.muted}>{t.revealNote}</Text>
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
                  <Button
                    mode="outlined"
                    onPress={() => revealItem(item)}
                    loading={busy}
                    disabled={busy || item.integrity_failed}
                  >
                    {t.reveal}
                  </Button>
                )
              ) : (
                <Text style={styles.muted}>{t.unavailable}</Text>
              )}
              {item.forensics_available && !item.integrity_failed ? (
                <ForensicsPanel
                  load={() => reviewApi.evidenceForensics(caseId, item.id, token)}
                  loadMap={() => reviewApi.evidenceForensicsMap(caseId, item.id, token)}
                />
              ) : null}
            </View>
          ))}
        </View>
      </Section>

      <Section title={t.witnesses} icon="account-eye-outline">
        <View style={styles.sectionBody}>
          {witnesses.length ? (
            witnesses.map((item) => (
              <View key={item.id} style={styles.witnessItem}>
                <Text style={styles.evidenceName}>{item.label || item.relationship || item.id}</Text>
                <Text style={styles.muted}>
                  {`${item.truth_attested ? t.attested : t.notAttested} \u00b7 ${
                    item.contact_consent ? t.consentYes : t.consentNo
                  }`}
                </Text>
                {item.statement ? <Text style={styles.note}>{item.statement}</Text> : null}
              </View>
            ))
          ) : (
            <Text style={styles.muted}>{t.noWitnesses}</Text>
          )}
        </View>
      </Section>

      <ReviewTools detail={detail} token={token} isAdmin={session?.role === 'administrator'} onChanged={load} />

      <Section title={t.notes} icon="note-text-outline">
        <View style={styles.sectionBody}>
          {notes.map((note) => (
            <Text key={note.id} style={styles.note}>{`${dateTime(note.at, lang)}: ${note.body}`}</Text>
          ))}
          <TextField label={t.addNote} value={newNote} onChangeText={setNewNote} multiline />
          <Button mode="outlined" onPress={addNote} loading={busy} disabled={busy || !newNote.trim()}>
            {t.add}
          </Button>
        </View>
      </Section>

      <Section title={t.messages} icon="message-text-outline">
        <View style={styles.sectionBody}>
          {messages.map((message) => (
            <Text key={message.id} style={styles.note}>{`${statusLabel(message.sender_role, lang)}: ${message.body}`}</Text>
          ))}
          <TextField label={t.messages} value={newMessage} onChangeText={setNewMessage} multiline />
          <Button mode="outlined" onPress={sendMessage} loading={busy} disabled={busy || !newMessage.trim()}>
            {t.send}
          </Button>
        </View>
      </Section>

      <ConfirmDialog
        visible={confirmingFalse}
        title={t.falseReport}
        body={t.falseReportConfirm}
        confirmLabel={t.confirm}
        onConfirm={flagFalseReport}
        onDismiss={() => setConfirmingFalse(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  chipsRow: { flexDirection: 'row', gap: 8, marginVertical: 6 },
  description: { marginBottom: 4 },
  sectionBody: { gap: 10 },
  predictionRow: { gap: 4, marginBottom: 6 },
  predictionLabel: { fontWeight: '600' },
  divider: { marginVertical: 6 },
  row: { flexWrap: 'wrap', flexDirection: 'row', gap: 6, alignItems: 'center' },
  chip: { alignSelf: 'flex-start' },
  note: { fontSize: 13, color: colors.text },
  clock: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  muted: { fontSize: 12, color: colors.textMuted },
  evidenceItem: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  evidenceName: { fontWeight: '600', fontSize: 13 },
  evidenceImage: { width: '100%', height: 220, borderRadius: 8, backgroundColor: colors.border },
  witnessItem: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
});
