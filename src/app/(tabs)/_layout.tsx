import React from 'react';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLanguage } from '@/context/LanguageContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme/colors';

export default function TabsLayout() {
  const { lang } = useLanguage();

  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // These screens have no header, so the scene itself keeps content out from under the status bar.
        sceneStyle: { paddingTop: insets.top, backgroundColor: colors.background },
        tabBarHideOnKeyboard: true,
        // Bangla marks sit above and below the line; the default height and leading clip them.
        tabBarStyle: { height: 64 + insets.bottom, backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 18 },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: lang === 'bn' ? 'হোম' : 'Home',
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="home-outline" color={String(color)} size={size} />,
        }}
      />
      <Tabs.Screen
        name="report"
        options={{
          title: lang === 'bn' ? 'অভিযোগ' : 'Report',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="file-document-edit-outline" color={String(color)} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="track"
        options={{
          title: lang === 'bn' ? 'ট্র্যাক' : 'Track',
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="magnify" color={String(color)} size={size} />,
        }}
      />
      <Tabs.Screen
        name="exposure"
        options={{
          title: lang === 'bn' ? 'এক্সপোজার' : 'Exposure',
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="shield-search" color={String(color)} size={size} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="account-circle-outline" color={String(color)} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
