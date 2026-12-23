import React from 'react';
import { Button, Dialog, Portal, Text } from 'react-native-paper';
import { useLanguage } from '@/context/LanguageContext';
import { common } from '@/i18n/common';
import { colors } from '@/theme/colors';

type Props = {
  visible: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onDismiss: () => void;
};

/** Explicit confirmation before a consequential or audited action. */
export default function ConfirmDialog({ visible, title, body, confirmLabel, onConfirm, onDismiss }: Props) {
  const { lang } = useLanguage();
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Content>
          <Text variant="bodyMedium">{body}</Text>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{common[lang].cancel}</Button>
          <Button
            textColor={colors.critical}
            onPress={() => {
              onDismiss();
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
