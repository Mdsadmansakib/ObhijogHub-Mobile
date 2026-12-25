import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useFocusEffect, useRouter } from 'expo-router';
import { reviewApi } from '@/api';
import type { DraftInProgress, DraftState } from '@/api/types';
import ErrorBanner from '@/components/ErrorBanner';
import QueueRow from '@/components/QueueRow';
import { useLanguage } from '@/context/LanguageContext';
import { draftsText } from '@/i18n/drafts.locale';
import { count } from '@/i18n/features.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';
import { errorMessage } from '@/utils/errorMessage';

const STATES: DraftState[] = ['ready', 'needs_phone', 'waiting'];

/** Cases between the draft and a police unit, grouped by what they are waiting for. */
export default function DraftsPanel({ token, isAdmin }: { token: string; isAdmin: boolean }) {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = draftsText[lang];
  const [items, setItems] = useState<DraftInProgress[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      reviewApi
        .drafts(token)
        .then((data) => {
          if (!active) return;
          setItems(data.items);
          setTotal(data.total);
          setError('');
        })
        .catch((cause) => {
          if (active) setError(errorMessage(cause, lang));
        });
      return () => {
        active = false;
      };
    }, [token, lang]),
  );

  return (
    <View style={styles.container}>
      <Text variant="titleMedium">{t.title}</Text>
      <ErrorBanner message={error} />
      {items?.length === 0 ? <Text style={styles.muted}>{t.none}</Text> : null}
      {STATES.map((state) => {
        const group = items?.filter((item) => item.state === state) ?? [];
        if (!group.length) return null;
        return (
          <View key={state} style={styles.group}>
            <Text variant="titleSmall">{t[state]}</Text>
            <Text style={styles.muted}>{state === 'ready' && isAdmin ? t.readyAdminNote : t[`${state}Note`]}</Text>
            {group.map((item) => (
              <QueueRow
                key={item.id}
                title={item.title}
                caption={item.complaint_id}
                severity={item.severity}
                detail={item.approved_at ? `${t.approvedAt}: ${dateTime(item.approved_at, lang)}` : undefined}
                onPress={() => router.push({ pathname: '/staff/reviewer-case/[caseId]', params: { caseId: item.id } })}
              />
            ))}
            {state === 'ready' && isAdmin ? (
              <Button mode="contained" icon="send" onPress={() => router.push('/staff/admin/units')}>
                {t.send}
              </Button>
            ) : null}
          </View>
        );
      })}
      {items && total > items.length ? (
        <Text style={styles.muted}>{t.more(count(items.length, lang), count(total, lang))}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10, marginTop: 16 },
  group: { gap: 8 },
  muted: { color: colors.textMuted },
});
