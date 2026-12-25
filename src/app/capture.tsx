import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Text } from 'react-native-paper';
import CopyText from '@/components/CopyText';
import CaptureFrame from '@/components/CaptureFrame';
import type { CaptureFrameHandle, CaptureMessage, LoadMessage } from '@/components/CaptureFrame.types';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import { API_URL } from '@/config';
import { useLanguage } from '@/context/LanguageContext';
import { useStartReport } from '@/hooks/useStartReport';
import { captureText } from '@/i18n/capture.locale';
import { clearPreparedEvidence, getPreparedEvidence, setPreparedEvidence } from '@/storage/preparedEvidence';
import { colors } from '@/theme/colors';
import { readAsDataUrl, savePng } from '@/utils/captureFiles';

const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/** The page loads about 1 MB at first. If it says nothing for this long, something is wrong. */
const LOAD_TIMEOUT_MS = 20000;

/** What another app shared, or null if it cannot be used here. */
async function readShare(): Promise<LoadMessage | null> {
  const [shared] = Sharing.getSharedPayloads();
  if (!shared?.value) return null;
  if (shared.shareType === 'url' || shared.shareType === 'text') {
    const text = shared.value.trim();
    const url = /https?:\/\/\S+/.exec(text)?.[0];
    return { type: 'load', shared: true, url, text: url === text ? undefined : text };
  }
  if (shared.shareType !== 'image') return null;
  const type = PICTURE_TYPES.includes(shared.mimeType ?? '') ? shared.mimeType! : 'image/jpeg';
  return { type: 'load', shared: true, image: await readAsDataUrl(shared.value, type) };
}

/**
 * `from=case` returns to the open case when finished. `shared` is set by `+native-intent.ts` and
 * changes with every share, so a second one is read even while this screen is already open.
 */
export default function CaptureScreen() {
  const router = useRouter();
  const { from, shared } = useLocalSearchParams<{ from?: string; shared?: string }>();
  const { lang } = useLanguage();
  const t = captureText[lang];
  const startReport = useStartReport();
  const frame = useRef<CaptureFrameHandle>(null);
  const ready = useRef(false);
  const waiting = useRef<LoadMessage[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [prepared, setPrepared] = useState(() => (from === 'case' || shared ? null : getPreparedEvidence()));

  const deliver = useCallback((message: LoadMessage) => {
    if (ready.current) frame.current?.send(message);
    else waiting.current.push(message);
  }, []);

  const restart = useCallback(() => {
    ready.current = false;
    setPrepared(null);
    setFailed(false);
    setError('');
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!shared || Platform.OS === 'web') return;
    let live = true;
    (async () => {
      let message: LoadMessage | null = null;
      try {
        message = await readShare();
      } catch {
        // Reported below, like an unsupported file.
      }
      Sharing.clearSharedPayloads();
      if (!live) return;
      // A finished picture may be on screen; the new share needs the page again.
      setPrepared(null);
      setError(message ? '' : captureText[lang].shareUnsupported);
      if (message) deliver(message);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a language change must not read the share again
  }, [shared, deliver]);

  const showsPage = !prepared && !failed;
  useEffect(() => {
    if (!showsPage) {
      ready.current = false;
      return;
    }
    const timer = setTimeout(() => {
      if (!ready.current) setFailed(true);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [showsPage, attempt]);

  async function pick() {
    setError('');
    try {
      // This fails when the gallery still lists a picture that has been deleted.
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      const asset = result.assets?.[0];
      if (!asset) return;
      deliver({ type: 'load', image: await readAsDataUrl(asset.uri, asset.mimeType || 'image/jpeg') });
    } catch {
      setError(t.pictureError);
    }
  }

  async function finish(base64: string, sourceUrl: string | null) {
    setError('');
    try {
      const saved = { ...(await savePng(base64)), sourceUrl: sourceUrl ?? '' };
      setPreparedEvidence(saved);
      if (from === 'case' && router.canGoBack()) router.back();
      else setPrepared(saved);
    } catch {
      setError(t.saveError);
    }
  }

  function onMessage(message: CaptureMessage) {
    if (message.type === 'ready') {
      ready.current = true;
      waiting.current.splice(0).forEach((item) => frame.current?.send(item));
    } else if (message.type === 'pick') void pick();
    else if (message.type === 'done') void finish(message.data, message.sourceUrl);
  }

  if (prepared) {
    return (
      <ScreenContainer>
        <Panel>
          <Text variant="titleLarge">{t.readyTitle}</Text>
          <Text>{t.readyBody}</Text>
          <Image
            source={{ uri: prepared.file.uri }}
            style={styles.preview}
            resizeMode="contain"
            accessibilityLabel={t.preview}
          />
          <CopyText value={prepared.sha256} label={t.hash}>{`${t.hash}: ${prepared.sha256}`}</CopyText>
          <Button mode="contained" onPress={() => router.navigate('/track')}>
            {t.openCase}
          </Button>
          <Button mode="outlined" onPress={startReport}>
            {t.startReport}
          </Button>
          <Button
            mode="text"
            textColor={colors.critical}
            onPress={() => {
              clearPreparedEvidence();
              restart();
            }}
          >
            {t.discard}
          </Button>
        </Panel>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll={false} style={styles.page}>
      {error ? (
        <View style={styles.notice}>
          <ErrorBanner message={error} />
        </View>
      ) : null}
      {failed ? (
        <View style={styles.notice}>
          <ErrorBanner message={t.loadError} />
          <Button mode="contained" onPress={restart}>
            {t.retry}
          </Button>
        </View>
      ) : (
        <CaptureFrame
          key={attempt}
          ref={frame}
          url={`${API_URL}/capture/?lang=${lang}`}
          onMessage={onMessage}
          onError={() => setFailed(true)}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 0, paddingTop: 0, gap: 0 },
  notice: { padding: 16, gap: 12 },
  preview: { width: '100%', height: 320, backgroundColor: colors.background, borderRadius: 12 },
  muted: { color: colors.textMuted, fontSize: 12 },
});
