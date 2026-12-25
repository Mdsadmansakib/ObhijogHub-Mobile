import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { common } from '@/i18n/common';
import { colors } from '@/theme/colors';

type Props = {
  label: string;
  /** Resolves to true when the file was certainly saved. */
  download: () => Promise<boolean>;
  mode?: 'contained' | 'outlined';
  disabled?: boolean;
};

/** Saves a PDF and says when it is done. */
export default function DownloadButton({ label, download, mode = 'outlined', disabled = false }: Props) {
  const { lang } = useLanguage();
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  return (
    <View style={styles.container}>
      <Button
        mode={mode}
        icon="file-download-outline"
        loading={busy}
        disabled={busy || disabled}
        onPress={() => {
          setSaved(false);
          return run(async () => setSaved(await download()));
        }}
      >
        {label}
      </Button>
      {saved ? (
        <Text style={styles.saved} accessibilityLiveRegion="polite">
          {common[lang].fileSaved}
        </Text>
      ) : null}
      <ErrorBanner message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  saved: { color: colors.success, fontSize: 13 },
});
