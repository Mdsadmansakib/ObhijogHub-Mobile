import React from 'react';
import { StyleSheet } from 'react-native';
import { TextInput } from 'react-native-paper';
import type { TextInputProps } from 'react-native-paper';
import { colors, radius } from '@/theme/colors';

/** Paper's outlined input with the project's shape. `numberOfLines` sets a real minimum height. */
export default function TextField({ outlineStyle, contentStyle, style, ...props }: TextInputProps) {
  const lines = props.multiline ? (props.numberOfLines ?? 3) : 0;
  return (
    <TextInput
      mode="outlined"
      // Paper draws the label but does not tell screen readers about it.
      accessibilityLabel={typeof props.label === 'string' ? props.label : props.placeholder}
      {...props}
      style={[styles.input, style]}
      outlineStyle={[styles.outline, outlineStyle]}
      contentStyle={[lines ? { minHeight: lines * 24 + 24, textAlignVertical: 'top' } : null, contentStyle]}
    />
  );
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.surface },
  outline: { borderRadius: radius.control },
});
