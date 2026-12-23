import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useLanguage } from '@/context/LanguageContext';
import { colors, radius } from '@/theme/colors';

/** Numbered steps, for sequences where the order matters. */
export default function Steps({ items }: { items: readonly string[] }) {
  const { lang } = useLanguage();
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        <View key={item} style={styles.row}>
          <View style={styles.badge}>
            <Text style={styles.number}>{(index + 1).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB')}</Text>
          </View>
          <Text variant="bodyMedium" style={styles.text}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.tealLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { color: colors.teal, fontWeight: '700' },
  text: { flex: 1 },
});
