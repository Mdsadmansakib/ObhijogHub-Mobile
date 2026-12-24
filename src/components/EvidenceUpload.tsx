import React, { useCallback, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Checkbox, ProgressBar, Text } from 'react-native-paper';
import type { PickedFile } from '@/api/upload';
import type { CameraDetails, UploadOptions } from '@/api/types';
import ErrorBanner from '@/components/ErrorBanner';
import SourceUrlField, { isSourceUrl } from '@/components/SourceUrlField';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { useModules } from '@/hooks/useModules';
import { captureText } from '@/i18n/capture.locale';
import { caseText } from '@/i18n/caseWorkspace.locale';
import { evidenceText } from '@/i18n/evidence.locale';
import { count } from '@/i18n/features.locale';
import { clearPreparedEvidence, getPreparedEvidence } from '@/storage/preparedEvidence';
import { deleteCachedFile } from '@/storage/privateFiles';
import { colors } from '@/theme/colors';
import { takeVerifiedPhoto } from '@/utils/verifiedCamera';

type Choice = { file: PickedFile; camera?: CameraDetails; prepared?: boolean };
type Props = {
  upload: (
    file: PickedFile,
    options: UploadOptions,
  ) => Promise<{ sha256: string; local_sha256: string; duplicate?: boolean }>;
  onUploaded: () => unknown;
  /** The in-app camera and screenshot tool are for the person reporting, not for witnesses. */
  forWitness?: boolean;
};

/** Choose or take a file, approve it, and send it in parts that survive a lost connection. */
export default function EvidenceUpload({ upload, onUploaded, forWitness }: Props) {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = evidenceText[lang];
  const c = caseText[lang];
  const capture = captureText[lang];
  const modules = useModules();
  const { busy, error, run } = useAction();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [withLocation, setWithLocation] = useState(false);
  const [sourceUrl, setSourceUrl] = useState('');
  const [approved, setApproved] = useState(false);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState<{ text: string; warning: boolean } | null>(null);

  // Pick up a screenshot prepared in the capture screen, now or before this screen was opened.
  useFocusEffect(
    useCallback(() => {
      const prepared = forWitness ? null : getPreparedEvidence();
      if (!prepared) return;
      setChoice({ file: prepared.file, prepared: true });
      setSourceUrl(prepared.sourceUrl);
      setApproved(false);
      setNotice(null);
    }, [forWitness]),
  );

  function choose(next: Choice | null) {
    if (choice?.prepared) clearPreparedEvidence();
    else if (choice) deleteCachedFile(choice.file.uri);
    setChoice(next);
    setApproved(false);
    setProgress(0);
    setNotice(null);
  }

  // The system's own picker shares only what the person chooses, so no photo permission is needed.
  const pickFromGallery = () =>
    run(async () => {
      const asset = (await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 })).assets?.[0];
      if (!asset) return;
      const type = asset.mimeType || 'image/jpeg';
      choose({ file: { uri: asset.uri, name: asset.fileName || 'evidence.jpg', type } });
    });

  const pickDocument = () =>
    run(async () => {
      const type = ['image/*', 'video/*', 'audio/*', 'application/pdf'];
      const asset = (await DocumentPicker.getDocumentAsync({ type })).assets?.[0];
      if (!asset) return;
      choose({ file: { uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/octet-stream' } });
    });

  const takePhoto = () =>
    run(async () => {
      const taken = await takeVerifiedPhoto(withLocation);
      if (taken === 'denied') setNotice({ text: t.cameraDenied, warning: true });
      else if (taken) choose(taken);
    });

  const send = () =>
    run(async () => {
      if (!choice || !approved) return;
      setNotice(null);
      const saved = await upload(choice.file, {
        approved,
        sourceUrl: sourceUrl.trim() || undefined,
        camera: choice.camera,
        onProgress: setProgress,
      });
      const mismatch = saved.sha256 !== saved.local_sha256;
      choose(null);
      setSourceUrl('');
      setNotice({
        text: mismatch ? capture.mismatch : saved.duplicate ? capture.duplicate : capture.sealed,
        warning: mismatch,
      });
      await onUploaded();
    });

  return (
    <View style={styles.container}>
      {forWitness ? null : (
        <>
          <Button icon="blur" mode="contained-tonal" onPress={() => router.navigate('/capture?from=case')}>
            {capture.open}
          </Button>
          <Text style={styles.muted}>{capture.openHint}</Text>
          {modules.verified_camera ? (
            <>
              <Button icon="camera-outline" mode="contained-tonal" onPress={takePhoto} disabled={busy}>
                {t.camera}
              </Button>
              <Text style={styles.muted}>{t.cameraNote}</Text>
              <Checkbox.Item
                label={t.addLocation}
                status={withLocation ? 'checked' : 'unchecked'}
                onPress={() => setWithLocation(!withLocation)}
              />
            </>
          ) : null}
        </>
      )}
      <View style={styles.row}>
        <Button icon="image-outline" mode="outlined" style={styles.pick} onPress={pickFromGallery} disabled={busy}>
          {t.gallery}
        </Button>
        <Button icon="file-outline" mode="outlined" style={styles.pick} onPress={pickDocument} disabled={busy}>
          {t.file}
        </Button>
      </View>
      <Text style={styles.muted}>{t.formats}</Text>

      {choice ? (
        <>
          <Text style={styles.name}>{choice.prepared ? capture.waiting : choice.file.name}</Text>
          {choice.file.type.startsWith('image/') ? (
            <Image
              source={{ uri: choice.file.uri }}
              style={styles.preview}
              resizeMode="contain"
              accessibilityLabel={capture.preview}
            />
          ) : null}
          <Button mode="text" textColor={colors.critical} onPress={() => choose(null)} disabled={busy}>
            {capture.discard}
          </Button>
          <SourceUrlField value={sourceUrl} onChangeText={setSourceUrl} />
          <Checkbox.Item
            label={c.approveUpload}
            status={approved ? 'checked' : 'unchecked'}
            onPress={() => setApproved(!approved)}
          />
          {progress > 0 ? (
            <>
              <ProgressBar progress={progress} />
              <Text style={styles.muted}>{t.sent(count(Math.floor(progress * 100), lang))}</Text>
            </>
          ) : busy ? (
            <Text style={styles.muted}>{t.preparing}</Text>
          ) : null}
          <Button
            mode="contained"
            onPress={send}
            loading={busy}
            disabled={busy || !approved || !isSourceUrl(sourceUrl)}
          >
            {c.upload}
          </Button>
        </>
      ) : null}
      <ErrorBanner message={error || (notice?.warning ? notice.text : '')} />
      {notice && !notice.warning ? <Text style={styles.success}>{notice.text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { fontSize: 12, color: colors.textMuted },
  name: { fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pick: { flexGrow: 1 },
  preview: { width: '100%', height: 260, backgroundColor: colors.background, borderRadius: 12 },
  success: { color: colors.success, backgroundColor: colors.tealLight, padding: 12, borderRadius: 12 },
});
