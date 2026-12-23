import React from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';

type Props = {
  children: React.ReactNode;
  scroll?: boolean;
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
};

/**
 * Standard page wrapper: keyboard handling, bottom safe area, consistent background/padding.
 * The top safe area belongs to the stack header, or to the tab navigator's `sceneStyle`.
 */
export default function ScreenContainer({ children, scroll = true, style, contentContainerStyle }: Props) {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const body = scroll ? (
    <ScrollView
      style={[styles.container, style]}
      contentContainerStyle={[styles.content, { paddingBottom: 32 + insets.bottom }, contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.container, styles.content, { paddingBottom: 12 + insets.bottom }, style, contentContainerStyle]}>
      {children}
    </View>
  );

  // Android is edge-to-edge, so the window no longer resizes for the keyboard: both platforms need padding.
  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={headerHeight}>
      {body}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 780, alignSelf: 'center' },
});
