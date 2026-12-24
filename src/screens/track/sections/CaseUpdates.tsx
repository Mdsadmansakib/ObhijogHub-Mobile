import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { caseActions } from '@/api';
import type { Credentials, UpdateChoices } from '@/api/types';
import ContactCheck from '@/components/ContactCheck';
import ErrorBanner from '@/components/ErrorBanner';
import SwitchRow from '@/components/SwitchRow';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { caseText } from '@/i18n/caseWorkspace.locale';
import { colors } from '@/theme/colors';

/** Whether news about this case also goes out by SMS or email. Off until the person turns it on. */
export default function CaseUpdates({ credentials }: { credentials: Credentials }) {
  const { lang } = useLanguage();
  const t = caseText[lang];
  const { busy, error, run } = useAction();
  const [choices, setChoices] = useState<UpdateChoices | null>(null);

  useEffect(() => {
    run(async () => setChoices(await caseActions.updates(credentials)));
  }, [credentials, run]);

  const save = (sms: boolean, email: boolean) =>
    run(async () => setChoices(await caseActions.saveUpdates(credentials, sms, email)));

  if (!choices) return <ErrorBanner message={error} />;
  const available = choices.sms_available || choices.email_available;
  return (
    <View style={styles.container}>
      <Text variant="titleSmall">{t.updates}</Text>
      <Text style={styles.muted}>{!available ? t.updatesOff : choices.allowed ? t.updatesNote : t.updatesLevel}</Text>
      {available && choices.allowed ? (
        <>
          {choices.sms_available ? (
            <SwitchRow
              label={t.bySms}
              value={choices.sms}
              disabled={busy}
              onChange={(on) => save(on, choices.email)}
            />
          ) : null}
          {choices.email_verified ? (
            <SwitchRow
              label={t.byEmail}
              value={choices.email}
              disabled={busy}
              onChange={(on) => save(choices.sms, on)}
            />
          ) : choices.email_available ? (
            <>
              <Text variant="titleSmall">{t.byEmail}</Text>
              <ContactCheck
                kind="email"
                start={(email) => caseActions.startEmail(credentials, email)}
                verify={async (id, code) => setChoices(await caseActions.verifyEmail(credentials, id, code))}
              />
            </>
          ) : null}
        </>
      ) : null}
      <ErrorBanner message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8, marginTop: 8 },
  muted: { fontSize: 12, color: colors.textMuted },
});
