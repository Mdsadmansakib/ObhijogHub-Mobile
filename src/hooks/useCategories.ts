import { useCallback, useEffect, useState } from 'react';
import { publicApi } from '@/api';
import type { AbuseCategory } from '@/api/types';
import { useLanguage } from '@/context/LanguageContext';

/** Abuse types with their label in the current language. Optional context, so a failure is silent. */
export function useCategories() {
  const { lang } = useLanguage();
  const [categories, setCategories] = useState<AbuseCategory[]>([]);

  useEffect(() => {
    let active = true;
    publicApi
      .categories()
      .then((data) => {
        if (active) setCategories(data.items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const label = useCallback(
    (slug: string) => {
      const item = categories.find((entry) => entry.slug === slug);
      if (!item) return slug.replaceAll('_', ' ');
      return lang === 'bn' ? item.name_bn : item.name_en;
    },
    [categories, lang],
  );
  return { categories, label };
}
