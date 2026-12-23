import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import ScreenContainer from '@/components/ScreenContainer';
import LoadingView from '@/components/LoadingView';
import Panel from '@/components/Panel';
import ErrorBanner from '@/components/ErrorBanner';
import { adminApi } from '@/api';
import type { AnalyticsOut } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function AdminAnalyticsScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const [data, setData] = useState<AnalyticsOut | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) return;
    adminApi
      .analytics(session.token)
      .then(setData)
      .catch((cause) => setError(errorMessage(cause, lang)));
  }, [session, lang]);

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {data ? (
        <>
          <Panel>
            <Text variant="titleMedium">{t.byStatus}</Text>
            {Object.entries(data.status).map(([key, value]) => (
              <View key={key} style={styles.row}>
                <Text style={styles.flex}>{statusLabel(key, lang)}</Text>
                <Text style={styles.value}>{value}</Text>
              </View>
            ))}
          </Panel>
          <Panel>
            <Text variant="titleMedium">{t.bySeverity}</Text>
            {Object.entries(data.severity).map(([key, value]) => (
              <View key={key} style={styles.row}>
                <Text style={styles.flex}>{statusLabel(key, lang)}</Text>
                <Text style={styles.value}>{value}</Text>
              </View>
            ))}
          </Panel>
          <Text style={styles.note}>{data.note}</Text>
        </>
      ) : error ? null : (
        <LoadingView />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  value: { fontWeight: '700' },
  row: { flexDirection: 'row', paddingVertical: 2 },
  flex: { flex: 1 },
  note: { color: colors.textMuted, fontSize: 12, marginTop: 12 },
});
