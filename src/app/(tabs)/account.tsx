import React from 'react';
import { StyleSheet } from 'react-native';
import { Button, List, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { common } from '@/i18n/common';
import { colors } from '@/theme/colors';

export default function AccountScreen() {
  const router = useRouter();
  const { lang, toggle } = useLanguage();
  const t = common[lang];
  const { session, logout } = useCitizenAuth();

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}</Text>

      {session ? (
        <>
          <Text style={styles.email}>{session.email}</Text>
          <Text style={styles.meta}>
            {session.onboarding_required
              ? lang === 'bn'
                ? 'পরিচয় যাচাই অসম্পূর্ণ'
                : 'Identity verification incomplete'
              : lang === 'bn'
                ? 'পরিচয় যাচাইকৃত'
                : 'Identity verified'}
          </Text>
          <Button mode="outlined" onPress={() => logout()} style={styles.spaced}>
            {t.signOut}
          </Button>
        </>
      ) : (
        <Button
          mode="contained"
          onPress={() => router.navigate({ pathname: '/citizen-auth', params: { intent: 'report' } })}
          style={styles.spaced}
        >
          {t.signIn}
        </Button>
      )}

      <Panel style={styles.menu}>
        <List.Item
          title={lang === 'bn' ? 'সাক্ষী পোর্টাল' : 'Witness portal'}
          left={(props) => <List.Icon {...props} icon="account-eye-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
          onPress={() => router.navigate('/witness-statement')}
        />
        <List.Item
          title={lang === 'bn' ? 'সহায়ক চ্যাট' : 'Assistant chat'}
          left={(props) => <List.Icon {...props} icon="chat-question-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
          onPress={() => router.navigate('/assistant-chat')}
        />
        <List.Item
          title={lang === 'bn' ? 'সহায়তা নির্দেশিকা' : 'Support directory'}
          left={(props) => <List.Icon {...props} icon="phone-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
          onPress={() => router.navigate('/support-directory')}
        />
        <List.Item
          title={lang === 'bn' ? 'স্টাফ/অফিসার সাইন ইন' : 'Staff / officer sign-in'}
          left={(props) => <List.Icon {...props} icon="shield-account-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-right" />}
          onPress={() => router.navigate('/staff/login')}
        />

        <List.Item
          title={lang === 'bn' ? 'ভাষা' : 'Language'}
          left={(props) => <List.Icon {...props} icon="translate" />}
          right={() => <Text style={styles.link}>{t.switchLang}</Text>}
          onPress={toggle}
        />
      </Panel>

      <Text style={styles.footer}>{t.prototype}</Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  email: { fontWeight: '700', marginTop: 4 },
  meta: { color: colors.textMuted, fontSize: 12 },
  spaced: { marginTop: 10 },
  menu: { padding: 0, paddingVertical: 4, gap: 0, marginTop: 8 },
  link: { color: colors.primary, fontWeight: '700', alignSelf: 'center' },
  footer: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 16 },
});
