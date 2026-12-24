import React, { useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { assistantApi } from '@/api';
import type { ChatMessage, ChatReply } from '@/api/types';
import ScreenContainer from '@/components/ScreenContainer';
import TextField from '@/components/TextField';
import ErrorBanner from '@/components/ErrorBanner';
import { useLanguage } from '@/context/LanguageContext';
import { useStartReport } from '@/hooks/useStartReport';
import { assistantText } from '@/i18n/assistant.locale';
import { errorMessage } from '@/utils/errorMessage';
import { colors } from '@/theme/colors';

/** The server names web pages; these are the same places in the app. */
const SCREENS: Record<string, string> = {
  '#track': '/track',
  '#capture-tool': '/capture',
  '#exposure': '/exposure',
  '#witness': '/witness-statement',
  '#support': '/support-directory',
};

export default function AssistantChatScreen() {
  const router = useRouter();
  const startReport = useStartReport();
  const { lang } = useLanguage();
  const t = assistantText[lang];
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const list = useRef<FlatList<ChatMessage>>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [crisis, setCrisis] = useState(false);
  const [actions, setActions] = useState<ChatReply['actions']>([]);

  async function send() {
    const content = input.trim();
    if (!content) return;
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const reply = await assistantApi.chat(next, lang);
      setMessages((current) => [...current, { role: 'assistant', content: reply.reply }]);
      setCrisis(!!reply.crisis);
      setActions(reply.actions.filter((action) => action.route === '#report' || SCREENS[action.route]));
    } catch (cause) {
      setError(errorMessage(cause, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenContainer scroll={false}>
      <Text style={styles.intro}>{t.intro}</Text>
      {crisis ? <Text style={styles.crisis}>{t.crisis}</Text> : null}

      <FlatList
        data={messages}
        keyExtractor={(_, index) => String(index)}
        ref={list}
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => list.current?.scrollToEnd()}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.role === 'user' ? styles.bubbleSelf : styles.bubbleOther]}>
            <Text>{item.content}</Text>
          </View>
        )}
      />

      {actions.length ? (
        <View style={styles.actions}>
          {actions.map((action) => (
            <Button
              key={action.route}
              compact
              mode="contained-tonal"
              onPress={() => (action.route === '#report' ? startReport() : router.navigate(SCREENS[action.route]))}
            >
              {action.label}
            </Button>
          ))}
        </View>
      ) : null}
      <ErrorBanner message={error} />

      <View style={styles.inputRow}>
        <TextField
          value={input}
          onChangeText={setInput}
          placeholder={t.placeholder}
          style={styles.input}
          onSubmitEditing={send}
        />
        <Button mode="contained" onPress={send} loading={busy} disabled={busy || !input.trim()}>
          {t.send}
        </Button>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  intro: { color: colors.textMuted, marginBottom: 4 },
  crisis: { color: colors.critical, backgroundColor: colors.criticalLight, padding: 10, borderRadius: 8 },
  list: { flex: 1, marginVertical: 8 },
  bubble: { padding: 10, borderRadius: 10, marginBottom: 8, maxWidth: '85%' },
  bubbleSelf: { backgroundColor: colors.primaryLight, alignSelf: 'flex-end' },
  bubbleOther: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1 },
});
