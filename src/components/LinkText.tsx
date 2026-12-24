import React from 'react';
import { Linking, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { colors } from '@/theme/colors';

/** Opens in the browser. Anything that is not a web address stays plain text. */
export default function LinkText({ url, label }: { url: string; label?: string }) {
  if (!/^https?:\/\//.test(url)) return <Text>{label ?? url}</Text>;
  return (
    <Text accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(url)}>
      {label ?? url}
    </Text>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.primary, textDecorationLine: 'underline', paddingVertical: 6 },
});
