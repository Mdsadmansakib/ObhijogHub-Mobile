import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { publicApi } from '@/api';
import type { PublicStatistics } from '@/api/types';
import CountList from '@/components/CountList';
import ErrorBanner from '@/components/ErrorBanner';
import LoadingView from '@/components/LoadingView';
import ScreenContainer from '@/components/ScreenContainer';
import { useLanguage } from '@/context/LanguageContext';
import { useCategories } from '@/hooks/useCategories';
import { districtLabel } from '@/i18n/districts';
import { count, featureText } from '@/i18n/features.locale';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

export default function StatisticsScreen() {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const { label } = useCategories();
  const [data, setData] = useState<PublicStatistics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    publicApi
      .statistics()
      .then(setData)
      .catch((cause) => setError(errorMessage(cause, lang)));
  }, [lang]);

  if (!data && !error) return <LoadingView />;
  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {data ? (
        <>
          <Text>{t.statsIntro}</Text>
          {data.total !== null ? (
            <Text variant="headlineSmall">{`${t.total}: ${count(data.total, lang)}`}</Text>
          ) : null}
          <CountList
            title={t.byType}
            counts={data.by_type}
            label={(key) => (key === 'unclassified' ? t.unclassified : label(key))}
          />
          <CountList title={t.byDistrict} counts={data.by_district} label={(key) => districtLabel(key, lang)} />
          <Text style={styles.muted}>{t.statsHidden(count(data.minimum_group_size, lang))}</Text>
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted, fontSize: 13 },
});
