import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useLanguage } from '../context/LanguageContext';
import { common } from '../i18n/common';
import { colors, radius } from '../theme/colors';

/** Helpline reminder with full-size call buttons. */
export default function EmergencyBanner() {
  const { lang } = useLanguage();
  const t = common[lang];
  return (
    <View style={styles.container}>
      <Text variant="titleSmall" style={styles.title}>
        {t.emergencyHelp}
      </Text>
      <Text style={styles.body}>{t.emergencyBody}</Text>
      <View style={styles.links}>
        {(['999', '109'] as const).map((number) => (
          <Button
            key={number}
            mode="contained"
            icon="phone"
            buttonColor={colors.critical}
            style={styles.call}
            accessibilityLabel={`${t.call} ${number}`}
            onPress={() => Linking.openURL(`tel:${number}`)}
          >
            {number}
          </Button>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.criticalLight, borderRadius: radius.panel, padding: 16, gap: 6 },
  title: { color: colors.critical },
  body: { color: colors.text, fontSize: 13 },
  links: { flexDirection: 'row', gap: 10, marginTop: 6 },
  call: { flex: 1 },
});
