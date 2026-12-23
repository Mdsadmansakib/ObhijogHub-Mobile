import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useLanguage } from '../context/LanguageContext';
import { statusLabel } from '../i18n/statusLabels';
import { colors, severityColor } from '../theme/colors';

export function SeverityChip({ severity }: { severity: string }) {
  const { lang } = useLanguage();
  const background = severityColor(severity);
  return (
    <View style={[styles.chip, { backgroundColor: background }]}>
      <Text style={styles.chipText}>{statusLabel(severity, lang)}</Text>
    </View>
  );
}

export function StatusPill({ status }: { status: string }) {
  const { lang } = useLanguage();
  return (
    <View style={[styles.chip, styles.neutral]}>
      <Text style={[styles.chipText, { color: colors.text }]}>{statusLabel(status, lang)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 999 },
  neutral: { backgroundColor: colors.primaryLight },
  chipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
});
