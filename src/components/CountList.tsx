import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import Panel from '@/components/Panel';
import { useLanguage } from '@/context/LanguageContext';
import { count, featureText } from '@/i18n/features.locale';

type Props = { title: string; counts: Record<string, number>; label: (key: string) => string };

/** Named totals, largest first. */
export default function CountList({ title, counts, label }: Props) {
  const { lang } = useLanguage();
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return (
    <Panel>
      <Text variant="titleMedium">{title}</Text>
      {rows.length ? (
        rows.map(([key, value]) => (
          <View key={key} style={styles.row}>
            <Text style={styles.flex}>{label(key)}</Text>
            <Text style={styles.value}>{count(value, lang)}</Text>
          </View>
        ))
      ) : (
        <Text>{featureText[lang].notEnough}</Text>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingVertical: 2 },
  flex: { flex: 1 },
  value: { fontWeight: '700' },
});
