import React, { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useFocusEffect, useRouter } from 'expo-router';
import { citizenApi } from '@/api';
import ContactCheck from '@/components/ContactCheck';
import MenuItem from '@/components/MenuItem';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useModules } from '@/hooks/useModules';
import { common } from '@/i18n/common';
import { featureText } from '@/i18n/features.locale';
import { pagesText } from '@/i18n/modules.locale';
import { safetyText } from '@/i18n/safety.locale';
import { vaultText } from '@/i18n/vault.locale';
import { colors } from '@/theme/colors';

export default function AccountScreen() {
  const router = useRouter();
  const { lang, toggle } = useLanguage();
  const t = common[lang];
  const f = featureText[lang];
  const { session, logout } = useCitizenAuth();
  const { session: staff } = useStaffAuth();
  const modules = useModules();
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof citizenApi.me>> | null>(null);
  const token = session?.token;

  const loadProfile = useCallback(async () => {
    if (token) setProfile(await citizenApi.me(token));
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      // The rest of this screen works without it, so a lost connection is not an error here.
      loadProfile().catch(() => undefined);
    }, [loadProfile]),
  );

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}</Text>

      {session ? (
        <>
          <Text style={styles.email}>{session.email}</Text>
          {profile?.phone_verified ? <Text style={styles.meta}>{f.phoneVerified}</Text> : null}
          {profile?.national_id_enabled ? (
            <>
              <Text style={styles.meta}>{profile.identity_verified ? f.identityVerified : f.identityNotVerified}</Text>
              {profile.identity_verified ? null : (
                <Button mode="contained-tonal" onPress={() => router.navigate('/onboarding')} style={styles.spaced}>
                  {f.verifyIdentity}
                </Button>
              )}
            </>
          ) : null}
          {profile && !profile.phone_verified ? (
            <Panel style={styles.spaced}>
              <Text variant="titleSmall">{f.verifyPhone}</Text>
              <Text style={styles.meta}>{f.verifyPhoneNote}</Text>
              <ContactCheck
                kind="phone"
                start={(phone) => citizenApi.startPhone(phone, session.token)}
                verify={async (challengeId, code) => {
                  await citizenApi.verifyPhone(challengeId, code, session.token);
                  await loadProfile();
                }}
              />
            </Panel>
          ) : null}
          <Button mode="outlined" onPress={() => logout()} style={styles.spaced}>
            {t.signOut}
          </Button>
        </>
      ) : (
        <Button
          mode="contained"
          onPress={() => router.navigate({ pathname: '/citizen-auth', params: { intent: 'account' } })}
          style={styles.spaced}
        >
          {t.signIn}
        </Button>
      )}
      {session ? null : <Text style={styles.meta}>{f.accountOptional}</Text>}

      <Panel style={styles.menu}>
        <MenuItem title={safetyText[lang].title} icon="shield-lock-outline" onPress={() => router.navigate('/safety')} />
        <MenuItem title={vaultText[lang].title} icon="safe" onPress={() => router.navigate('/vault')} />
        <MenuItem title={f.helpGuides} icon="lifebuoy" onPress={() => router.navigate('/help-guides')} />
        <MenuItem title={f.textCheck} icon="text-search" onPress={() => router.navigate('/text-check')} />
        <MenuItem title={lang === 'bn' ? 'সাক্ষী পোর্টাল' : 'Witness portal'} icon="account-eye-outline" onPress={() => router.navigate('/witness-statement')} />
        <MenuItem title={lang === 'bn' ? 'সহায়ক চ্যাট' : 'Assistant chat'} icon="chat-question-outline" onPress={() => router.navigate('/assistant-chat')} />
        <MenuItem title={lang === 'bn' ? 'সহায়তা নির্দেশিকা' : 'Support directory'} icon="phone-outline" onPress={() => router.navigate('/support-directory')} />
        {modules.public_dashboard ? (
          <MenuItem title={f.statistics} icon="chart-bar" onPress={() => router.navigate('/statistics')} />
        ) : null}
        {modules.connect_page ? (
          <MenuItem title={pagesText[lang].title} icon="facebook" onPress={() => router.navigate('/connect-page')} />
        ) : null}
        {staff ? (
          <MenuItem title={lang === 'bn' ? 'স্টাফ ড্যাশবোর্ড' : 'Staff dashboard'} icon="shield-account-outline" onPress={() => router.navigate('/staff/home')} />
        ) : (
          <MenuItem title={lang === 'bn' ? 'স্টাফ/অফিসার সাইন ইন' : 'Staff / officer sign-in'} icon="shield-account-outline" onPress={() => router.navigate('/staff/login')} />
        )}

        <MenuItem title={lang === 'bn' ? 'ভাষা' : 'Language'} icon="translate" right={<Text style={styles.link}>{t.switchLang}</Text>} onPress={toggle} />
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
