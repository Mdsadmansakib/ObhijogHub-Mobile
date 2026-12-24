import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, List, Text } from 'react-native-paper';
import ScreenContainer from '@/components/ScreenContainer';
import ErrorBanner from '@/components/ErrorBanner';
import { adminApi } from '@/api';
import type { AuditEntry } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { featureText } from '@/i18n/features.locale';
import { staffText } from '@/i18n/staff.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

const PAGE_SIZE = 20;

export default function AdminAuditScreen() {
  const { lang } = useLanguage();
  const t = staffText[lang];
  const { session } = useStaffAuth();
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');

  const f = featureText[lang];
  const [intact, setIntact] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);

  async function verify() {
    if (!session) return;
    setChecking(true);
    setError('');
    setIntact(null);
    try {
      setIntact((await adminApi.verifyAudit(session.token)).intact);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setChecking(false);
    }
  }

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const data = await adminApi.audit(session.token, PAGE_SIZE + 1, offset);
      setHasMore(data.items.length > PAGE_SIZE);
      setItems(data.items.slice(0, PAGE_SIZE));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [session, lang, offset]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  return (
    <ScreenContainer>
      <Text style={styles.muted}>{t.auditNote}</Text>
      <Button mode="outlined" onPress={verify} loading={checking} disabled={checking}>
        {f.verifyAudit}
      </Button>
      {intact === null ? null : (
        <Text style={intact ? styles.good : styles.bad}>{intact ? f.auditIntact : f.auditBroken}</Text>
      )}
      <ErrorBanner message={error} />
      {items.map((item) => (
        <List.Item
          key={item.id}
          title={item.action}
          titleNumberOfLines={2}
          descriptionNumberOfLines={2}
          description={`${dateTime(item.at, lang)} \u2022 ${item.entity_id}`}
        />
      ))}
      {offset > 0 || hasMore ? (
        <View style={styles.row}>
          <Button
            compact
            mode="text"
            disabled={offset === 0}
            onPress={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            {t.previous}
          </Button>
          <Button compact mode="text" disabled={!hasMore} onPress={() => setOffset(offset + PAGE_SIZE)}>
            {t.moreAudit}
          </Button>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 12, color: colors.textMuted, marginBottom: 8 },
  good: { color: colors.success, fontWeight: '700' },
  bad: { color: colors.critical, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
