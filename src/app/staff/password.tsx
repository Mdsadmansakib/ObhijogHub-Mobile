import React, { useState } from 'react';
import { Alert, Platform } from 'react-native';
import { Button } from 'react-native-paper';
import { Redirect, useRouter } from 'expo-router';
import { staffApi } from '@/api';
import ErrorBanner from '@/components/ErrorBanner';
import LoadingView from '@/components/LoadingView';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useAction } from '@/hooks/useAction';
import { featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';

export default function StaffPasswordScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = featureText[lang];
  const { session, loading, logout } = useStaffAuth();
  const { busy, error, run } = useAction();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [code, setCode] = useState('');

  if (!session && loading) return <LoadingView />;
  if (!session) return <Redirect href="/staff/login" />;
  const { token } = session;

  async function save() {
    const done = await run(() => staffApi.changePassword(current, next, code.trim(), token));
    if (!done) return;
    if (Platform.OS !== 'web') Alert.alert(t.passwordChanged);
    router.replace('/staff/login');
    await logout();
  }

  return (
    <ScreenContainer>
      <TextField label={t.currentPassword} value={current} onChangeText={setCurrent} secureTextEntry />
      <TextField label={t.newPassword} value={next} onChangeText={setNext} secureTextEntry />
      <TextField
        label={staffText[lang].code}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
      />
      <ErrorBanner message={error} />
      <Button
        mode="contained"
        onPress={save}
        loading={busy}
        disabled={busy || !current || next.length < 12 || !/^\d{6}$/.test(code.trim())}
      >
        {t.changePassword}
      </Button>
    </ScreenContainer>
  );
}
