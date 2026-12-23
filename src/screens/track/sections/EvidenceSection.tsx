import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Button, Checkbox, Chip, Divider, Text } from 'react-native-paper';
import { evidenceApi } from '../../../api';
import type { PickedFile } from '../../../api/evidence';
import type { Evidence, ForensicReport } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { caseText } from '../../../i18n/caseWorkspace.locale';
import { errorMessage } from '../../../utils/errorMessage';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import type { SectionProps } from './types';

export default function EvidenceSection({ credentials }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const [items, setItems] = useState<Evidence[]>([]);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reports, setReports] = useState<Record<string, ForensicReport>>({});

  const load = useCallback(async () => {
    try {
      const data = await evidenceApi.certificate(credentials);
      setItems(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function pickFromGallery() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setPicked({ uri: asset.uri, name: asset.fileName || 'evidence.jpg', type: asset.mimeType || 'image/jpeg' });
  }

  async function pickDocument() {
    const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'video/*', 'audio/*'] });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setPicked({ uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/octet-stream' });
  }

  async function upload() {
    if (!picked || !approved) return;
    setBusy(true);
    setError('');
    try {
      await evidenceApi.upload(credentials, picked, approved);
      setPicked(null);
      setApproved(false);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  async function viewForensics(id: string) {
    setError('');
    try {
      const report = await evidenceApi.forensics(credentials, id);
      setReports((current) => ({ ...current, [id]: report }));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  async function download(item: Evidence) {
    try {
      await evidenceApi.download(credentials, item);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  async function sanitised(id: string) {
    try {
      await evidenceApi.sanitisedCopy(credentials, id);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  return (
    <View style={styles.container}>
      {items.length === 0 ? (
        <Text style={styles.muted}>{t.noEvidence}</Text>
      ) : (
        items.map((item) => {
          const report = reports[item.evidence_id];
          return (
            <View key={item.evidence_id} style={styles.item}>
              <Text style={styles.filename}>{item.filename}</Text>
              <Text style={styles.meta}>
                {item.timestamp_status}
                {item.integrity_failed ? ` \u2022 \u26a0 ${t.integrityFailed}` : ''}
              </Text>
              <View style={styles.row}>
                <Button compact mode="outlined" onPress={() => download(item)}>
                  {t.download}
                </Button>
                {item.forensics_available ? (
                  <Button compact mode="outlined" onPress={() => viewForensics(item.evidence_id)}>
                    {t.forensics}
                  </Button>
                ) : null}
                {item.sanitised_copy_available ? (
                  <Button compact mode="outlined" onPress={() => sanitised(item.evidence_id)}>
                    {t.sanitisedCopy}
                  </Button>
                ) : null}
              </View>
              {report ? (
                <View style={styles.reportBox}>
                  <Text style={styles.reportSummary}>{lang === 'bn' ? report.summary_bn : report.summary_en}</Text>
                  {report.risk ? <Chip compact>{lang === 'bn' ? report.risk.label_bn : report.risk.label_en}</Chip> : null}
                  <Text style={styles.disclaimer}>{lang === 'bn' ? report.disclaimer_bn : report.disclaimer_en}</Text>
                </View>
              ) : null}
              <Divider style={styles.divider} />
            </View>
          );
        })
      )}

      <Text variant="titleSmall">{t.uploadEvidence}</Text>
      {picked ? <Text style={styles.meta}>{picked.name}</Text> : null}
      <View style={styles.row}>
        <Button icon="image-outline" mode="outlined" style={styles.pick} onPress={pickFromGallery}>
          {lang === 'bn' ? 'গ্যালারি' : 'Gallery'}
        </Button>
        <Button icon="file-outline" mode="outlined" style={styles.pick} onPress={pickDocument}>
          {lang === 'bn' ? 'ফাইল' : 'File'}
        </Button>
      </View>
      <Checkbox.Item label={t.approveUpload} status={approved ? 'checked' : 'unchecked'} onPress={() => setApproved(!approved)} />
      <ErrorBanner message={error} />
      <Button mode="contained" onPress={upload} loading={busy} disabled={busy || !picked || !approved}>
        {t.upload}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  muted: { color: colors.textMuted },
  item: { gap: 4 },
  filename: { fontWeight: '600' },
  meta: { fontSize: 12, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pick: { flexGrow: 1 },
  reportBox: { backgroundColor: colors.primaryLight, borderRadius: 8, padding: 8, gap: 4 },
  reportSummary: { fontSize: 13 },
  disclaimer: { fontSize: 11, color: colors.textMuted },
  divider: { marginVertical: 6 },
});
