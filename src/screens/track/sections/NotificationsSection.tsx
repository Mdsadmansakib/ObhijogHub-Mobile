import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { caseActions } from '../../../api';
import type { Notice } from '../../../api/types';
import { useLanguage } from '../../../context/LanguageContext';
import { serverText } from '../../../i18n/serverText';
import { dateTime } from '../../../i18n/statusLabels';
import { errorMessage } from '../../../utils/errorMessage';
import NewsSwitch from '../../../components/NewsSwitch';
import { newsText } from '../../../i18n/news.locale';
import { isCaseWatched, unwatchCase, watchCase } from '../../../notifications/phoneNews';
import ErrorBanner from '../../../components/ErrorBanner';
import { colors } from '../../../theme/colors';
import CaseUpdates from './CaseUpdates';
import type { SectionProps } from './types';

export default function NotificationsSection({ credentials }: SectionProps) {
  const { lang } = useLanguage();
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState('');

  const isOn = useCallback(() => isCaseWatched(credentials.complaint_id), [credentials]);
  const turnOn = () => watchCase(credentials);
  const turnOff = () => unwatchCase(credentials.complaint_id);

  const load = useCallback(async () => {
    try {
      const data = await caseActions.notifications(credentials);
      setItems(data.items);
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }, [credentials, lang]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional fetch-on-mount
    load();
  }, [load]);

  async function markAllRead() {
    try {
      await caseActions.markRead(credentials);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, lang));
    }
  }

  return (
    <View style={styles.container}>
      {items.length === 0 ? (
        <Text style={styles.muted}>{lang === 'bn' ? 'কোনো বিজ্ঞপ্তি নেই।' : 'No notifications.'}</Text>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={!item.read ? styles.unread : undefined}>{serverText(item.text, lang)}</Text>
            <Text style={styles.time}>{dateTime(item.at, lang)}</Text>
          </View>
        ))
      )}
      <ErrorBanner message={error} />
      {items.some((item) => !item.read) ? (
        <Button mode="outlined" onPress={markAllRead}>
          {lang === 'bn' ? 'সব পঠিত চিহ্নিত করুন' : 'Mark all read'}
        </Button>
      ) : null}
      <NewsSwitch note={newsText[lang].caseNote} isOn={isOn} turnOn={turnOn} turnOff={turnOff} />
      <CaseUpdates credentials={credentials} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  muted: { color: colors.textMuted },
  item: { gap: 2, paddingVertical: 4 },
  unread: { fontWeight: '700' },
  time: { fontSize: 11, color: colors.textMuted },
});
