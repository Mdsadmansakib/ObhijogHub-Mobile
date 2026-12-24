import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Checkbox, List, Text } from 'react-native-paper';
import { adminApi } from '@/api';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import Panel from '@/components/Panel';
import ErrorBanner from '@/components/ErrorBanner';
import ChoiceChips from '@/components/ChoiceChips';
import DistrictField from '@/components/DistrictField';
import { featureText, kindLabel, SUPPORT_KINDS } from '@/i18n/features.locale';
import type { SupportEntry, SupportKind } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffText } from '@/i18n/staff.locale';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

const empty = {
  code: '',
  nameEn: '',
  nameBn: '',
  phone: '',
  url: '',
  sourceUrl: '',
  lastVerifiedAt: '',
  kind: 'helpline' as SupportKind,
  district: '',
  active: true,
};

export default function AdminSupportScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const token = session?.token ?? '';

  const [entries, setEntries] = useState<(SupportEntry & { active: boolean })[]>([]);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await adminApi.supportEntries(token);
      setEntries(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [lang, token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  function edit(entry: SupportEntry & { active: boolean }) {
    setForm({
      code: entry.code,
      nameEn: entry.name_en,
      nameBn: entry.name_bn,
      phone: entry.phone ?? '',
      url: entry.url ?? '',
      sourceUrl: entry.source_url,
      lastVerifiedAt: entry.last_verified_at.slice(0, 10),
      kind: entry.kind,
      district: entry.district ?? '',
      active: entry.active,
    });
    setSaved(false);
  }

  function startNew() {
    setForm(empty);
    setSaved(false);
  }

  async function save() {
    if (!form.code.trim() || !form.nameEn.trim() || !form.nameBn.trim() || !form.sourceUrl.startsWith('https://'))
      return;
    if (!form.lastVerifiedAt.trim()) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await adminApi.upsertSupportEntry(
        form.code.trim(),
        {
          name_en: form.nameEn.trim(),
          name_bn: form.nameBn.trim(),
          phone: form.phone.trim() || null,
          url: form.url.trim() || null,
          source_url: form.sourceUrl.trim(),
          last_verified_at: `${form.lastVerifiedAt.trim()}T00:00:00Z`,
          kind: form.kind,
          district: form.district || null,
          active: form.active,
        },
        token,
      );
      setSaved(true);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <ErrorBanner message={error} />
      {entries.length === 0 ? <Text style={styles.muted}>{t.noSupport}</Text> : null}
      {entries.map((entry) => (
        <List.Item
          key={entry.code}
          title={lang === 'bn' ? entry.name_bn : entry.name_en}
          description={`${entry.code}${entry.active ? '' : ` \u00b7 ${t.inactive}`}`}
          right={(props) => <List.Icon {...props} icon="pencil-outline" />}
          accessibilityRole="button"
          onPress={() => edit(entry)}
        />
      ))}

      <Panel>
        <View style={styles.row}>
          <Text variant="titleMedium">{form.code ? form.code : t.newSupport}</Text>
          {form.code ? (
            <Button compact mode="text" onPress={startNew}>
              {t.newSupport}
            </Button>
          ) : null}
        </View>
        <TextField label={t.supportCode} value={form.code} onChangeText={(v) => setForm((f) => ({ ...f, code: v }))} />
        <TextField label={t.nameEn} value={form.nameEn} onChangeText={(v) => setForm((f) => ({ ...f, nameEn: v }))} />
        <TextField label={t.nameBn} value={form.nameBn} onChangeText={(v) => setForm((f) => ({ ...f, nameBn: v }))} />
        <TextField label={t.phone} value={form.phone} onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))} />
        <TextField label={t.website} value={form.url} onChangeText={(v) => setForm((f) => ({ ...f, url: v }))} />
        <TextField
          label={t.source}
          value={form.sourceUrl}
          onChangeText={(v) => setForm((f) => ({ ...f, sourceUrl: v }))}
          autoCapitalize="none"
        />
        <TextField
          label={t.verified}
          value={form.lastVerifiedAt}
          onChangeText={(v) => setForm((f) => ({ ...f, lastVerifiedAt: v }))}
          placeholder="2026-01-01"
        />
        <Text variant="titleSmall">{featureText[lang].kind}</Text>
        <ChoiceChips
          value={form.kind}
          onChange={(kind) => setForm((f) => ({ ...f, kind }))}
          options={SUPPORT_KINDS.map((value) => ({ value, label: kindLabel(value, lang) }))}
        />
        <DistrictField value={form.district} onChange={(district) => setForm((f) => ({ ...f, district }))} />
        <Checkbox.Item
          label={form.active ? t.active : t.inactive}
          status={form.active ? 'checked' : 'unchecked'}
          onPress={() => setForm((f) => ({ ...f, active: !f.active }))}
        />
        <Button
          mode="contained"
          onPress={save}
          loading={busy}
          disabled={
            busy ||
            !form.code.trim() ||
            !form.nameEn.trim() ||
            !form.nameBn.trim() ||
            !form.sourceUrl.startsWith('https://') ||
            !form.lastVerifiedAt.trim()
          }
        >
          {t.saveSupport}
        </Button>
        {saved ? <Text style={styles.success}>{t.supportSaved}</Text> : null}
      </Panel>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 12, color: colors.textMuted },
  row: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  success: { color: colors.success, fontSize: 13 },
});
