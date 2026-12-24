import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import ErrorBanner from '@/components/ErrorBanner';
import SwitchRow from '@/components/SwitchRow';
import { useLanguage } from '@/context/LanguageContext';
import { useAction } from '@/hooks/useAction';
import { newsText } from '@/i18n/news.locale';
import { askPermission, supportsNews } from '@/notifications/phoneNews';

type Props = {
  note: string;
  isOn: () => Promise<boolean>;
  turnOn: () => Promise<void>;
  turnOff: () => Promise<void>;
};

/** Turns the phone's own notifications on or off. Hidden in a browser, which cannot show them. */
export default function NewsSwitch({ note, isOn, turnOn, turnOff }: Props) {
  const { lang } = useLanguage();
  const t = newsText[lang];
  const { busy, error, run } = useAction();
  const [on, setOn] = useState(false);
  const [refused, setRefused] = useState(false);

  const load = useCallback(() => isOn().then(setOn), [isOn]);
  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  if (!supportsNews) return null;
  return (
    <View>
      <SwitchRow
        label={t.onPhone}
        note={note}
        value={on}
        disabled={busy}
        onChange={(next) =>
          run(async () => {
            const allowed = !next || (await askPermission(lang));
            setRefused(!allowed);
            if (!allowed) return;
            await (next ? turnOn() : turnOff());
            setOn(next);
          })
        }
      />
      <ErrorBanner message={refused ? t.refused : error} />
    </View>
  );
}
