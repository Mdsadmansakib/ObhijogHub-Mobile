import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, SegmentedButtons, Text, TextInput } from 'react-native-paper';
import { useLocalSearchParams, useRouter } from 'expo-router';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { common } from '@/i18n/common';
import { authText } from '@/i18n/auth.locale';
import { colors } from '@/theme/colors';
import { loginErrorMessage } from '@/utils/errorMessage';

export default function CitizenAuthScreen() {
  const router = useRouter();
  const { intent } = useLocalSearchParams<{ intent?: 'account' | 'exposure' }>();
  const { lang } = useLanguage();
  const t = authText[lang];
  const { login, register } = useCitizenAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [secure, setSecure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError(t.invalidEmail);
      return;
    }
    if (password.length < 12) {
      setError(t.shortPassword);
      return;
    }
    setBusy(true);
    try {
      const session = mode === 'login' ? await login(email.trim(), password) : await register(email.trim(), password);
      if (session.onboarding_required) {
        router.replace('/onboarding');
      } else if (intent === 'exposure') {
        router.replace('/exposure');
      } else {
        router.replace('/account');
      }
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

      <SegmentedButtons
        value={mode}
        onValueChange={(value) => {
          setMode(value as 'login' | 'register');
          setError('');
        }}
        buttons={[
          { value: 'login', label: t.login },
          { value: 'register', label: t.register },
        ]}
        style={styles.segments}
      />

      <TextField
        label={common[lang].emailLabel}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        style={styles.input}
      />
      <TextField
        label={common[lang].passwordLabel}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoComplete={mode === 'register' ? 'password-new' : 'password'}
        right={(
          <TextInput.Icon
            icon={secure ? 'eye' : 'eye-off'}
            accessibilityLabel={secure ? common[lang].showSecret : common[lang].hideSecret}
            onPress={() => setSecure(!secure)}
          />
        )}
        style={styles.input}
      />
      <Text style={styles.hint}>{t.passwordHint}</Text>

      <ErrorBanner message={error} />

      <Button mode="contained" onPress={submit} loading={busy} disabled={busy} style={styles.submit}>
        {busy ? t.busy : mode === 'login' ? t.login : t.register}
      </Button>

      <Text style={styles.policy}>{t.policy}</Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  segments: { marginTop: 4 },
  intro: { color: colors.textMuted, marginBottom: 4 },
  input: { marginTop: 4 },
  hint: { color: colors.textMuted, fontSize: 12 },
  submit: { marginTop: 8 },
  policy: { color: colors.textMuted, fontSize: 12, marginTop: 12 },
});
