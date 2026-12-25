import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, TextInput } from 'react-native-paper';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { districtLabel, districts } from '@/i18n/districts';
import { featureText } from '@/i18n/features.locale';
import { colors } from '@/theme/colors';

type Props = { value: string; onChange: (value: string) => void; label?: string };

/** Type part of a name in either language, then tap the district. */
export default function DistrictField({ value, onChange, label }: Props) {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = term
    ? districts.filter(([en, bn]) => en.toLowerCase().includes(term) || bn.includes(term)).slice(0, 6)
    : [];

  if (value) {
    return (
      <TextField
        label={label ?? t.district}
        value={districtLabel(value, lang)}
        editable={false}
        right={<TextInput.Icon icon="close" accessibilityLabel={t.clear} onPress={() => onChange('')} />}
      />
    );
  }
  return (
    <View style={styles.container}>
      <TextField label={label ?? t.district} value={query} onChangeText={setQuery} placeholder={t.districtHint} />
      {matches.length ? (
        <View style={styles.row}>
          {matches.map(([name]) => (
            <Chip
              key={name}
              mode="outlined"
              style={styles.chip}
              onPress={() => {
                onChange(name);
                setQuery('');
              }}
            >
              {districtLabel(name, lang)}
            </Chip>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.surface },
});
