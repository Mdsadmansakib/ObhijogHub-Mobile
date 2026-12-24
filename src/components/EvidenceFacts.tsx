import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import type { CameraDetails, EvidenceFacts as Facts } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { evidenceText } from '@/i18n/evidence.locale';
import { count } from '@/i18n/features.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

/** When a file was sealed, whether it was scanned, and what the in-app camera recorded. */
export default function EvidenceFacts({ item }: { item: Facts }) {
  const { lang } = useLanguage();
  const t = evidenceText[lang];
  const trusted = item.trusted_timestamp_at;
  const { camera } = item;

  function place(details: CameraDetails) {
    if (details.location === 'off') return t.locationOff;
    if (details.location === 'not_allowed') return t.locationDenied;
    if (details.latitude === null || details.longitude === null) return t.locationUnavailable;
    const accuracy =
      details.accuracy_metres === null ? '' : ` (${t.accuracy(count(Math.round(details.accuracy_metres), lang))})`;
    return `${details.latitude.toFixed(5)}, ${details.longitude.toFixed(5)}${accuracy}`;
  }

  const lines = [
    trusted ? t.trustedTime(dateTime(trusted, lang)) : t.noTrustedTime,
    item.malware_scan_status?.startsWith('scanned') ? t.scanned : t.notScanned,
    camera ? t.takenInApp(dateTime(camera.captured_at, lang)) : '',
    camera ? `${t.device}: ${camera.device}, ${camera.system}` : '',
    camera ? `${t.place}: ${place(camera)}` : '',
  ].filter(Boolean);

  return (
    <View>
      {lines.map((line) => (
        <Text key={line} style={styles.muted}>
          {line}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ muted: { fontSize: 12, color: colors.textMuted } });
