import { MD3LightTheme } from 'react-native-paper';
import { colors } from './colors';

const { fonts } = MD3LightTheme;

// Every MD3 colour role a component on screen can reach is mapped here: anything left at the
// default shows up as Material's stock purple (selected segments, chips, checkboxes, elevation).
export const paperTheme = {
  ...MD3LightTheme,
  roundness: 3,
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.primary,
    onPrimary: '#FFFFFF',
    primaryContainer: colors.primaryLight,
    onPrimaryContainer: colors.primaryDark,
    secondary: colors.teal,
    onSecondary: '#FFFFFF',
    secondaryContainer: colors.primaryLight,
    onSecondaryContainer: colors.primaryDark,
    tertiary: colors.accent,
    background: colors.background,
    onBackground: colors.text,
    surface: colors.surface,
    onSurface: colors.text,
    surfaceVariant: '#E3F1EF',
    onSurfaceVariant: colors.textMuted,
    outline: colors.outline,
    outlineVariant: colors.border,
    error: colors.critical,
    errorContainer: colors.criticalLight,
    onErrorContainer: colors.critical,
    elevation: {
      level0: 'transparent',
      level1: colors.surface,
      level2: colors.surface,
      level3: colors.surface,
      level4: colors.surface,
      level5: colors.surface,
    },
  },
  // Bangla glyphs carry marks above and below the line, so they need more leading than MD3 allows.
  fonts: {
    ...fonts,
    headlineMedium: { ...fonts.headlineMedium, fontWeight: '700' as const, lineHeight: 40 },
    headlineSmall: { ...fonts.headlineSmall, fontWeight: '700' as const, lineHeight: 34 },
    titleLarge: { ...fonts.titleLarge, fontWeight: '700' as const, lineHeight: 32 },
    titleMedium: { ...fonts.titleMedium, fontWeight: '700' as const, letterSpacing: 0, lineHeight: 26 },
    titleSmall: { ...fonts.titleSmall, fontWeight: '700' as const, letterSpacing: 0, lineHeight: 22 },
    bodyLarge: { ...fonts.bodyLarge, letterSpacing: 0, lineHeight: 26 },
    bodyMedium: { ...fonts.bodyMedium, letterSpacing: 0, lineHeight: 22 },
    labelLarge: { ...fonts.labelLarge, letterSpacing: 0, lineHeight: 22 },
  },
};
