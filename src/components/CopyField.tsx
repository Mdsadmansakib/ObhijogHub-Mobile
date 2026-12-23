import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';
import * as Clipboard from 'expo-clipboard';
import { useLanguage } from '@/context/LanguageContext';
import { common } from '@/i18n/common';
import { colors, radius } from '@/theme/colors';

/** A one-time value the user must keep: selectable, with an explicit copy button and inline feedback. */
export default function CopyField({ label, value }: { label: string; value: string }) {
  const { lang } = useLanguage();
  const [copied, setCopied] = useState(false);

  async function copy() {
    await Clipboard.setStringAsync(value);
    setCopied(true);
  }

  return (
    <View style={styles.box}>
      <View style={styles.flex}>
        <Text style={styles.label}>{label}</Text>
        <Text selectable style={styles.value}>
          {value}
        </Text>
        {copied ? (
          <Text style={styles.copied} accessibilityLiveRegion="polite">
            {common[lang].copySuccess}
          </Text>
        ) : null}
      </View>
      <IconButton
        icon={copied ? 'check' : 'content-copy'}
        iconColor={colors.primary}
        accessibilityLabel={`${common[lang].copy}: ${label}`}
        onPress={copy}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radius.control,
    paddingLeft: 14,
    paddingVertical: 10,
  },
  flex: { flex: 1 },
  label: { color: colors.textMuted, fontSize: 13 },
  value: { fontSize: 17, fontWeight: '700', color: colors.text },
  copied: { color: colors.success, fontSize: 12 },
});
