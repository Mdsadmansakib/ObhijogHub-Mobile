import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip } from 'react-native-paper';
import { colors } from '@/theme/colors';

type Props<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
};

/** Single choice that wraps, for option sets too wide for segmented buttons on a phone. */
export default function ChoiceChips<T extends string>({ value, onChange, options }: Props<T>) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Chip
            key={option.value}
            mode="outlined"
            selected={selected}
            showSelectedCheck={false}
            accessibilityRole="radio"
            onPress={() => onChange(option.value)}
            style={selected ? styles.selected : styles.chip}
            textStyle={selected ? styles.selectedText : styles.text}
          >
            {option.label}
          </Chip>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.surface, borderColor: colors.outline },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { color: colors.text },
  selectedText: { color: '#FFFFFF', fontWeight: '700' },
});
