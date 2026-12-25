import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PaperProvider } from 'react-native-paper';
import NewsWatcher from '@/components/NewsWatcher';
import SplashAnimation from '@/components/SplashAnimation';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CitizenAuthProvider } from '@/context/CitizenAuthContext';
import { SafetyProvider } from '@/context/SafetyContext';
import { StaffAuthProvider } from '@/context/StaffAuthContext';
import { captureText } from '@/i18n/capture.locale';
import { common } from '@/i18n/common';
import { featureText } from '@/i18n/features.locale';
import { modulesText, pagesText } from '@/i18n/modules.locale';
import { safetyText } from '@/i18n/safety.locale';
import { staffText } from '@/i18n/staff.locale';
import { vaultText } from '@/i18n/vault.locale';
import { paperTheme } from '@/theme/paperTheme';
import { colors } from '@/theme/colors';

/** Gives a screen opened from outside, such as a shared picture, the tabs to go back to. */
export const unstable_settings = { anchor: '(tabs)' };

// The phone's opening picture stays until SplashAnimation has drawn the same one.
// It must go at once: its usual slow fade would hide the start of the animation underneath.
if (Platform.OS !== 'web') {
  SplashScreen.setOptions({ duration: 30 });
  void SplashScreen.preventAutoHideAsync();
}

function Navigator() {
  const { lang } = useLanguage();
  const staff = staffText[lang];
  const features = featureText[lang];
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { color: colors.text },
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: common[lang].appName }} />
      <Stack.Screen name="citizen-auth" options={{ title: lang === 'bn' ? 'সাইন ইন' : 'Sign in' }} />
      <Stack.Screen
        name="onboarding"
        options={{ title: lang === 'bn' ? 'পরিচয় যাচাই' : 'Identity verification' }}
      />
      <Stack.Screen
        name="create-report"
        options={{ title: lang === 'bn' ? 'অভিযোগ দায়ের করুন' : 'File a report' }}
      />
      <Stack.Screen
        name="report-created"
        options={{ title: lang === 'bn' ? 'অভিযোগ সংরক্ষিত' : 'Report saved', headerBackVisible: false, gestureEnabled: false }}
      />
      <Stack.Screen name="case-detail" options={{ title: lang === 'bn' ? 'কেস বিবরণ' : 'Case detail' }} />
      <Stack.Screen
        name="witness-statement"
        options={{ title: lang === 'bn' ? 'সাক্ষী পোর্টাল' : 'Witness portal' }}
      />
      <Stack.Screen name="assistant-chat" options={{ title: lang === 'bn' ? 'সহায়ক' : 'Assistant' }} />
      <Stack.Screen
        name="support-directory"
        options={{ title: lang === 'bn' ? 'সহায়তা নির্দেশিকা' : 'Support directory' }}
      />
      <Stack.Screen name="help-guides" options={{ title: features.helpGuides }} />
      <Stack.Screen name="capture" options={{ title: captureText[lang].title }} />
      <Stack.Screen name="text-check" options={{ title: features.textCheck }} />
      <Stack.Screen name="vault" options={{ title: vaultText[lang].title }} />
      <Stack.Screen name="safety" options={{ title: safetyText[lang].title }} />
      <Stack.Screen name="connect-page" options={{ title: pagesText[lang].title }} />
      <Stack.Screen name="statistics" options={{ title: features.statistics }} />
      <Stack.Screen name="staff/login" options={{ title: lang === 'bn' ? 'স্টাফ সাইন ইন' : 'Staff sign-in' }} />
      <Stack.Screen
        name="staff/home"
        options={{ title: lang === 'bn' ? 'স্টাফ ড্যাশবোর্ড' : 'Staff dashboard', headerBackVisible: false }}
      />
      <Stack.Screen
        name="staff/reviewer-case/[caseId]"
        options={{ title: lang === 'bn' ? 'পর্যালোচনা' : 'Review case' }}
      />
      <Stack.Screen
        name="staff/police-case/[caseId]"
        options={{ title: lang === 'bn' ? 'পুলিশ কেস' : 'Police case' }}
      />
      <Stack.Screen
        name="staff/appeal/[appealId]"
        options={{ title: lang === 'bn' ? 'আপিল' : 'Appeal' }}
      />
      <Stack.Screen name="staff/password" options={{ title: features.changePassword }} />
      <Stack.Screen name="staff/admin/rules" options={{ title: features.rules }} />
      <Stack.Screen name="staff/admin/modules" options={{ title: modulesText[lang].title }} />
      <Stack.Screen name="staff/admin/automation" options={{ title: features.automation }} />
      <Stack.Screen name="staff/admin/units" options={{ title: staff.units }} />
      <Stack.Screen name="staff/admin/audit" options={{ title: staff.audit }} />
      <Stack.Screen name="staff/admin/analytics" options={{ title: staff.analytics }} />
      <Stack.Screen name="staff/admin/response-targets" options={{ title: staff.responseTargets }} />
      <Stack.Screen name="staff/admin/staff" options={{ title: staff.staffList }} />
      <Stack.Screen name="staff/admin/support" options={{ title: staff.support }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PaperProvider theme={paperTheme}>
          <LanguageProvider>
            <CitizenAuthProvider>
              <StaffAuthProvider>
                <SafetyProvider>
                  {/* The app has only a light theme, so the clock and battery must be dark. */}
                  <StatusBar style="dark" />
                  <Navigator />
                  {Platform.OS === 'web' ? null : <NewsWatcher />}
                </SafetyProvider>
              </StaffAuthProvider>
            </CitizenAuthProvider>
          </LanguageProvider>
          {Platform.OS === 'web' ? null : <SplashAnimation />}
        </PaperProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
