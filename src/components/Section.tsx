import React from 'react';
import { StyleSheet, View } from 'react-native';
import { List } from 'react-native-paper';
import { colors, radius } from '@/theme/colors';

type Props = {
  title: string;
  icon: string;
  children: React.ReactNode;
  expanded?: boolean;
  onPress?: () => void;
};

/** Collapsible card. Uncontrolled unless `expanded` is given. */
export default function Section({ title, icon, children, expanded, onPress }: Props) {
  return (
    <View style={styles.card}>
      <List.Accordion
        title={title}
        titleNumberOfLines={2}
        titleStyle={styles.title}
        style={styles.header}
        left={(props) => <List.Icon {...props} icon={icon} />}
        expanded={expanded}
        onPress={onPress}
      >
        {/* The accordion indents its direct children to line up with the icon; opt out of that. */}
        <View style={styles.body}>{children}</View>
      </List.Accordion>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  header: { backgroundColor: colors.surface, paddingVertical: 4 },
  title: { fontWeight: '600' },
  body: { paddingLeft: 16, paddingRight: 16, paddingBottom: 16, gap: 10 },
});
