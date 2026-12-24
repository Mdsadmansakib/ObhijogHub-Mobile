import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { common } from '@/i18n/common';
import { staffText } from '@/i18n/staff.locale';
import { loginErrorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function StaffLoginScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { login } = useStaffAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [secure, setSecure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await login(email.trim(), password, code.trim());
      router.replace('/staff/home');
    } catch (cause) {
      setError(loginErrorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <Text variant="headlineSmall">{t.title}</Text>
      <Text style={styles.intro}>{t.intro}</Text>

      <TextField
        label={t.email}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <TextField
        label={t.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={secure}
        right={(
          <TextInput.Icon
            icon={secure ? 'eye' : 'eye-off'}
            accessibilityLabel={secure ? common[lang].showSecret : common[lang].hideSecret}
            onPress={() => setSecure(!secure)}
          />
        )}
      />
      <TextField label={t.code} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />

      <ErrorBanner message={error} />

      <Button
        mode="contained"
        onPress={submit}
        loading={busy}
        disabled={busy || !email || !password || code.length !== 6}
        style={styles.submit}
      >
        {busy ? t.busy : t.login}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { color: colors.textMuted },
  submit: { marginTop: 8 },
});
