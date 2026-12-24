import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSegments } from 'expo-router';
import { Button } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '@/context/LanguageContext';
import { useQuickExit } from '@/hooks/useQuickExit';
import { common } from '@/i18n/common';
import { safetyText } from '@/i18n/safety.locale';
import { colors } from '@/theme/colors';

/** Helplines and quick exit, on every screen. Works without a connection. */
export default function SafetyBar() {
  const { lang } = useLanguage();
  const t = safetyText[lang];
  const insets = useSafeAreaInsets();
  const inTabs = (useSegments() as string[])[0] === '(tabs)';
  const quickExit = useQuickExit();

  return (
    // The tab bar already keeps clear of the bottom edge.
    <View style={[styles.bar, { paddingBottom: inTabs ? 4 : 4 + insets.bottom }]} accessibilityLabel={t.bar}>
      {(['999', '109'] as const).map((number) => (
        <Button
          key={number}
          compact
          icon="phone"
          textColor={colors.critical}
          accessibilityLabel={`${common[lang].call} ${number}`}
          onPress={() => Linking.openURL(`tel:${number}`)}
        >
          {lang === 'bn' ? Number(number).toLocaleString('bn-BD') : number}
        </Button>
      ))}
      <View style={styles.space} />
      <Button compact icon="exit-run" textColor={colors.text} onPress={quickExit}>
        {t.exit}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingHorizontal: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  space: { flex: 1 },
});
