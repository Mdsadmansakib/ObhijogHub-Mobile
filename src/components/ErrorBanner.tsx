import React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { colors } from '../theme/colors';

export default function ErrorBanner({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={styles.text}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    color: colors.critical,
    backgroundColor: colors.criticalLight,
    padding: 12,
    borderRadius: 12,
    fontSize: 14,
  },
});
