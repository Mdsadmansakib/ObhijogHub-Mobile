import React from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { useHeaderHeight } from 'expo-router/react-navigation';
import SafetyBar from './SafetyBar';
import { colors } from '../theme/colors';

type Props = {
  children: React.ReactNode;
  scroll?: boolean;
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
};

/**
 * Standard page wrapper: keyboard handling, helplines and quick exit, consistent background/padding.
 * The top safe area belongs to the stack header, or to the tab navigator's `sceneStyle`.
 */
export default function ScreenContainer({ children, scroll = true, style, contentContainerStyle }: Props) {
  const headerHeight = useHeaderHeight();
  const body = scroll ? (
    <ScrollView
      style={[styles.container, style]}
      contentContainerStyle={[styles.content, styles.scrollEnd, contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.container, styles.content, style, contentContainerStyle]}>
      {children}
    </View>
  );

  // Android is edge-to-edge, so the window no longer resizes for the keyboard: both platforms need padding.
  return (
    <View style={styles.flex}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={headerHeight}>
        {body}
      </KeyboardAvoidingView>
      <SafetyBar />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  scrollEnd: { paddingBottom: 32 },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 780, alignSelf: 'center' },
});
