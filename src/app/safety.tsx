import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import EmergencyBanner from '@/components/EmergencyBanner';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import SwitchRow from '@/components/SwitchRow';
import { useLanguage } from '@/context/LanguageContext';
import { useSafety } from '@/context/SafetyContext';
import { useAction } from '@/hooks/useAction';
import { useQuickExit } from '@/hooks/useQuickExit';
import { newsText } from '@/i18n/news.locale';
import { hasAnyNews, turnOffAllNews } from '@/notifications/phoneNews';
import { safetyText } from '@/i18n/safety.locale';
import { clearPreparedEvidence } from '@/storage/preparedEvidence';
import { clearPrivateFiles } from '@/storage/privateFiles';
import { colors } from '@/theme/colors';

export default function SafetyScreen() {
  const { lang } = useLanguage();
  const t = safetyText[lang];
  const { appLock, hideScreen, setAppLock, setHideScreen } = useSafety();
  const { busy, error, run } = useAction();
  const quickExit = useQuickExit();
  const [problem, setProblem] = useState('');
  const [newsOn, setNewsOn] = useState(false);
  const [newsOff, setNewsOff] = useState(false);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    hasAnyNews()
      .then(setNewsOn)
      .catch(() => undefined);
  }, []);

  return (
    <ScreenContainer>
      <Panel>
        <Text>{t.exitNote}</Text>
        <Button mode="contained" icon="exit-run" onPress={quickExit}>
          {t.exit}
        </Button>
      </Panel>

      {Platform.OS === 'web' ? null : (
        <Panel>
          <SwitchRow
            label={t.appLock}
            note={t.appLockNote}
            value={appLock}
            disabled={busy}
            onChange={(on) =>
              run(async () => {
                const result = await setAppLock(on);
                setProblem(result === 'no_lock' ? t.noLock : result === 'failed' ? t.failed : '');
              })
            }
          />
          <SwitchRow
            label={t.hideScreen}
            note={t.hideScreenNote}
            value={hideScreen}
            disabled={busy}
            onChange={(on) => run(() => setHideScreen(on))}
          />
          <ErrorBanner message={problem || error} />
        </Panel>
      )}

      {newsOn ? (
        <Panel>
          <Button
            mode="outlined"
            icon="bell-off-outline"
            disabled={busy}
            onPress={() => run(() => turnOffAllNews().then(() => setNewsOff(true)))}
          >
            {newsText[lang].offAll}
          </Button>
          {newsOff ? <Text style={styles.success}>{newsText[lang].offAllDone}</Text> : null}
        </Panel>
      ) : null}

      <Panel>
        <Text variant="titleMedium">{t.device}</Text>
        <Text>{t.deviceNote}</Text>
        <Button
          mode="outlined"
          onPress={() => {
            clearPreparedEvidence();
            clearPrivateFiles();
            setCleared(true);
          }}
        >
          {t.clear}
        </Button>
        {cleared ? <Text style={styles.success}>{t.cleared}</Text> : null}
      </Panel>
      <EmergencyBanner />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({ success: { color: colors.success, fontWeight: '700' } });
