import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Switch, Text } from 'react-native-paper';
import { colors } from '@/theme/colors';

type Props = {
  label: string;
  note?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

/** A setting with its explanation and an on/off switch. */
export default function SwitchRow({ label, note, value, onChange, disabled }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Text variant="titleSmall">{label}</Text>
        {note ? <Text style={styles.muted}>{note}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  muted: { color: colors.textMuted, fontSize: 12 },
});
