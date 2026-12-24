import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Divider, Text } from 'react-native-paper';
import { evidenceApi } from '@/api';
import type { Evidence } from '@/api/types';
import ErrorBanner from '@/components/ErrorBanner';
import EvidenceFacts from '@/components/EvidenceFacts';
import EvidencePicture from '@/components/EvidencePicture';
import EvidenceUpload from '@/components/EvidenceUpload';
import ForensicsPanel from '@/components/ForensicsPanel';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { caseText } from '@/i18n/caseWorkspace.locale';
import { evidenceText } from '@/i18n/evidence.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';
import type { SectionProps } from './types';

export default function EvidenceSection({ credentials }: SectionProps) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const e = evidenceText[lang];
  const { busy, error, run } = useAction();
  const [items, setItems] = useState<Evidence[]>([]);

  const load = useCallback(async () => setItems((await evidenceApi.certificate(credentials)).items), [credentials]);

  useEffect(() => {
    run(load);
  }, [load, run]);

  return (
    <View style={styles.container}>
      <ErrorBanner message={error} />
      {items.length === 0 ? <Text style={styles.muted}>{t.noEvidence}</Text> : null}
      {items.map((item) => {
        const id = item.evidence_id;
        return (
          <View key={id} style={styles.item}>
            <Text style={styles.filename}>{item.filename}</Text>
            {item.uploader_role === 'witness' ? (
              <Text style={styles.muted}>{statusLabel('witness', lang)}</Text>
            ) : null}
            {item.integrity_failed ? <ErrorBanner message={t.integrityFailed} /> : null}
            <EvidenceFacts item={item} />
            {item.sanitised_copy_available && !item.integrity_failed ? (
              <EvidencePicture
                load={() => evidenceApi.preview(credentials, id)}
                sensitive={item.possibly_explicit !== false}
              />
            ) : null}
            <View style={styles.row}>
              <Button compact mode="outlined" disabled={busy} onPress={() => run(() => evidenceApi.download(credentials, item))}>
                {t.download}
              </Button>
              {item.sanitised_copy_available ? (
                <Button compact mode="outlined" disabled={busy} onPress={() => run(() => evidenceApi.sanitisedCopy(credentials, id))}>
                  {t.sanitisedCopy}
                </Button>
              ) : null}
              {item.trusted_timestamp_at ? (
                <Button compact mode="outlined" disabled={busy} onPress={() => run(() => evidenceApi.timestampToken(credentials, id))}>
                  {e.timeFile}
                </Button>
              ) : null}
            </View>
            {item.forensics_available && !item.integrity_failed ? (
              <ForensicsPanel
                load={() => evidenceApi.forensics(credentials, id)}
                loadMap={() => evidenceApi.forensicsMap(credentials, id)}
              />
            ) : null}
            <Divider style={styles.divider} />
          </View>
        );
      })}

      <Text variant="titleSmall">{t.uploadEvidence}</Text>
      <EvidenceUpload upload={(file, options) => evidenceApi.upload(credentials, file, options)} onUploaded={load} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  item: { gap: 4 },
  filename: { fontWeight: '600' },
  muted: { fontSize: 12, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  divider: { marginVertical: 6 },
});
