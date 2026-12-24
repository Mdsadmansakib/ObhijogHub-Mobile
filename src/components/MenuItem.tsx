import React from 'react';
import { List } from 'react-native-paper';

type Props = { title: string; icon: string; onPress: () => void; right?: React.ReactNode };

/** A row that opens another screen, announced as a button by screen readers. */
export default function MenuItem({ title, icon, onPress, right }: Props) {
  return (
    <List.Item
      title={title}
      titleNumberOfLines={2}
      accessibilityRole="button"
      accessibilityLabel={title}
      left={(props) => <List.Icon {...props} icon={icon} />}
      right={(props) => right ?? <List.Icon {...props} icon="chevron-right" />}
      onPress={onPress}
    />
  );
}
