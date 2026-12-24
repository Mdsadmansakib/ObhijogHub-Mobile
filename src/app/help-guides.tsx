import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { publicApi } from '@/api';
import type { AccountRecovery, LegalReference, PlatformGuide, Rights } from '@/api/types';
import ChoiceChips from '@/components/ChoiceChips';
import ErrorBanner from '@/components/ErrorBanner';
import LinkText from '@/components/LinkText';
import LoadingView from '@/components/LoadingView';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import Section from '@/components/Section';
import Steps from '@/components/Steps';
import { useLanguage } from '@/context/LanguageContext';
import { useCategories } from '@/hooks/useCategories';
import { common } from '@/i18n/common';
import { featureText } from '@/i18n/features.locale';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

type Content = { guides: PlatformGuide[]; recovery: AccountRecovery; rights: Rights; laws: LegalReference[] };

export default function HelpGuidesScreen() {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const { label } = useCategories();
  const [tab, setTab] = useState<'platform' | 'recovery' | 'rights'>('platform');
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const [guides, recovery, rights, laws] = await Promise.all([
        publicApi.guides(),
        publicApi.accountRecovery(),
        publicApi.rights(),
        publicApi.legalReferences(),
      ]);
      setContent({ guides: guides.items, recovery, rights, laws: laws.items });
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  if (!content) {
    if (!error) return <LoadingView />;
    return (
      <ScreenContainer>
        <ErrorBanner message={error} />
        <Button mode="outlined" onPress={load}>
          {common[lang].retry}
        </Button>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <ChoiceChips
        value={tab}
        onChange={setTab}
        options={[
          { value: 'platform', label: t.guidePlatform },
          { value: 'recovery', label: t.guideRecovery },
          { value: 'rights', label: t.guideRights },
        ]}
      />

      {tab === 'platform' ? (
        <>
          {content.guides.map((guide) => (
            <Section key={guide.code} title={guide.name} icon="flag-outline">
              <Steps items={guide.steps.map((step) => step[lang])} />
              <LinkText url={guide.url} label={t.openHelpPage} />
            </Section>
          ))}
          <Text style={styles.muted}>{t.menusChange}</Text>
        </>
      ) : null}

      {tab === 'recovery' ? (
        <>
          <Panel>
            <Steps items={content.recovery.steps.map((step) => step[lang])} />
          </Panel>
          <Text style={styles.warning}>{content.recovery.warning[lang]}</Text>
          <Panel>
            <Text variant="titleMedium">{t.openHelpPage}</Text>
            {content.recovery.platforms.map((item) => (
              <LinkText key={item.code} url={item.url} label={item.name} />
            ))}
          </Panel>
        </>
      ) : null}

      {tab === 'rights' ? (
        <>
          <Panel>
            <Text variant="titleMedium">{t.rightsCommon}</Text>
            {content.rights.common.map((item) => (
              <Text key={item.en}>{item[lang]}</Text>
            ))}
          </Panel>
          <Panel>
            <Text variant="titleMedium">{t.rightsByType}</Text>
            {content.rights.items.map((item) =>
              item.tip ? (
                <React.Fragment key={item.slug}>
                  <Text variant="titleSmall">{lang === 'bn' ? item.name_bn : item.name_en}</Text>
                  <Text style={styles.body}>{item.tip[lang]}</Text>
                </React.Fragment>
              ) : null,
            )}
          </Panel>
          {content.laws.length ? (
            <Panel>
              <Text variant="titleMedium">{t.lawReferences}</Text>
              {content.laws.map((law) => (
                <React.Fragment key={`${law.category_slug}-${law.title_en}`}>
                  <Text style={styles.muted}>{label(law.category_slug)}</Text>
                  <LinkText url={law.source_url} label={lang === 'bn' ? law.title_bn : law.title_en} />
                </React.Fragment>
              ))}
            </Panel>
          ) : null}
          <Text style={styles.muted}>{content.rights.disclaimer[lang]}</Text>
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted, fontSize: 13 },
  body: { color: colors.text, marginBottom: 6 },
  warning: { color: colors.warning, backgroundColor: colors.warningLight, padding: 12, borderRadius: 12 },
});
