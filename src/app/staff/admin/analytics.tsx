import React, { useEffect, useState } from 'react';
import { Text } from 'react-native-paper';
import { adminApi } from '@/api';
import type { AdminStatistics } from '@/api/types';
import CountList from '@/components/CountList';
import ErrorBanner from '@/components/ErrorBanner';
import LoadingView from '@/components/LoadingView';
import ScreenContainer from '@/components/ScreenContainer';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useCategories } from '@/hooks/useCategories';
import { districtLabel } from '@/i18n/districts';
import { count, featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { errorMessage } from '@/utils/errorMessage';

export default function AdminAnalyticsScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const f = featureText[lang];
  const { label } = useCategories();
  const { session } = useStaffAuth();
  const [data, setData] = useState<AdminStatistics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) return;
    adminApi
      .statistics(session.token)
      .then(setData)
      .catch((cause) => setError(errorMessage(cause, lang)));
  }, [session, lang]);

  if (!data && !error) return <LoadingView />;
  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {data ? (
        <>
          <Text variant="headlineSmall">{`${f.total}: ${count(data.total, lang)}`}</Text>
          {data.average_resolution_hours !== null ? (
            <Text>{`${f.averageHours}: ${f.hours(count(data.average_resolution_hours, lang))}`}</Text>
          ) : null}
          <CountList title={t.byStatus} counts={data.status} label={(key) => statusLabel(key, lang)} />
          <CountList title={t.bySeverity} counts={data.severity} label={(key) => statusLabel(key, lang)} />
          <CountList
            title={f.byType}
            counts={data.type}
            label={(key) => (key === 'unclassified' ? f.unclassified : label(key))}
          />
          <CountList
            title={f.byDistrict}
            counts={data.district}
            label={(key) => (key === 'unspecified' ? f.unspecified : districtLabel(key, lang))}
          />
        </>
      ) : null}
    </ScreenContainer>
  );
}
