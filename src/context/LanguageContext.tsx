import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { STORAGE_KEYS, readJson, saveJson } from '../storage/secureStorage';

export type Lang = 'bn' | 'en';

type LanguageState = { lang: Lang; toggle: () => void; setLang: (lang: Lang) => void };

const LanguageContext = createContext<LanguageState | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('bn');

  useEffect(() => {
    (async () => {
      const stored = await readJson<Lang>(STORAGE_KEYS.lang);
      if (stored === 'bn' || stored === 'en') setLangState(stored);
    })();
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    void saveJson(STORAGE_KEYS.lang, next);
  }, []);

  const toggle = useCallback(() => setLang(lang === 'bn' ? 'en' : 'bn'), [lang, setLang]);

  return <LanguageContext.Provider value={{ lang, toggle, setLang }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
}
