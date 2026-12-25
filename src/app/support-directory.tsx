import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import CopyText from '@/components/CopyText';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import LoadingView from '@/components/LoadingView';
import EmergencyBanner from '@/components/EmergencyBanner';
import ErrorBanner from '@/components/ErrorBanner';
import { publicApi } from '@/api';
import type { SupportEntry, SupportKind } from '@/api/types';
import ChoiceChips from '@/components/ChoiceChips';
import DistrictField from '@/components/DistrictField';
import LinkText from '@/components/LinkText';
import { districtLabel } from '@/i18n/districts';
import { featureText, kindLabel, SUPPORT_KINDS } from '@/i18n/features.locale';
import { useLanguage } from '@/context/LanguageContext';
import { savedHelplines, saveHelplines } from '@/storage/helplineCache';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

export default function SupportDirectoryScreen() {
  const { lang } = useLanguage();
  const [items, setItems] = useState<SupportEntry[] | null>(null);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [kind, setKind] = useState<SupportKind | ''>('');
  const [district, setDistrict] = useState('');
  const t = featureText[lang];

  useEffect(() => {
    const controller = new AbortController();
    publicApi
      .directory(controller.signal, { kind, district })
      .then((data) => {
        setItems(data.items);
        setError('');
        setOffline(false);
        if (!kind && !district) void saveHelplines(data.items);
      })
      .catch(async (cause) => {
        if (controller.signal.aborted) return;
        const saved = await savedHelplines(kind, district);
        if (controller.signal.aborted) return;
        setItems(saved);
        setOffline(!!saved);
        setError(saved ? '' : errorMessage(cause, lang));
      });
    return () => controller.abort();
  }, [lang, kind, district]);

  if (!items && !error) return <LoadingView />;

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      <EmergencyBanner />
      {offline ? <Text style={styles.empty}>{t.offlineContacts}</Text> : null}
      <ChoiceChips
        value={kind}
        onChange={setKind}
        options={[
          { value: '', label: t.allKinds },
          ...SUPPORT_KINDS.map((value) => ({ value, label: kindLabel(value, lang) })),
        ]}
      />
      <DistrictField value={district} onChange={setDistrict} />
      {items?.length === 0 ? (
        <Text style={styles.empty}>
          {lang === 'bn' ? 'এখনো অন্য কোনো যোগাযোগ যুক্ত করা হয়নি।' : 'No other contacts have been added yet.'}
        </Text>
      ) : null}
      {items?.map((item) => (
        <Panel key={item.code}>
            <Text variant="titleSmall">{lang === 'bn' ? item.name_bn : item.name_en}</Text>
            <Text style={styles.meta}>
              {`${kindLabel(item.kind, lang)} \u00b7 ${item.district ? districtLabel(item.district, lang) : t.nationwide}`}
            </Text>
            {item.phone ? (
              <Button mode="contained-tonal" icon="phone" onPress={() => Linking.openURL(`tel:${item.phone}`)}>
                {item.phone}
              </Button>
            ) : null}
            {item.phone ? <CopyText value={item.phone} label={lang === 'bn' ? item.name_bn : item.name_en} /> : null}
            {item.url ? <LinkText url={item.url} /> : null}
        </Panel>
      ))}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 8 },
  meta: { color: colors.textMuted, fontSize: 12 },
});
