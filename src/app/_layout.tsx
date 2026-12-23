import React from 'react';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PaperProvider } from 'react-native-paper';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { CitizenAuthProvider } from '@/context/CitizenAuthContext';
import { StaffAuthProvider } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { paperTheme } from '@/theme/paperTheme';
import { colors } from '@/theme/colors';

function Navigator() {
  const { lang } = useLanguage();
  const staff = staffText[lang];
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
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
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
                <Navigator />
              </StaffAuthProvider>
            </CitizenAuthProvider>
          </LanguageProvider>
        </PaperProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
