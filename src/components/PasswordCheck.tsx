import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { securityApi } from '@/api';
import ErrorBanner from '@/components/ErrorBanner';
import LinkText from '@/components/LinkText';
import Section from '@/components/Section';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { passwordCheckText } from '@/i18n/security.locale';
import { colors } from '@/theme/colors';

export default function PasswordCheck() {
  const { lang } = useLanguage();
  const t = passwordCheckText[lang];
  const [password, setPassword] = useState('');
  const [secure, setSecure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState<number | null>(null);

  async function check() {
    const value = password; // exactly as typed: spaces matter in a password
    setPassword('');
    setSecure(true);
    setCount(null);
    setFailed(false);
    setBusy(true);
    try {
      setCount(await securityApi.passwordBreachCount(value));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t.pwTitle} icon="form-textbox-password">
      <Text>{t.pwIntro}</Text>
      <Text style={styles.muted}>{t.pwPrivacy}</Text>
      <TextField
        label={t.pwLabel}
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          setCount(null);
          setFailed(false);
        }}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        right={
          <TextInput.Icon
            icon={secure ? 'eye' : 'eye-off'}
            accessibilityLabel={secure ? t.pwShow : t.pwHide}
            onPress={() => setSecure(!secure)}
          />
        }
      />
      <Button mode="contained" onPress={check} loading={busy} disabled={busy || !password}>
        {busy ? t.pwChecking : t.pwCheck}
      </Button>
      <ErrorBanner message={failed ? t.pwError : ''} />
      {count === null ? null : count > 0 ? (
        <View style={styles.found} accessibilityLiveRegion="polite">
          <Text variant="titleSmall" style={styles.foundText}>
            {t.pwFound(count)}
          </Text>
          {[t.pwRec1, t.pwRec2, t.pwRec3, t.pwRec4, t.pwRec5].map((item) => (
            <Text key={item}>{`• ${item}`}</Text>
          ))}
        </View>
      ) : (
        <View style={styles.clear} accessibilityLiveRegion="polite">
          <Text variant="titleSmall">{t.pwNotFound}</Text>
          <Text>{t.pwNotFoundNote}</Text>
        </View>
      )}
      <LinkText url="https://haveibeenpwned.com/Passwords" label={t.pwAttribution} />
    </Section>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted },
  found: { backgroundColor: colors.criticalLight, padding: 12, borderRadius: 12, gap: 6 },
  foundText: { color: colors.critical },
  clear: { backgroundColor: colors.tealLight, padding: 12, borderRadius: 12, gap: 6 },
});
