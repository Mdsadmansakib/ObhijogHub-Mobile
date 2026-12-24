import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Text } from 'react-native-paper';
import { pagesApi, type ConnectedPage, type PageComment } from '@/api';
import ConfirmDialog from '@/components/ConfirmDialog';
import ErrorBanner from '@/components/ErrorBanner';
import Panel from '@/components/Panel';
import ScreenContainer from '@/components/ScreenContainer';
import SwitchRow from '@/components/SwitchRow';
import { useCitizenAuth } from '@/context/CitizenAuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { useCategories } from '@/hooks/useCategories';
import { common } from '@/i18n/common';
import { count } from '@/i18n/features.locale';
import { pagesText } from '@/i18n/modules.locale';
import { dateTime } from '@/i18n/statusLabels';
import { colors } from '@/theme/colors';

export default function ConnectPageScreen() {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = pagesText[lang];
  const { session } = useCitizenAuth();
  const token = session?.token ?? '';
  const { busy, error, run } = useAction();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [items, setItems] = useState<ConnectedPage[]>([]);

  const load = useCallback(async () => {
    if (!token) return;
    const data = await pagesApi.list(token);
    setAvailable(data.available);
    setItems(data.items);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      run(load);
    }, [load, run]),
  );

  return (
    <ScreenContainer>
      <Text>{t.intro}</Text>
      <ErrorBanner message={error} />
      {session ? null : (
        <Panel>
          <Text>{t.signIn}</Text>
          <Button
            mode="contained"
            onPress={() => router.navigate({ pathname: '/citizen-auth', params: { intent: 'account' } })}
          >
            {common[lang].signIn}
          </Button>
        </Panel>
      )}
      {session && available === false ? <Text style={styles.warning}>{t.unavailable}</Text> : null}
      {items.map((page) => (
        <PagePanel key={page.id} page={page} token={token} onChanged={load} />
      ))}
      {session && available ? (
        <Panel>
          {items.length === 0 ? <Text>{t.none}</Text> : null}
          <Button
            mode="contained"
            icon="facebook"
            disabled={busy}
            onPress={() => run(async () => Linking.openURL((await pagesApi.connect(token)).url))}
          >
            {t.connect}
          </Button>
          <Button mode="outlined" disabled={busy} onPress={() => run(load)}>
            {t.refresh}
          </Button>
        </Panel>
      ) : null}
    </ScreenContainer>
  );
}

function PagePanel({ page, token, onChanged }: { page: ConnectedPage; token: string; onChanged: () => Promise<void> }) {
  const { lang } = useLanguage();
  const t = pagesText[lang];
  const { label } = useCategories();
  const { busy, error, run } = useAction();
  const [comments, setComments] = useState<PageComment[] | null>(null);
  const [notice, setNotice] = useState('');
  const [leaving, setLeaving] = useState(false);

  const showComments = async () => setComments((await pagesApi.comments(page.id, token)).items);

  return (
    <Panel>
      <Text variant="titleMedium">{page.name}</Text>
      {page.pile_on ? <Text style={styles.warning}>{t.pileOn}</Text> : null}
      {page.last_scan_at ? (
        <Text style={styles.muted}>{`${t.lastScan}: ${dateTime(page.last_scan_at, lang)}`}</Text>
      ) : null}
      {page.last_error ? <Text style={styles.warning}>{t.problem}</Text> : null}
      <SwitchRow
        label={t.autoHide}
        note={t.autoHideNote}
        value={page.auto_hide}
        disabled={busy}
        onChange={(on) =>
          run(async () => {
            await pagesApi.setAutoHide(page.id, on, token);
            await onChanged();
          })
        }
      />
      <Button
        mode="contained-tonal"
        loading={busy}
        disabled={busy}
        onPress={() =>
          run(async () => {
            const { found } = await pagesApi.scan(page.id, token);
            setNotice(t.found(count(found, lang)));
            await showComments();
            await onChanged();
          })
        }
      >
        {t.scan}
      </Button>
      {notice ? <Text style={styles.success}>{notice}</Text> : null}
      <ErrorBanner message={error} />
      {comments ? (
        <Text variant="titleSmall">{t.comments}</Text>
      ) : (
        <Button mode="outlined" disabled={busy} onPress={() => run(showComments)}>
          {t.comments}
        </Button>
      )}
      {comments?.length === 0 ? <Text style={styles.muted}>{t.noComments}</Text> : null}
      {comments?.map((comment) => (
        <View key={comment.id} style={styles.comment}>
          <Text>{comment.text}</Text>
          <Text style={styles.muted}>
            {`${label(comment.label)} \u00b7 ${count(Math.round(comment.confidence * 100), lang)}% \u00b7 ${dateTime(comment.at, lang)}${
              comment.hidden ? ` \u00b7 ${t.hidden}` : ''
            }`}
          </Text>
          <Button
            compact
            mode="outlined"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await pagesApi.setHidden(page.id, comment.id, !comment.hidden, token);
                await showComments();
              })
            }
          >
            {comment.hidden ? t.unhide : t.hide}
          </Button>
        </View>
      ))}
      <Button textColor={colors.critical} disabled={busy} onPress={() => setLeaving(true)}>
        {t.disconnect}
      </Button>
      <ConfirmDialog
        visible={leaving}
        title={t.disconnect}
        body={t.disconnectBody}
        confirmLabel={t.disconnect}
        onDismiss={() => setLeaving(false)}
        onConfirm={() =>
          run(async () => {
            await pagesApi.disconnect(page.id, token);
            await onChanged();
          })
        }
      />
    </Panel>
  );
}

const styles = StyleSheet.create({
  comment: { gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  muted: { fontSize: 12, color: colors.textMuted },
  warning: { color: colors.warning, backgroundColor: colors.warningLight, padding: 10, borderRadius: 12 },
  success: { color: colors.success, fontWeight: '700' },
});
