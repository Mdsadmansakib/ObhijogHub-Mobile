import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { adminApi } from '@/api';
import type { AdminCategory, LegalRule, SeverityRule } from '@/api/types';
import ChoiceChips from '@/components/ChoiceChips';
import ErrorBanner from '@/components/ErrorBanner';
import ScreenContainer from '@/components/ScreenContainer';
import Section from '@/components/Section';
import TextField from '@/components/TextField';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { useAction } from '@/hooks/useAction';
import { featureText } from '@/i18n/features.locale';
import { safetySignalLabel } from '@/i18n/safetySignals';
import { staffText } from '@/i18n/staff.locale';
import { statusLabel } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const emptyCategory = { slug: '', en: '', bn: '' };
const emptyLaw = { category: '', en: '', bn: '', source: '', from: '', review: '', signoff: '' };

export default function AdminRulesScreen() {
  const { lang } = useLanguage();
  const t = featureText[lang];
  const s = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';
  const { busy, error, run } = useAction();
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [rules, setRules] = useState<SeverityRule[]>([]);
  const [laws, setLaws] = useState<LegalRule[]>([]);
  const [category, setCategory] = useState(emptyCategory);
  const [law, setLaw] = useState(emptyLaw);

  const load = useCallback(async () => {
    if (!token) return;
    const [c, r, l] = await Promise.all([
      adminApi.categories(token),
      adminApi.severityRules(token),
      adminApi.legalRules(token),
    ]);
    setCategories(c.items);
    setRules(r.items);
    setLaws(l.items);
  }, [token]);

  useEffect(() => {
     
    run(load);
  }, [load, run]);

  const saveThenLoad = (work: () => Promise<unknown>) =>
    run(async () => {
      await work();
      await load();
    });
  const name = (item: { name_bn: string; name_en: string }) => (lang === 'bn' ? item.name_bn : item.name_en);
  const categoryReady =
    /^[a-z][a-z0-9_]{2,}$/.test(category.slug) && category.en.trim().length >= 3 && category.bn.trim().length >= 3;
  const lawReady =
    !!law.category &&
    law.en.trim().length >= 3 &&
    law.bn.trim().length >= 3 &&
    law.source.trim().startsWith('https://') &&
    DATE.test(law.from) &&
    DATE.test(law.review) &&
    law.signoff.trim().length >= 3;

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />

      <Section title={t.categories} icon="shape-outline">
        {categories.map((item) => (
          <View key={item.id} style={styles.row}>
            <View style={styles.flex}>
              <Text>{name(item)}</Text>
              <Text style={styles.muted}>{item.active ? item.slug : `${item.slug} \u00b7 ${s.inactive}`}</Text>
            </View>
            <Button
              compact
              mode="text"
              disabled={busy}
              accessibilityLabel={`${item.active ? t.deactivate : t.activate}: ${name(item)}`}
              onPress={() =>
                saveThenLoad(() =>
                  adminApi.upsertCategory(item.slug, item.name_en, item.name_bn, !item.active, token),
                )
              }
            >
              {item.active ? t.deactivate : t.activate}
            </Button>
          </View>
        ))}
        <TextField
          label={t.slug}
          value={category.slug}
          autoCapitalize="none"
          onChangeText={(slug) => setCategory((current) => ({ ...current, slug }))}
        />
        <TextField label={s.nameBn} value={category.bn} onChangeText={(bn) => setCategory((c) => ({ ...c, bn }))} />
        <TextField label={s.nameEn} value={category.en} onChangeText={(en) => setCategory((c) => ({ ...c, en }))} />
        <Button
          mode="outlined"
          disabled={busy || !categoryReady}
          onPress={() =>
            saveThenLoad(async () => {
              await adminApi.upsertCategory(category.slug, category.en.trim(), category.bn.trim(), true, token);
              setCategory(emptyCategory);
            })
          }
        >
          {s.save}
        </Button>
      </Section>

      <Section title={t.severityRules} icon="alert-outline">
        {rules.map((rule) => (
          <View key={rule.signal} style={styles.item}>
            <Text>{safetySignalLabel(rule.signal, lang)}</Text>
            {rule.locked ? (
              <Text style={styles.muted}>{t.lockedRule}</Text>
            ) : (
              <ChoiceChips
                value={rule.severity}
                onChange={(severity) =>
                  saveThenLoad(() => adminApi.upsertSeverityRule(rule.signal, severity, rule.active, token))
                }
                options={['Low', 'Medium', 'High', 'Critical'].map((value) => ({
                  value,
                  label: statusLabel(value, lang),
                }))}
              />
            )}
          </View>
        ))}
      </Section>

      <Section title={t.legalRules} icon="scale-balance">
        <Text style={styles.muted}>{t.legalNote}</Text>
        {laws.map((item) => (
          <View key={item.id} style={styles.row}>
            <View style={styles.flex}>
              <Text>{lang === 'bn' ? item.title_bn : item.title_en}</Text>
              <Text style={styles.muted}>
                {`${item.category_slug} \u00b7 v${item.version} \u00b7 ${item.legal_reviewer_signoff}`}
              </Text>
            </View>
            <Button
              compact
              mode="text"
              disabled={busy}
              accessibilityLabel={`${item.active ? t.deactivate : t.activate}: ${item.title_en}`}
              onPress={() => saveThenLoad(() => adminApi.setLegalRuleActive(item.id, !item.active, token))}
            >
              {item.active ? t.deactivate : t.activate}
            </Button>
          </View>
        ))}
        <ChoiceChips
          value={law.category}
          onChange={(value) => setLaw((current) => ({ ...current, category: value }))}
          options={categories.map((item) => ({ value: item.id, label: name(item) }))}
        />
        <TextField label={s.nameBn} value={law.bn} onChangeText={(bn) => setLaw((c) => ({ ...c, bn }))} />
        <TextField label={s.nameEn} value={law.en} onChangeText={(en) => setLaw((c) => ({ ...c, en }))} />
        <TextField
          label={s.source}
          value={law.source}
          autoCapitalize="none"
          keyboardType="url"
          onChangeText={(source) => setLaw((c) => ({ ...c, source }))}
        />
        <TextField label={t.effectiveFrom} value={law.from} onChangeText={(from) => setLaw((c) => ({ ...c, from }))} />
        <TextField label={t.reviewDate} value={law.review} onChangeText={(review) => setLaw((c) => ({ ...c, review }))} />
        <TextField label={t.signoff} value={law.signoff} onChangeText={(signoff) => setLaw((c) => ({ ...c, signoff }))} />
        <Button
          mode="outlined"
          disabled={busy || !lawReady}
          onPress={() =>
            saveThenLoad(async () => {
              await adminApi.createLegalRule(
                {
                  category_id: law.category,
                  title_en: law.en.trim(),
                  title_bn: law.bn.trim(),
                  source_url: law.source.trim(),
                  effective_from: `${law.from}T00:00:00Z`,
                  review_date: `${law.review}T00:00:00Z`,
                  legal_reviewer_signoff: law.signoff.trim(),
                },
                token,
              );
              setLaw(emptyLaw);
            })
          }
        >
          {t.addLegalRule}
        </Button>
      </Section>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  item: { gap: 6, paddingVertical: 4 },
  flex: { flex: 1 },
  muted: { color: colors.textMuted, fontSize: 12 },
});
