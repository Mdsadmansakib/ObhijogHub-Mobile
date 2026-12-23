import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { SeverityChip, StatusPill } from '@/components/StatusChip';
import { colors, radius } from '@/theme/colors';

type Props = {
  title: string;
  caption?: string;
  detail?: string;
  alert?: string;
  severity?: string;
  status?: string;
  onPress: () => void;
};

/** Tappable case card: chips sit under the title so long titles and Bangla labels both fit. */
export default function QueueRow({ title, caption, detail, alert, severity, status, onPress }: Props) {
  return (
    <View style={styles.card}>
      <TouchableRipple onPress={onPress} accessibilityRole="button">
        <View style={styles.inner}>
          <View style={styles.flex}>
            <Text variant="titleSmall">{title}</Text>
            {caption ? <Text style={styles.muted}>{caption}</Text> : null}
            {severity || status ? (
              <View style={styles.chips}>
                {severity ? <SeverityChip severity={severity} /> : null}
                {status ? <StatusPill status={status} /> : null}
              </View>
            ) : null}
            {detail ? <Text style={styles.muted}>{detail}</Text> : null}
            {alert ? <Text style={styles.alert}>{alert}</Text> : null}
          </View>
          <Icon source="chevron-right" size={22} color={colors.textMuted} />
        </View>
      </TouchableRipple>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 },
  flex: { flex: 1, gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 2 },
  muted: { color: colors.textMuted, fontSize: 12 },
  alert: { color: colors.critical, fontSize: 13, fontWeight: '700' },
});
