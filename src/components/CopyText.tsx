import React from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';
import { useLanguage } from '@/context/LanguageContext';
import { useCopy } from '@/hooks/useCopy';
import { common } from '@/i18n/common';
import { colors } from '@/theme/colors';

type Props = {
  /** What is copied, and shown unless `children` is given. */
  value: string;
  /** Names the value for a screen reader. */
  label: string;
  children?: React.ReactNode;
};

/** A small ID, number or code with a copy button beside it. */
export default function CopyText({ value, label, children }: Props) {
  const { lang } = useLanguage();
  const { copied, copy } = useCopy(value);
  return (
    <View style={styles.row}>
      <Text selectable style={styles.text}>
        {children ?? value}
      </Text>
      <IconButton
        size={18}
        style={styles.button}
        icon={copied ? 'check' : 'content-copy'}
        iconColor={copied ? colors.success : colors.primary}
        accessibilityLabel={copied ? common[lang].copySuccess : `${common[lang].copy}: ${label}`}
        onPress={copy}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flexShrink: 1, color: colors.textMuted, fontSize: 13 },
  button: { margin: 0 },
});
