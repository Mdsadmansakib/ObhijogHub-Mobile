import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import LoadingView from '@/components/LoadingView';
import EmergencyBanner from '@/components/EmergencyBanner';
import ErrorBanner from '@/components/ErrorBanner';
import { publicApi } from '@/api';
import type { SupportEntry } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function SupportDirectoryScreen() {
  const { lang } = useLanguage();
  const [items, setItems] = useState<SupportEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    publicApi
      .directory(controller.signal)
      .then((data) => setItems(data.items))
      .catch((cause) => setError(errorMessage(cause, lang)));
    return () => controller.abort();
  }, [lang]);

  if (!items && !error) return <LoadingView />;

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      <EmergencyBanner />
      {items?.length === 0 ? (
        <Text style={styles.empty}>
          {lang === 'bn' ? 'এখনো অন্য কোনো যোগাযোগ যুক্ত করা হয়নি।' : 'No other contacts have been added yet.'}
        </Text>
      ) : null}
      {items?.map((item) => (
        <Panel key={item.code}>
            <Text variant="titleSmall">{lang === 'bn' ? item.name_bn : item.name_en}</Text>
            {item.phone ? (
              <Button mode="contained-tonal" icon="phone" onPress={() => Linking.openURL(`tel:${item.phone}`)}>
                {item.phone}
              </Button>
            ) : null}
            {item.url ? (
              <Text style={styles.link} onPress={() => Linking.openURL(item.url!)}>
                {item.url}
              </Text>
            ) : null}
        </Panel>
      ))}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 8 },
  link: { color: colors.primary, textDecorationLine: 'underline', paddingVertical: 6 },
});
