import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { adminApi } from '@/api';
import type { ServerService } from '@/api/types';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import SwitchRow from '@/components/SwitchRow';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useAction } from '@/hooks/useAction';
import { moduleNames, modulesText, serviceNames } from '@/i18n/modules.locale';
import { colors } from '@/theme/colors';

type Modules = Awaited<ReturnType<typeof adminApi.modules>>;

export default function AdminModulesScreen() {
  const { lang } = useLanguage();
  const t = modulesText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';
  const { busy, error, run } = useAction();
  const [data, setData] = useState<Modules | null>(null);

  const load = useCallback(async () => {
    if (token) setData(await adminApi.modules(token));
  }, [token]);

  useEffect(() => {
    run(load);
  }, [load, run]);

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      <Panel>
        <Text style={styles.muted}>{t.intro}</Text>
        {data?.items.map((item) => (
          <SwitchRow
            key={item.key}
            label={moduleNames[item.key]?.[lang] ?? item.key}
            value={item.enabled}
            disabled={busy}
            onChange={(on) =>
              run(async () => {
                await adminApi.setModule(item.key, on, token);
                await load();
              })
            }
          />
        ))}
      </Panel>
      <Panel>
        <Text variant="titleMedium">{t.services}</Text>
        <Text style={styles.muted}>{t.servicesNote}</Text>
        {(Object.entries(data?.services ?? {}) as [ServerService, boolean][]).map(([key, ready]) => (
          <View key={key} style={styles.row}>
            <Text style={styles.flex}>{serviceNames[key]?.[lang] ?? key}</Text>
            <Text style={ready ? styles.ready : styles.muted}>{ready ? t.ready : t.notReady}</Text>
          </View>
        ))}
      </Panel>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  flex: { flex: 1 },
  muted: { color: colors.textMuted, fontSize: 13 },
  ready: { color: colors.success, fontWeight: '700', fontSize: 13 },
});
