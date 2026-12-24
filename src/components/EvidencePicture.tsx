import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { evidenceText } from '@/i18n/evidence.locale';
import { deleteCachedFile } from '@/storage/privateFiles';
import { colors } from '@/theme/colors';

type Props = { load: () => Promise<string>; sensitive: boolean };

/** Shows a stored picture on request. A sensitive one stays blurred until a second tap. */
export default function EvidencePicture({ load, sensitive }: Props) {
  const { lang } = useLanguage();
  const t = evidenceText[lang];
  const { busy, error, run } = useAction();
  const [uri, setUri] = useState('');
  const [covered, setCovered] = useState(sensitive);

  useEffect(() => () => { if (uri) deleteCachedFile(uri); }, [uri]);

  if (!uri) {
    return (
      <>
        <Button
          compact
          mode="outlined"
          icon="eye-outline"
          loading={busy}
          disabled={busy}
          onPress={() => run(async () => setUri(await load()))}
        >
          {t.show}
        </Button>
        <ErrorBanner message={error} />
      </>
    );
  }
  return (
    <View style={styles.container}>
      <Image
        source={{ uri }}
        style={styles.image}
        resizeMode="contain"
        blurRadius={covered ? 25 : 0}
        accessibilityLabel={covered ? t.covered : t.picture}
      />
      {covered ? (
        <>
          <Text style={styles.muted}>{t.covered}</Text>
          <Button compact mode="text" onPress={() => setCovered(false)}>
            {t.uncover}
          </Button>
        </>
      ) : null}
      <Button
        compact
        mode="text"
        onPress={() => {
          setUri('');
          setCovered(sensitive);
        }}
      >
        {t.hide}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  image: { width: '100%', height: 240, borderRadius: 12, backgroundColor: colors.background, overflow: 'hidden' },
  muted: { fontSize: 12, color: colors.textMuted },
});
